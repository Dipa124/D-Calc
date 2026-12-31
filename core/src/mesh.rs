//! STL reading and geometry measurements. Input is untrusted: every size is
//! checked against the bytes that are really there before allocating.

use serde::Serialize;

pub const MAX_TRIANGLES: usize = 3_000_000;
pub type Tri = [[f32; 3]; 3];

#[derive(Serialize, Debug, Clone)]
pub struct Measured {
    /// mm³
    pub volume: f64,
    /// mm²
    pub area: f64,
    /// Width, depth, height in mm.
    pub size: [f64; 3],
    pub triangles: usize,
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

/// Measures the mesh and returns positions for the viewer: centred, resting on
/// the plate, Y up.
pub fn measure(tris: &[Tri]) -> Result<(Measured, Vec<f32>), &'static str> {
    let mut lo = [f32::MAX; 3];
    let mut hi = [f32::MIN; 3];
    for v in tris.iter().flatten() {
        for i in 0..3 {
            if !v[i].is_finite() || v[i].abs() > 1e6 {
                return Err("bad_file");
            }
            lo[i] = lo[i].min(v[i]);
            hi[i] = hi[i].max(v[i]);
        }
    }
    if tris.is_empty() || (0..3).all(|i| hi[i] - lo[i] <= 0.0) {
        return Err("empty");
    }
    let mid = [(lo[0] + hi[0]) / 2.0, (lo[1] + hi[1]) / 2.0];
    let (mut volume, mut area, mut open) = (0f64, 0f64, [0f64; 3]);
    let mut out = Vec::with_capacity(tris.len() * 9);
    for t in tris {
        // Measuring around the centre keeps far-off models accurate.
        let p = t.map(|v| [(v[0] - mid[0]) as f64, (v[1] - mid[1]) as f64, (v[2] - lo[2]) as f64]);
        let sub = |a: [f64; 3], b: [f64; 3]| [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        let (u, w) = (sub(p[1], p[0]), sub(p[2], p[0]));
        let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        area += (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt() / 2.0;
        volume += (p[0][0] * n[0] + p[0][1] * n[1] + p[0][2] * n[2]) / 6.0;
        for i in 0..3 {
            open[i] += n[i] / 2.0;
        }
        for v in p {
            out.extend([v[0] as f32, v[2] as f32, -v[1] as f32]);
        }
    }
    let gap = (open[0] * open[0] + open[1] * open[1] + open[2] * open[2]).sqrt();
    let size = [0, 1, 2].map(|i| (hi[i] - lo[i]) as f64);
    Ok((
        Measured { volume: volume.abs(), area, size, triangles: tris.len(), closed: gap < area * 1e-3 },
        out,
    ))
}

/// Rough print estimate from geometry: a solid skin plus sparse infill.
/// Returns grams and seconds.
pub fn estimate(volume: f64, area: f64, infill: f64, density: f64, flow: f64) -> (f64, f64) {
    const SKIN_MM: f64 = 0.9;
    const WARM_UP_S: f64 = 300.0;
    let skin = (area * SKIN_MM).min(volume);
    let plastic = skin + (volume - skin) * infill.clamp(0.0, 1.0);
    (plastic / 1000.0 * density, plastic / flow.max(0.5) + WARM_UP_S)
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
        let (m, pos) = measure(&parse_stl(&binary(&cube(20.0))).unwrap()).unwrap();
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
    fn spots_holes() { assert!(!measure(&cube(20.0)[2..]).unwrap().0.closed); }
    #[test]
    fn rejects_bad_input() {
        assert!(parse_stl(b"").is_err());
        assert!(parse_stl(&[0xff; 200]).is_err());
        assert!(parse_stl(b"solid x vertex 1 nope 3").is_err());
        assert!(measure(&[]).is_err());
        assert!(measure(&[[[f32::NAN; 3]; 3]]).is_err());
    }
    #[test]
    fn estimate_is_between_hollow_and_solid() {
        let (g, s) = estimate(8000.0, 2400.0, 0.15, 1.24, 9.0);
        assert!(g > 2.6 && g < 9.92 && s > 300.0);
    }
}
