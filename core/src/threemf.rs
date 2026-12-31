//! Minimal 3MF reader: enough ZIP to find the parts, enough XML to rebuild the
//! geometry, and what the slicer left inside: which parts are holes or
//! modifiers, the print settings and, once sliced, weight and time.

use crate::gcode::{self, Sliced};
use crate::mesh::{Tri, MAX_TRIANGLES};
use crate::settings::Settings;
use miniz_oxide::inflate::decompress_to_vec_with_limit;
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use std::collections::HashMap;

/// Largest single part we will inflate; stops zip bombs.
const MAX_PART: usize = 700 << 20;
const MAX_DEPTH: usize = 8;
type M = [f64; 12];
const IDENTITY: M = [1., 0., 0., 0., 1., 0., 0., 0., 1., 0., 0., 0.];

struct Entry { name: String, method: u16, size: usize, packed: usize, offset: usize }

fn u16_at(b: &[u8], i: usize) -> Option<usize> {
    Some(u16::from_le_bytes(b.get(i..i + 2)?.try_into().ok()?) as usize)
}
fn u32_at(b: &[u8], i: usize) -> Option<usize> {
    Some(u32::from_le_bytes(b.get(i..i + 4)?.try_into().ok()?) as usize)
}

fn u64_at(b: &[u8], i: usize) -> Option<usize> {
    usize::try_from(u64::from_le_bytes(b.get(i..i.checked_add(8)?)?.try_into().ok()?)).ok()
}
/// Some writers always store sizes in the 64-bit extra field.
fn zip64(mut extra: &[u8], sizes: &mut [usize; 3]) {
    while let (Some(id), Some(len)) = (u16_at(extra, 0), u16_at(extra, 2)) {
        let Some(mut body) = extra.get(4..4 + len) else { return };
        if id == 1 {
            for s in sizes.iter_mut().filter(|s| **s == u32::MAX as usize) {
                let Some((n, rest)) = body.split_first_chunk::<8>() else { return };
                *s = usize::try_from(u64::from_le_bytes(*n)).unwrap_or(usize::MAX);
                body = rest;
            }
        }
        extra = &extra[4 + len..];
    }
}

fn directory(b: &[u8]) -> Option<Vec<Entry>> {
    let from = b.len().saturating_sub(65_557);
    let end = (from..b.len().saturating_sub(21)).rev().find(|&i| b[i..].starts_with(b"PK\x05\x06"))?;
    let mut count = u16_at(b, end + 10)?;
    let mut at = u32_at(b, end + 16)?;
    if at == u32::MAX as usize || count == u16::MAX as usize {
        // ZIP64, as Fusion writes it: a second index holds the real figures.
        let locator = end.checked_sub(20).filter(|&i| b[i..].starts_with(b"PK\x06\x07"))?;
        let index = u64_at(b, locator + 8)?;
        count = u64_at(b, index.checked_add(32)?)?;
        at = u64_at(b, index.checked_add(48)?)?;
    }
    let mut out = Vec::new();
    for _ in 0..count {
        if !b.get(at..)?.starts_with(b"PK\x01\x02") {
            return None;
        }
        let (name, extra, comment) = (u16_at(b, at + 28)?, u16_at(b, at + 30)?, u16_at(b, at + 32)?);
        let mut sizes = [u32_at(b, at + 24)?, u32_at(b, at + 20)?, u32_at(b, at + 42)?];
        zip64(b.get(at + 46 + name..at + 46 + name + extra)?, &mut sizes);
        out.push(Entry {
            name: String::from_utf8_lossy(b.get(at + 46..at + 46 + name)?).trim_start_matches('/').to_string(),
            method: u16_at(b, at + 10)? as u16,
            size: sizes[0],
            packed: sizes[1],
            offset: sizes[2],
        });
        at += 46 + name + extra + comment;
    }
    Some(out)
}

fn read(b: &[u8], e: &Entry) -> Result<Vec<u8>, &'static str> {
    if e.size > MAX_PART {
        return Err("too_big");
    }
    let head = b.get(e.offset..).filter(|h| h.len() > 30).ok_or("bad_file")?;
    let start = e.offset + 30 + u16_at(head, 26).unwrap_or(0) + u16_at(head, 28).unwrap_or(0);
    let end = start.checked_add(e.packed).ok_or("bad_file")?;
    let data = b.get(start..end).ok_or("bad_file")?;
    match e.method {
        0 => Ok(data.to_vec()),
        8 => decompress_to_vec_with_limit(data, e.size).map_err(|_| "bad_file"),
        _ => Err("bad_file"),
    }
}

fn attr(e: &BytesStart, name: &[u8]) -> Option<String> {
    e.attributes().flatten().find(|a| a.key.local_name().as_ref() == name)
        .map(|a| String::from_utf8_lossy(&a.value).into_owned())
}
fn num<T: std::str::FromStr>(e: &BytesStart, name: &[u8]) -> Option<T> {
    attr(e, name)?.trim().parse().ok()
}
fn matrix(e: &BytesStart) -> M {
    let Some(t) = attr(e, b"transform") else { return IDENTITY };
    let v: Vec<f64> = t.split_whitespace().filter_map(|x| x.parse().ok()).collect();
    v.try_into().unwrap_or(IDENTITY)
}
fn apply(m: &M, v: [f64; 3]) -> [f64; 3] {
    [0, 1, 2].map(|i| v[0] * m[i] + v[1] * m[3 + i] + v[2] * m[6 + i] + m[9 + i])
}
/// `a` first, then `b`.
fn then(a: &M, b: &M) -> M {
    let mut out = [0.; 12];
    for r in 0..4 {
        for c in 0..3 {
            out[r * 3 + c] = (0..3).map(|k| a[r * 3 + k] * b[k * 3 + c]).sum::<f64>()
                + if r == 3 { b[9 + c] } else { 0. };
        }
    }
    out
}

struct Link { path: Option<String>, id: String, m: M }
#[derive(Default)]
struct Object { verts: Vec<[f32; 3]>, tris: Vec<[u32; 3]>, parts: Vec<Link>, support: bool }
#[derive(Default)]
struct Model { objects: HashMap<String, Object>, build: Vec<Link>, scale: f64 }

fn link(e: &BytesStart) -> Option<Link> {
    Some(Link {
        path: attr(e, b"path").map(|p| p.trim_start_matches('/').to_string()),
        id: attr(e, b"objectid")?,
        m: matrix(e),
    })
}

/// The next `<…>` tag, without its brackets. Quotes may hide a ">".
fn next_tag<'a>(xml: &'a [u8], at: &mut usize) -> Option<&'a [u8]> {
    loop {
        let start = *at + xml.get(*at..)?.iter().position(|b| *b == b'<')? + 1;
        if xml[start..].starts_with(b"!--") {
            *at = start + xml[start..].windows(3).position(|w| w == b"-->")? + 3;
            continue;
        }
        let mut quote = None;
        let len = xml[start..].iter().position(|b| match quote {
            Some(q) => { if *b == q { quote = None } false }
            None => { if matches!(b, b'"' | b'\'') { quote = Some(*b) } *b == b'>' }
        })?;
        *at = start + len + 1;
        return Some(&xml[start..start + len]);
    }
}
/// Reads three numeric attributes without allocating: models have millions of them.
fn three<T: std::str::FromStr + Copy>(tag: &[u8], names: [&[u8]; 3]) -> Option<[T; 3]> {
    let mut out = [None; 3];
    let mut rest = tag;
    while let Some(eq) = rest.iter().position(|b| *b == b'=') {
        let name = rest[..eq].trim_ascii_end();
        let name = &name[name.iter().rposition(|b| b.is_ascii_whitespace() || *b == b':').map_or(0, |i| i + 1)..];
        let value = rest[eq + 1..].trim_ascii_start();
        let (quote, value) = value.split_first()?;
        let end = value.iter().position(|b| b == quote)?;
        if let Some(i) = names.iter().position(|n| *n == name) {
            out[i] = std::str::from_utf8(&value[..end]).ok().and_then(|v| v.trim().parse().ok());
            if let [Some(a), Some(b), Some(c)] = out { return Some([a, b, c]); }
        }
        rest = &value[end + 1..];
    }
    None
}

fn parse_model(xml: &[u8]) -> Result<Model, &'static str> {
    let mut model = Model { scale: 1.0, ..Default::default() };
    let mut current: Option<(String, Object)> = None;
    let (mut at, mut count) = (0, 0usize);
    while let Some(tag) = next_tag(xml, &mut at) {
        let len = tag.iter().position(|b| b.is_ascii_whitespace() || *b == b'/').unwrap_or(tag.len());
        let name = tag[..len].rsplit(|b| *b == b':').next().unwrap_or(b"");
        match name {
            b"vertex" => if let Some((_, o)) = &mut current {
                // An unreadable vertex keeps its place, or every later index would be wrong.
                o.verts.push(three(tag, [b"x", b"y", b"z"]).unwrap_or([f32::NAN; 3]));
            },
            b"triangle" => if let (Some((_, o)), Some(t)) = (&mut current, three(tag, [b"v1", b"v2", b"v3"])) {
                count += 1;
                if count > MAX_TRIANGLES { return Err("too_big"); }
                o.tris.push(t);
            },
            b"model" | b"object" | b"component" | b"item" => {
                let Ok(text) = std::str::from_utf8(tag) else { continue };
                let e = BytesStart::from_content(text.trim_end_matches('/'), len);
                match name {
                    b"model" => model.scale = match attr(&e, b"unit").as_deref() {
                        Some("micron") => 0.001, Some("centimeter") => 10.0, Some("inch") => 25.4,
                        Some("foot") => 304.8, Some("meter") => 1000.0, _ => 1.0,
                    },
                    b"object" => {
                        if let Some((id, o)) = current.take() { model.objects.insert(id, o); }
                        let kind = attr(&e, b"type");
                        current = attr(&e, b"id").map(|id| (id, Object {
                            support: matches!(kind.as_deref(), Some("support" | "solidsupport")),
                            ..Default::default()
                        }));
                    }
                    b"component" => if let (Some((_, o)), Some(l)) = (&mut current, link(&e)) { o.parts.push(l) },
                    _ => if let (Some(l), false) = (link(&e), attr(&e, b"printable").as_deref() == Some("0")) { model.build.push(l) },
                }
            }
            _ => {}
        }
    }
    if let Some((id, o)) = current { model.objects.insert(id, o); }
    Ok(model)
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Role { Solid, Hole, Ignored }

/// What the slicer says each part is. Bambu-style slicers name parts by id;
/// Prusa names ranges of triangles inside the object.
#[derive(Default)]
struct Roles { parts: HashMap<(String, String), Role>, ranges: HashMap<String, Vec<(usize, usize, Role)>> }

fn role(kind: &str) -> Role {
    match kind {
        "normal_part" | "ModelPart" => Role::Solid,
        "negative_part" | "NegativeVolume" => Role::Hole,
        _ => Role::Ignored,
    }
}

/// Reads the per-object file: roles, plus the first object's own settings.
fn object_config(xml: &[u8]) -> Option<(Roles, HashMap<String, String>)> {
    let mut reader = Reader::from_reader(xml);
    let (mut roles, mut own) = (Roles::default(), HashMap::new());
    let (mut object, mut range, mut objects, mut inside) = (String::new(), None, 0, false);
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf).ok()? {
            Event::Start(e) | Event::Empty(e) => match e.local_name().as_ref() {
                b"object" => {
                    if let Some(id) = attr(&e, b"id") { object = id; objects += 1; inside = false; }
                }
                b"part" => {
                    inside = true;
                    if let (Some(id), Some(kind)) = (attr(&e, b"id"), attr(&e, b"subtype")) {
                        roles.parts.insert((object.clone(), id), role(&kind));
                    }
                }
                b"volume" => {
                    inside = true;
                    range = Some((num(&e, b"firstid")?, num(&e, b"lastid")?));
                }
                b"plate" => inside = true,
                b"metadata" => if let (Some(k), Some(v)) = (attr(&e, b"key"), attr(&e, b"value")) {
                    if let (true, Some((a, b))) = (k == "volume_type", range) {
                        roles.ranges.entry(object.clone()).or_default().push((a, b, role(&v)));
                    } else if objects == 1 && !inside {
                        own.insert(k, v);
                    }
                },
                _ => {}
            },
            Event::Eof => break,
            _ => {}
        }
        buf.clear();
    }
    Some((roles, own))
}

/// Everything placed on the plate. `items` marks where each build item ends.
#[derive(Default)]
struct Scene { solid: Vec<Tri>, holes: Vec<Tri>, items: Vec<usize> }
struct Package<'a> { bytes: &'a [u8], entries: Vec<Entry>, models: HashMap<String, Model>, roles: Roles }

impl Package<'_> {
    fn part(&self, path: &str) -> Option<Vec<u8>> {
        self.entries.iter().find(|e| e.name.eq_ignore_ascii_case(path)).and_then(|e| read(self.bytes, e).ok())
    }
    fn load(&mut self, path: &str) -> Result<(), &'static str> {
        if !self.models.contains_key(path) {
            let e = self.entries.iter().find(|e| e.name.eq_ignore_ascii_case(path)).ok_or("bad_file")?;
            let model = parse_model(&read(self.bytes, e)?)?;
            self.models.insert(path.to_string(), model);
        }
        Ok(())
    }
    /// `top` is the object on the plate this part belongs to.
    fn place(&mut self, path: &str, id: &str, m: &M, depth: usize, top: &str, was: Role, out: &mut Scene) -> Result<(), &'static str> {
        if depth > MAX_DEPTH { return Err("bad_file"); }
        self.load(path)?;
        let model = &self.models[path];
        let Some(o) = model.objects.get(id) else { return Ok(()) };
        let kind = if depth == 0 { was } else { *self.roles.parts.get(&(top.to_string(), id.to_string())).unwrap_or(&was) };
        if o.support || kind == Role::Ignored { return Ok(()); }
        if out.solid.len() + out.holes.len() + o.tris.len() > MAX_TRIANGLES { return Err("too_big"); }
        let ranges = self.roles.ranges.get(id).filter(|_| depth == 0);
        for (n, t) in o.tris.iter().enumerate() {
            let kind = ranges.and_then(|r| r.iter().find(|(a, b, _)| (*a..=*b).contains(&n))).map_or(kind, |r| r.2);
            let mut tri: Tri = [[0.; 3]; 3];
            for (slot, i) in tri.iter_mut().zip(t) {
                *slot = apply(m, o.verts.get(*i as usize).ok_or("bad_file")?.map(f64::from)).map(|v| (v * model.scale) as f32);
            }
            // A mirrored part has its faces inside out.
            if det(m) < 0.0 { tri.swap(1, 2); }
            match kind { Role::Solid => out.solid.push(tri), Role::Hole => out.holes.push(tri), Role::Ignored => {} }
        }
        let parts: Vec<_> = o.parts.iter()
            .map(|l| (l.path.clone().unwrap_or(path.to_string()), l.id.clone(), then(&l.m, m)))
            .collect();
        for (p, id, m) in parts { self.place(&p, &id, &m, depth + 1, top, kind, out)?; }
        Ok(())
    }
    /// The package says which model is the main one; the usual name is a fallback.
    fn root(&self) -> Option<String> {
        let named = self.part("_rels/.rels").and_then(|xml| {
            let mut reader = Reader::from_reader(xml.as_slice());
            let mut buf = Vec::new();
            loop {
                match reader.read_event_into(&mut buf).ok()? {
                    Event::Start(e) | Event::Empty(e) if attr(&e, b"Type").is_some_and(|t| t.ends_with("/3dmodel")) => {
                        return attr(&e, b"Target").map(|t| t.trim_start_matches('/').to_string());
                    }
                    Event::Eof => return None,
                    _ => {}
                }
                buf.clear();
            }
        });
        named.filter(|n| self.entries.iter().any(|e| e.name.eq_ignore_ascii_case(n))).or_else(|| {
            self.entries.iter().map(|e| &e.name)
                .find(|n| n.to_ascii_lowercase().ends_with(".model") && n.matches('/').count() <= 1).cloned()
        })
    }
}

fn det(m: &M) -> f64 {
    m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6])
}

/// Weight, time and main filament of every sliced plate.
fn slice_info(xml: &[u8]) -> Option<(Sliced, Option<String>)> {
    let mut reader = Reader::from_reader(xml);
    let mut out = Sliced::default();
    let (mut most, mut color) = (0f64, None);
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf).ok()? {
            Event::Start(e) | Event::Empty(e) => match e.local_name().as_ref() {
                b"metadata" => {
                    let v: f64 = num(&e, b"value").filter(|v: &f64| v.is_finite() && *v > 0.0).unwrap_or(0.0);
                    match attr(&e, b"key").as_deref() {
                        Some("weight") => out.grams += v,
                        Some("prediction") => out.seconds += v,
                        _ => {}
                    }
                }
                b"filament" => {
                    let used: f64 = num(&e, b"used_g").unwrap_or(0.0);
                    if used > most { most = used; out.filament = attr(&e, b"type"); color = attr(&e, b"color"); }
                }
                _ => {}
            },
            Event::Eof => break,
            _ => {}
        }
        buf.clear();
    }
    (out.grams > 0.0 && out.seconds > 0.0).then_some((out, color))
}

pub struct Parsed { pub solid: Vec<Tri>, pub holes: Vec<Tri>, pub items: Vec<usize>, pub sliced: Option<Sliced>, pub settings: Option<Settings> }

pub fn parse(bytes: &[u8]) -> Result<Parsed, &'static str> {
    let entries = directory(bytes).ok_or("bad_file")?;
    let mut pkg = Package { bytes, entries, models: HashMap::new(), roles: Roles::default() };
    let config = pkg.part("Metadata/model_settings.config").or_else(|| pkg.part("Metadata/Slic3r_PE_model.config"));
    let own = match config.and_then(|x| object_config(&x)) {
        Some((roles, own)) => { pkg.roles = roles; own }
        None => HashMap::new(),
    };
    let mut settings = pkg.part("Metadata/project_settings.config").and_then(|x| Settings::from_json(&x, &own))
        .or_else(|| pkg.part("Metadata/Slic3r_PE.config").and_then(|x| Settings::from_ini(&x, &own)));
    let mut sliced = None;
    if let Some((s, color)) = pkg.part("Metadata/slice_info.config").and_then(|x| slice_info(&x)) {
        if let Some(set) = &mut settings {
            set.filament = s.filament.clone().or(set.filament.take());
            set.color = color.or(set.color.take());
        }
        sliced = Some(s);
    }
    if sliced.is_none() {
        // The summary may be missing while the G-code itself travels inside.
        let plates: Vec<_> = pkg.entries.iter().filter(|e| e.name.to_ascii_lowercase().ends_with(".gcode"))
            .filter_map(|e| read(bytes, e).ok()).filter_map(|g| gcode::parse(&g)).collect();
        sliced = plates.into_iter().reduce(|a, b| Sliced { grams: a.grams + b.grams, seconds: a.seconds + b.seconds, filament: a.filament });
    }
    let mut scene = Scene::default();
    match pkg.root() {
        Some(root) => {
            pkg.load(&root)?;
            let build: Vec<_> = pkg.models[&root].build.iter()
                .map(|l| (l.path.clone().unwrap_or(root.clone()), l.id.clone(), l.m)).collect();
            for (path, id, m) in build {
                pkg.place(&path, &id, &m, 0, &id, Role::Solid, &mut scene)?;
                scene.items.push(scene.solid.len());
            }
        }
        None if sliced.is_some() => {}
        None => return Err("bad_file"),
    }
    Ok(Parsed { solid: scene.solid, holes: scene.holes, items: scene.items, sliced, settings })
}

#[cfg(test)]
pub mod tests {
    /// FILE3MF=path cargo test one_file -- --nocapture
    #[test]
    fn one_file() {
        let Ok(path) = std::env::var("FILE3MF") else { return };
        let b = std::fs::read(path).unwrap();
        for e in directory(&b).unwrap() { println!("{} {} {}", e.name, e.size, read(&b, &e).map_or_else(|e| e.into(), |x| x.len().to_string())); }
        let p = parse(&b).unwrap();
        println!("{} {} {:?}", p.solid.len(), p.holes.len(), p.items);
        println!("{:?}", measure(&p.solid, &p.holes, &p.items).map(|m| m.0));
    }
    use super::*;
    use crate::mesh::{measure, tests::cube};
    use std::ops::Add;
    pub fn zip(files: &[(&str, &str)]) -> Vec<u8> {
        let (mut b, mut dir) = (Vec::new(), Vec::new());
        for (name, body) in files {
            let packed = miniz_oxide::deflate::compress_to_vec(body.as_bytes(), 6);
            let mut meta = vec![20, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0];
            meta.extend((packed.len() as u32).to_le_bytes());
            meta.extend((body.len() as u32).to_le_bytes());
            meta.extend((name.len() as u16).to_le_bytes());
            meta.extend([0, 0]);
            dir.extend(b"PK\x01\x02\x14\0");
            dir.extend(&meta);
            dir.extend([0u8; 10]);
            dir.extend((b.len() as u32).to_le_bytes());
            dir.extend(name.as_bytes());
            b.extend(b"PK\x03\x04");
            b.extend(&meta);
            b.extend(name.as_bytes());
            b.extend(packed);
        }
        let at = b.len() as u32;
        b.extend(&dir);
        b.extend(b"PK\x05\x06\0\0\0\0");
        b.extend((files.len() as u16).to_le_bytes());
        b.extend((files.len() as u16).to_le_bytes());
        b.extend((dir.len() as u32).to_le_bytes());
        b.extend(at.to_le_bytes());
        b.extend([0, 0]);
        b
    }
    fn mesh_xml() -> String {
        let (mut v, mut t) = (String::new(), String::new());
        for (i, tri) in cube(10.0).iter().enumerate() {
            for p in tri { v += &format!("<vertex x=\"{}\" y=\"{}\" z=\"{}\"/>", p[0], p[1], p[2]); }
            t += &format!("<triangle v1=\"{}\" v2=\"{}\" v3=\"{}\"/>", i * 3, i * 3 + 1, i * 3 + 2);
        }
        format!("<model unit=\"millimeter\"><resources><object id=\"1\"><mesh><vertices>{v}</vertices><triangles>{t}</triangles></mesh></object></resources><build/></model>")
    }
    pub fn sample() -> Vec<u8> {
        // Bambu layout: the build item points to a component in another part.
        zip(&[
            ("3D/3dmodel.model", "<model xmlns:p=\"x\"><resources><object id=\"9\"><components><component p:path=\"/3D/Objects/a.model\" objectid=\"1\" transform=\"2 0 0 0 1 0 0 0 1 0 0 0\"/></components></object></resources><build><item objectid=\"9\" transform=\"1 0 0 0 1 0 0 0 1 100 50 0\"/><item objectid=\"9\"/></build></model>"),
            ("3D/Objects/a.model", &mesh_xml()),
            ("Metadata/slice_info.config", "<config><plate><metadata key=\"prediction\" value=\"3600\"/><metadata key=\"weight\" value=\"12.5\"/></plate></config>"),
        ])
    }
    #[test]
    fn components_transforms_and_slice_info() {
        let p = parse(&sample()).unwrap();
        let (m, _) = measure(&p.solid, &p.holes, &p.items).unwrap();
        assert!((m.volume - 4000.0).abs() < 0.1, "{}", m.volume);
        // Two separate prints: what must fit the bed is each one of them.
        assert_eq!(m.size, [20.0, 10.0, 10.0]);
        assert_eq!(p.sliced, Some(Sliced { grams: 12.5, seconds: 3600.0, filament: None }));
    }
    fn with_hole(config: (&str, &str)) -> Parsed {
        parse(&zip(&[
            ("3D/3dmodel.model", "<model xmlns:p=\"x\"><resources><object id=\"9\"><components><component p:path=\"/3D/a.model\" objectid=\"1\"/><component p:path=\"/3D/a.model\" objectid=\"2\" transform=\"0.5 0 0 0 0.5 0 0 0 0.5 2.5 2.5 7.5\"/><component p:path=\"/3D/a.model\" objectid=\"3\"/></components></object></resources><build><item objectid=\"9\"/><item objectid=\"9\" printable=\"0\"/></build></model>"),
            ("3D/a.model", &["1", "2", "3"].map(|i| mesh_xml().replace("<model unit=\"millimeter\"><resources>", "").replace("</resources><build/></model>", "").replace("id=\"1\"", &format!("id=\"{i}\""))).concat().replacen("<object", "<model><resources><object", 1).add("</resources></model>")),
            config,
            ("Metadata/project_settings.config", r##"{"filament_type":["PLA","PETG"],"filament_colour":["#000000","#4AB4DAFF"],"filament_cost":["20","24.5"],"sparse_infill_density":"25%","wall_loops":"6","layer_height":"0.2"}"##),
        ])).unwrap()
    }
    #[test]
    fn negative_parts_are_holes_and_modifiers_nothing() {
        let p = with_hole(("Metadata/model_settings.config", r#"<config><object id="9"><metadata key="extruder" value="2"/><metadata key="wall_loops" value="4"/><part id="1" subtype="normal_part"><metadata key="extruder" value="1"/></part><part id="2" subtype="negative_part"/><part id="3" subtype="support_blocker"/></object></config>"#));
        let (m, pos) = measure(&p.solid, &p.holes, &p.items).unwrap();
        // A 5 mm cube sunk 2.5 mm into the top of a 10 mm cube.
        assert!((m.volume - 937.5).abs() < 3.0, "{}", m.volume);
        assert_eq!((m.triangles, m.holes, pos.len()), (12, 12, 24 * 9));
        let s = p.settings.unwrap();
        assert_eq!((s.filament.as_deref(), s.color.as_deref(), s.cost, s.infill, s.walls), (Some("PETG"), Some("#4ab4da"), Some(24.5), Some(25.0), Some(4.0)));
    }
    #[test]
    fn reads_zip64() {
        let z = sample();
        let end = z.len() - 22;
        let (count, at) = (u16_at(&z, end + 10).unwrap() as u64, u32_at(&z, end + 16).unwrap() as u64);
        let mut b = z[..end].to_vec();
        let index = b.len() as u64;
        b.extend(b"PK\x06\x06");
        b.extend([0; 28]);
        for n in [count, 0, at] { b.extend(n.to_le_bytes()); }
        b.extend(b"PK\x06\x07\0\0\0\0");
        b.extend(index.to_le_bytes());
        b.extend([1, 0, 0, 0]);
        b.extend(b"PK\x05\x06\0\0\0\0\xff\xff\xff\xff\0\0\0\0\xff\xff\xff\xff\0\0");
        assert_eq!(parse(&b).unwrap().solid.len(), 24);
    }
    #[test]
    fn self_reference_does_not_hang() {
        let z = zip(&[("3D/a.model", "<model><object id=\"1\"><component objectid=\"1\"/></object><item objectid=\"1\"/></model>")]);
        assert!(parse(&z).is_err());
    }
    #[test]
    fn truncated_files_fail_cleanly() {
        let z = sample();
        for n in (0..z.len()).step_by(7) { let _ = parse(&z[..n]); }
        for i in (0..z.len()).step_by(3) { let mut c = z.clone(); c[i] ^= 0xff; let _ = parse(&c); }
    }
}
