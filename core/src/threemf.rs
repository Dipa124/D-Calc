//! Minimal 3MF reader: enough ZIP to find the parts, enough XML to rebuild the
//! geometry, and the slicing summary Bambu-style slicers leave inside.

use crate::mesh::{Tri, MAX_TRIANGLES};
use miniz_oxide::inflate::decompress_to_vec_with_limit;
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use std::collections::HashMap;

/// Largest single part we will inflate; stops zip bombs.
const MAX_PART: usize = 400 << 20;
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

fn directory(b: &[u8]) -> Option<Vec<Entry>> {
    let from = b.len().saturating_sub(65_557);
    let end = (from..b.len().saturating_sub(21)).rev().find(|&i| b[i..].starts_with(b"PK\x05\x06"))?;
    let count = u16_at(b, end + 10)?;
    let mut at = u32_at(b, end + 16)?;
    let mut out = Vec::new();
    for _ in 0..count {
        if !b.get(at..)?.starts_with(b"PK\x01\x02") {
            return None;
        }
        let (name, extra, comment) = (u16_at(b, at + 28)?, u16_at(b, at + 30)?, u16_at(b, at + 32)?);
        out.push(Entry {
            name: String::from_utf8_lossy(b.get(at + 46..at + 46 + name)?).trim_start_matches('/').to_string(),
            method: u16_at(b, at + 10)? as u16,
            packed: u32_at(b, at + 20)?,
            size: u32_at(b, at + 24)?,
            offset: u32_at(b, at + 42)?,
        });
        at += 46 + name + extra + comment;
    }
    Some(out)
}

fn read(b: &[u8], e: &Entry) -> Result<Vec<u8>, &'static str> {
    if e.size > MAX_PART {
        return Err("too_big");
    }
    let start = (|| Some(e.offset + 30 + u16_at(b, e.offset + 26)? + u16_at(b, e.offset + 28)?))().ok_or("bad_file")?;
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
struct Object { verts: Vec<[f64; 3]>, tris: Vec<[usize; 3]>, parts: Vec<Link>, support: bool }
#[derive(Default)]
struct Model { objects: HashMap<String, Object>, build: Vec<Link>, scale: f64 }

fn link(e: &BytesStart) -> Option<Link> {
    Some(Link {
        path: attr(e, b"path").map(|p| p.trim_start_matches('/').to_string()),
        id: attr(e, b"objectid")?,
        m: matrix(e),
    })
}

fn parse_model(xml: &[u8]) -> Result<Model, &'static str> {
    let mut reader = Reader::from_reader(xml);
    let mut model = Model { scale: 1.0, ..Default::default() };
    let mut current: Option<(String, Object)> = None;
    let mut count = 0usize;
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf).map_err(|_| "bad_file")? {
            Event::Start(e) | Event::Empty(e) => match e.local_name().as_ref() {
                b"model" => {
                    model.scale = match attr(&e, b"unit").as_deref() {
                        Some("micron") => 0.001, Some("centimeter") => 10.0, Some("inch") => 25.4,
                        Some("foot") => 304.8, Some("meter") => 1000.0, _ => 1.0,
                    }
                }
                b"object" => {
                    if let Some((id, o)) = current.take() { model.objects.insert(id, o); }
                    let kind = attr(&e, b"type");
                    current = attr(&e, b"id").map(|id| (id, Object {
                        support: matches!(kind.as_deref(), Some("support" | "solidsupport")),
                        ..Default::default()
                    }));
                }
                b"vertex" => if let (Some((_, o)), Some(x), Some(y), Some(z)) =
                    (current.as_mut(), num(&e, b"x"), num(&e, b"y"), num(&e, b"z")) { o.verts.push([x, y, z]) },
                b"triangle" => if let (Some((_, o)), Some(a), Some(b), Some(c)) =
                    (current.as_mut(), num(&e, b"v1"), num(&e, b"v2"), num(&e, b"v3")) {
                    count += 1;
                    if count > MAX_TRIANGLES { return Err("too_big"); }
                    o.tris.push([a, b, c]);
                },
                b"component" => if let (Some((_, o)), Some(l)) = (current.as_mut(), link(&e)) { o.parts.push(l) },
                b"item" => if let Some(l) = link(&e) { model.build.push(l) },
                _ => {}
            },
            Event::Eof => break,
            _ => {}
        }
        buf.clear();
    }
    if let Some((id, o)) = current { model.objects.insert(id, o); }
    Ok(model)
}

struct Package<'a> { bytes: &'a [u8], entries: Vec<Entry>, models: HashMap<String, Model> }

impl Package<'_> {
    fn load(&mut self, path: &str) -> Result<(), &'static str> {
        if !self.models.contains_key(path) {
            let e = self.entries.iter().find(|e| e.name.eq_ignore_ascii_case(path)).ok_or("bad_file")?;
            let model = parse_model(&read(self.bytes, e)?)?;
            self.models.insert(path.to_string(), model);
        }
        Ok(())
    }
    fn place(&mut self, path: &str, id: &str, m: &M, depth: usize, out: &mut Vec<Tri>) -> Result<(), &'static str> {
        if depth > MAX_DEPTH { return Err("bad_file"); }
        self.load(path)?;
        let model = &self.models[path];
        let Some(o) = model.objects.get(id) else { return Ok(()) };
        if o.support { return Ok(()); }
        if out.len() + o.tris.len() > MAX_TRIANGLES { return Err("too_big"); }
        for t in &o.tris {
            let mut tri: Tri = [[0.; 3]; 3];
            for (slot, i) in tri.iter_mut().zip(t) {
                *slot = apply(m, *o.verts.get(*i).ok_or("bad_file")?).map(|v| (v * model.scale) as f32);
            }
            out.push(tri);
        }
        let parts: Vec<_> = o.parts.iter()
            .map(|l| (l.path.clone().unwrap_or(path.to_string()), l.id.clone(), then(&l.m, m)))
            .collect();
        for (p, id, m) in parts { self.place(&p, &id, &m, depth + 1, out)?; }
        Ok(())
    }
}

/// Weight and time of every sliced plate, when the file has been sliced.
fn slice_info(xml: &[u8]) -> Option<(f64, f64)> {
    let mut reader = Reader::from_reader(xml);
    let (mut grams, mut seconds) = (0f64, 0f64);
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf).ok()? {
            Event::Start(e) | Event::Empty(e) if e.local_name().as_ref() == b"metadata" => {
                let v: f64 = num(&e, b"value").filter(|v: &f64| v.is_finite() && *v > 0.0).unwrap_or(0.0);
                match attr(&e, b"key").as_deref() {
                    Some("weight") => grams += v,
                    Some("prediction") => seconds += v,
                    _ => {}
                }
            }
            Event::Eof => break,
            _ => {}
        }
        buf.clear();
    }
    (grams > 0.0 && seconds > 0.0).then_some((grams, seconds))
}

pub struct Parsed { pub tris: Vec<Tri>, pub sliced: Option<(f64, f64)> }

pub fn parse(bytes: &[u8]) -> Result<Parsed, &'static str> {
    let entries = directory(bytes).ok_or("bad_file")?;
    let sliced = entries.iter().find(|e| e.name.eq_ignore_ascii_case("Metadata/slice_info.config"))
        .and_then(|e| read(bytes, e).ok()).and_then(|x| slice_info(&x));
    let root = entries.iter().map(|e| &e.name)
        .find(|n| n.to_ascii_lowercase().starts_with("3d/") && n.to_ascii_lowercase().ends_with(".model") && n.matches('/').count() == 1)
        .cloned().ok_or("bad_file")?;
    let mut pkg = Package { bytes, entries, models: HashMap::new() };
    pkg.load(&root)?;
    let build: Vec<_> = pkg.models[&root].build.iter()
        .map(|l| (l.path.clone().unwrap_or(root.clone()), l.id.clone(), l.m)).collect();
    let mut tris = Vec::new();
    for (path, id, m) in build { pkg.place(&path, &id, &m, 0, &mut tris)?; }
    Ok(Parsed { tris, sliced })
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::mesh::{measure, tests::cube};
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
        let (m, _) = measure(&p.tris).unwrap();
        assert!((m.volume - 4000.0).abs() < 0.1, "{}", m.volume);
        assert_eq!(m.size, [120.0, 60.0, 10.0]);
        assert_eq!(p.sliced, Some((12.5, 3600.0)));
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
