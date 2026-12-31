//! STL reading and geometry measurements. Input is untrusted: every size is
//! checked against the bytes that are really there before allocating.

use serde::Serialize;

pub const MAX_TRIANGLES: usize = 12_000_000;
pub type Tri = [[f32; 3]; 3];

#[derive(Serialize, Debug, Clone)]
pub struct Measured {
    /// mm³
    pub volume: f64,
    /// mm²
    pub area: f64,
    /// Part of the area that faces up or down, mm².
    pub flat: f64,
    /// Part of the area that faces sideways, mm².
    pub side: f64,
    /// Width, depth, height in mm; of the largest one when there are several.
    pub size: [f64; 3],
    pub triangles: usize,
    /// Triangles that carve material away. They come last in the positions.
    pub holes: usize,
    /// False when the surface has holes, so the volume is a guess.
    pub closed: bool,
}

pub fn parse_stl(b: &[u8]) -> Result<Vec<Tri>, &'static str> {
    if b.len() >= 84 {
        let n = u32::from_le_bytes([b[80], b[81], b[82], b[83]]) as usize;
        // Some exporters start binary files with "solid", so trust the length.
        if n > 0 && n.checked_mul(50).and_then(|x| x.checked_add(84)).is_some_and(|x| x <= b.len()) {
            if n > MAX_TRIANGLES {
                return Err("too_big");
            }
            return Ok(b[84..84 + n * 50]
                .chunks_exact(50)
                .map(|c| {
                    let f = |i: usize| f32::from_le_bytes([c[i], c[i + 1], c[i + 2], c[i + 3]]);
                    [[f(12), f(16), f(20)], [f(24), f(28), f(32)], [f(36), f(40), f(44)]]
                })
                .collect());
        }
    }
    let head = &b[..b.len().min(512)];
    if !head.trim_ascii_start().starts_with(b"solid") {
        return Err("bad_file");
    }
    let mut words = b.split(|c| c.is_ascii_whitespace()).filter(|w| !w.is_empty());
    let mut tris = Vec::new();
    let mut verts: Vec<[f32; 3]> = Vec::with_capacity(3);
    while let Some(w) = words.next() {
        if w != b"vertex" {
            continue;
        }
        let mut v = [0f32; 3];
        for slot in &mut v {
            *slot = words
                .next()
                .and_then(|w| std::str::from_utf8(w).ok())
                .and_then(|w| w.parse().ok())
                .ok_or("bad_file")?;
        }
        verts.push(v);
        if verts.len() == 3 {
            tris.push([verts[0], verts[1], verts[2]]);
            verts.clear();
            if tris.len() > MAX_TRIANGLES {
                return Err("too_big");
            }
        }
    }
    Ok(tris)
}

fn bounds(tris: &[Tri]) -> ([f32; 3], [f32; 3]) {
    let (mut lo, mut hi) = ([f32::MAX; 3], [f32::MIN; 3]);
    for v in tris.iter().flatten() {
        for i in 0..3 {
            lo[i] = lo[i].min(v[i]);
            hi[i] = hi[i].max(v[i]);
        }
    }
    (lo, hi)
}

/// How much of the summed volume is really there once overlapping parts count
/// once and holes are taken out: 1 means all of it. Rays go up through the
/// model and keep track of what they are inside of.
fn kept(solid: &[Tri], holes: &[Tri], lo: [f32; 3], hi: [f32; 3]) -> f64 {
    const RAYS: f32 = 320.0;
    let step = ((hi[0] - lo[0]).max(hi[1] - lo[1]) / RAYS).max(1e-4);
    // Off-grid start, so rays do not run along edges drawn at round numbers.
    let from = [lo[0] + step * 0.4137, lo[1] + step * 0.4591];
    let wide = ((hi[0] - lo[0]) / step) as usize + 1;
    let deep = ((hi[1] - lo[1]) / step) as usize + 1;
    let mut hits: Vec<(u32, f32, i8, i8)> = Vec::new();
    for (list, a, b) in [(solid, 1i8, 0i8), (holes, 0, 1)] {
        for t in list {
            let side = |p: [f32; 2], q: [f32; 2], r: [f32; 2]| {
                (q[0] - p[0]) as f64 * (r[1] - p[1]) as f64 - (q[1] - p[1]) as f64 * (r[0] - p[0]) as f64
            };
            let [p, q, r] = t.map(|v| [v[0], v[1]]);
            let turn = side(p, q, r);
            if turn == 0.0 {
                continue;
            }
            let up = turn.signum() as i8;
            let span = |i: usize, n: usize| {
                let (min, max) = (p[i].min(q[i]).min(r[i]), p[i].max(q[i]).max(r[i]));
                let last = ((max - from[i]) / step).floor().min(n as f32 - 1.0);
                (((min - from[i]) / step).ceil().max(0.0) as usize, (last + 1.0).max(0.0) as usize)
            };
            let ((x0, x1), (y0, y1)) = (span(0, wide), span(1, deep));
            for y in y0..y1 {
                for x in x0..x1 {
                    let at = [from[0] + x as f32 * step, from[1] + y as f32 * step];
                    let (u, v, w) = (side(q, r, at) / turn, side(r, p, at) / turn, side(p, q, at) / turn);
                    if u >= 0.0 && v >= 0.0 && w >= 0.0 {
                        let z = u * t[0][2] as f64 + v * t[1][2] as f64 + w * t[2][2] as f64;
                        hits.push(((y * wide + x) as u32, z as f32, -up * a, -up * b));
                    }
                }
            }
        }
    }
    hits.sort_unstable_by(|a, b| a.0.cmp(&b.0).then(a.1.total_cmp(&b.1)));
    let (mut summed, mut real) = (0f64, 0f64);
    for ray in hits.chunk_by(|a, b| a.0 == b.0) {
        // A ray that grazes an edge does not come out even; skip it.
        if ray.iter().map(|h| h.2 as i32).sum::<i32>() != 0 || ray.iter().map(|h| h.3 as i32).sum::<i32>() != 0 {
            continue;
        }
        let (mut inside, mut hole) = (0i32, 0i32);
        for pair in ray.windows(2) {
            inside += pair[0].2 as i32;
            hole += pair[0].3 as i32;
            let run = (pair[1].1 - pair[0].1) as f64;
            summed += run * inside as f64;
            if inside != 0 && hole == 0 {
                real += run;
            }
        }
    }
    if summed.abs() > 0.0 { (real / summed.abs()).clamp(0.0, 1.0) } else { 1.0 }
}

/// Measures the model and returns positions for the viewer: centred, resting
/// on the plate, Y up. `items` marks where each printed item ends in `solid`.
pub fn measure(solid: &[Tri], holes: &[Tri], items: &[usize]) -> Result<(Measured, Vec<f32>), &'static str> {
    if solid.iter().chain(holes).flatten().flatten().any(|c| !c.is_finite() || c.abs() > 1e6) {
        return Err("bad_file");
    }
    let (lo, hi) = bounds(solid);
    if solid.is_empty() || (0..3).all(|i| hi[i] - lo[i] <= 0.0) {
        return Err("empty");
    }
    let mid = [(lo[0] + hi[0]) / 2.0, (lo[1] + hi[1]) / 2.0];
    let (mut volume, mut area, mut flat, mut side, mut open) = (0f64, 0f64, 0f64, 0f64, [0f64; 3]);
    let mut out = Vec::with_capacity((solid.len() + holes.len()) * 9);
    // Measuring around the centre keeps far-off models accurate.
    let centred = |t: &Tri| t.map(|v| [(v[0] - mid[0]) as f64, (v[1] - mid[1]) as f64, (v[2] - lo[2]) as f64]);
    let mut show = |p: [[f64; 3]; 3]| p.iter().for_each(|v| out.extend([v[0] as f32, v[2] as f32, -v[1] as f32]));
    for t in solid {
        let p = centred(t);
        let sub = |a: [f64; 3], b: [f64; 3]| [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        let (u, w) = (sub(p[1], p[0]), sub(p[2], p[0]));
        let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        area += (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt() / 2.0;
        flat += n[2].abs() / 2.0;
        side += n[0].hypot(n[1]) / 2.0;
        volume += (p[0][0] * n[0] + p[0][1] * n[1] + p[0][2] * n[2]) / 6.0;
        for i in 0..3 {
            open[i] += n[i] / 2.0;
        }
        show(p);
    }
    holes.iter().for_each(|t| show(centred(t)));
    let gap = (open[0] * open[0] + open[1] * open[1] + open[2] * open[2]).sqrt();
    let closed = gap < area * 1e-3;
    if closed {
        volume *= kept(solid, holes, lo, hi);
    }
    let mut size = [0f64; 3];
    let mut start = 0;
    for &end in items.iter().chain([&solid.len()]) {
        if let Some(item) = solid.get(start..end).filter(|i| !i.is_empty()) {
            let (lo, hi) = bounds(item);
            size = [0, 1, 2].map(|i| size[i].max((hi[i] - lo[i]) as f64));
        }
        start = end;
    }
    Ok((Measured { volume: volume.abs(), area, flat, side, size, triangles: solid.len(), holes: holes.len(), closed }, out))
}

/// How a model will be printed.
#[derive(serde::Deserialize)]
pub struct Plan {
    pub volume: f64,
    pub flat: f64,
    pub side: f64,
    pub height: f64,
    /// 0 to 100.
    pub infill: f64,
    pub walls: f64,
    /// Layer height, mm.
    pub layer: f64,
    /// Mean thickness of the solid top and bottom, mm.
    pub skin: f64,
    /// g/cm³
    pub density: f64,
    /// Plastic the settings ask for, mm³/s.
    pub flow: f64,
}
#[derive(Serialize)]
pub struct Estimate { pub grams: f64, pub seconds: f64 }

/// Weight and time without slicing: solid walls and skins plus sparse infill.
/// Tuned against ten prints sliced with Anycubic Slicer Next and OrcaSlicer:
/// within 11 % of their weight and 25 % of their time.
pub fn estimate(p: &Plan) -> Estimate {
    const LINE: f64 = 0.45;
    /// Speed, in mm/s, at which starting and stopping costs as much as moving.
    const DRAG: f64 = 115.0;
    /// Slicers slow down so that each layer can cool.
    const LAYER_S: f64 = 10.0;
    const WARM_UP_S: f64 = 240.0;
    if p.volume <= 0.0 {
        return Estimate { grams: 0.0, seconds: 0.0 };
    }
    let sides = (1.0 - p.side * p.walls * LINE / (2.0 * p.volume)).max(0.0);
    let ends = (1.0 - p.flat * p.skin / p.volume).max(0.0);
    let core = p.volume * sides * sides * ends;
    let plastic = p.volume - core + core * (p.infill / 100.0).clamp(0.0, 1.0);
    let layer = p.layer.max(0.04);
    let pace = 1.0 / (1.0 / p.flow.max(0.5) + 1.0 / (DRAG * LINE * layer));
    let seconds = (plastic / pace).max(p.height / layer * LAYER_S) + WARM_UP_S;
    Estimate { grams: plastic / 1000.0 * p.density, seconds }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    pub fn cube(s: f32) -> Vec<Tri> {
        let v = |i: usize| [(i & 1) as f32 * s, (i >> 1 & 1) as f32 * s, (i >> 2 & 1) as f32 * s];
        [[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4],
         [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]]
            .map(|t| t.map(v)).to_vec()
    }
    pub fn binary(tris: &[Tri]) -> Vec<u8> {
        let mut b = vec![0u8; 80];
        b.extend((tris.len() as u32).to_le_bytes());
        for t in tris {
            b.extend([0u8; 12]);
            t.iter().flatten().for_each(|f| b.extend(f.to_le_bytes()));
            b.extend([0u8; 2]);
        }
        b
    }
    #[test]
    fn measures_a_cube() {
        let (m, pos) = measure(&parse_stl(&binary(&cube(20.0))).unwrap(), &[], &[]).unwrap();
        assert!((m.volume - 8000.0).abs() < 1e-3 && (m.area - 2400.0).abs() < 1e-3 && m.closed);
        assert_eq!(m.size, [20.0; 3]);
        assert!(pos.chunks(3).all(|p| p[1] >= 0.0 && p[1] <= 20.0 && p[0].abs() <= 10.0));
    }
    #[test]
    fn ascii_matches_binary() {
        let mut s = String::from("solid c\n");
        for t in cube(20.0) {
            s += "facet normal 0 0 0\nouter loop\n";
            for v in t { s += &format!("vertex {} {} {}\n", v[0], v[1], v[2]); }
            s += "endloop\nendfacet\n";
        }
        assert_eq!(parse_stl(s.as_bytes()).unwrap(), cube(20.0));
    }
    #[test]
    fn spots_holes() { assert!(!measure(&cube(20.0)[2..], &[], &[]).unwrap().0.closed); }
    #[test]
    fn rejects_bad_input() {
        assert!(parse_stl(b"").is_err());
        assert!(parse_stl(&[0xff; 200]).is_err());
        assert!(parse_stl(b"solid x vertex 1 nope 3").is_err());
        assert!(measure(&[], &[], &[]).is_err());
        assert!(measure(&[[[f32::NAN; 3]; 3]], &[], &[]).is_err());
    }
    #[test]
    fn overlapping_parts_count_once() {
        let mut two = cube(20.0);
        two.extend(cube(20.0).iter().map(|t| t.map(|v| [v[0] + 10.0, v[1], v[2]])));
        let (m, _) = measure(&two, &[], &[]).unwrap();
        assert!((m.volume - 12000.0).abs() < 60.0, "{}", m.volume);
    }
    /// Figures from the slicers themselves (cm³, minutes) for the same files.
    #[test]
    fn stays_close_to_real_slicers() {
        let kobra = |volume, area, flat, height, walls, infill| Plan { volume, side: area - flat, flat, height, walls, infill, layer: 0.2, skin: 0.8, density: 1.0, flow: 16.0 };
        for (name, plan, cm3, minutes) in [
            ("20 mm cube", kobra(8e3, 2400., 800., 20., 6., 25.), 4.90, 22.4),
            ("60 mm cube", kobra(216e3, 21600., 7200., 60., 6., 25.), 81.14, 243.3),
            ("60 mm cube, light", kobra(216e3, 21600., 7200., 60., 2., 15.), 47.91, 139.6),
            ("plate", kobra(24e3, 13280., 12000., 4., 6., 25.), 15.19, 36.8),
            ("tower", kobra(12960., 4608., 288., 90., 6., 25.), 9.88, 92.9),
        ] {
            let e = estimate(&plan);
            assert!((e.grams / cm3 - 1.0).abs() < 0.12, "{name}: {} cm3", e.grams);
            assert!((e.seconds / 60.0 / minutes - 1.0).abs() < 0.25, "{name}: {} min", e.seconds / 60.0);
        }
    }
}
