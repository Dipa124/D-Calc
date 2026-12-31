//! Reads what the slicer already worked out from G-code comments.
//! Covers PrusaSlicer, OrcaSlicer, Bambu Studio, Anycubic Slicer Next and Cura.

use serde::Serialize;

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct Sliced {
    pub grams: f64,
    pub seconds: f64,
    pub filament: Option<String>,
}

/// "1d 2h 3m 4s" → seconds.
fn duration(text: &str) -> f64 {
    let mut total = 0.0;
    let mut number = String::new();
    for c in text.chars() {
        match c {
            '0'..='9' | '.' => number.push(c),
            ' ' => {}
            _ => {
                let n: f64 = number.parse().unwrap_or(0.0);
                number.clear();
                total += n * match c { 'd' => 86400.0, 'h' => 3600.0, 'm' => 60.0, 's' => 1.0, _ => break };
            }
        }
    }
    total
}

/// Sums "1.2, 3.4" (one value per filament).
fn values(text: &str) -> f64 {
    text.split([',', ';'])
        .filter_map(|v| v.trim().parse::<f64>().ok())
        .filter(|v| v.is_finite() && *v > 0.0)
        .sum()
}

pub fn parse(bytes: &[u8]) -> Option<Sliced> {
    let mut out = Sliced::default();
    let mut metres = 0.0;
    for line in bytes.split(|b| *b == b'\n').filter(|l| l.first() == Some(&b';') && l.len() < 4096) {
        let Ok(line) = std::str::from_utf8(line) else { continue };
        let line = line[1..].trim();
        if let Some(t) = line.strip_prefix("TIME:") {
            out.seconds = out.seconds.max(t.trim().parse().unwrap_or(0.0));
            continue;
        }
        if let Some(t) = line.strip_prefix("Filament used:") {
            metres = t.split(',').filter_map(|v| v.trim().trim_end_matches('m').parse::<f64>().ok()).sum();
            continue;
        }
        // Bambu packs two values in one comment.
        if let Some(i) = line.find("total estimated time:") {
            out.seconds = out.seconds.max(duration(line[i + 21..].trim()));
            continue;
        }
        let Some((key, value)) = line.split_once(['=', ':']) else { continue };
        let (key, value) = (key.trim(), value.trim());
        match key {
            "filament used [g]" | "total filament used [g]" | "total filament weight [g]" => {
                out.grams = out.grams.max(values(value));
            }
            "estimated printing time (normal mode)" => out.seconds = out.seconds.max(duration(value)),
            "filament_type" => {
                let first = value.split(';').next().unwrap_or("").trim_matches('"').trim();
                if !first.is_empty() && first.len() <= 24 {
                    out.filament = Some(first.to_string());
                }
            }
            _ => {}
        }
    }
    if out.grams == 0.0 && metres > 0.0 {
        // Cura gives length only: 1.75 mm filament at PLA density.
        out.grams = metres * 100.0 * std::f64::consts::PI * 0.0875f64.powi(2) * 1.24;
    }
    (out.grams > 0.0 || out.seconds > 0.0).then_some(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn prusa_and_orca() {
        let s = parse(b"G1 X1\n; filament used [g] = 10.5, 2.5\n; total filament used [g] = 13.0\n; estimated printing time (normal mode) = 1d 2h 3m 4s\n; estimated printing time (silent mode) = 9d\n; filament_type = PETG;PLA\n").unwrap();
        assert_eq!(s, Sliced { grams: 13.0, seconds: 93784.0, filament: Some("PETG".into()) });
    }
    #[test]
    fn bambu() {
        let s = parse(b"; model printing time: 22m 3s; total estimated time: 29m 10s\r\n; total filament weight [g] : 12.34\r\n").unwrap();
        assert_eq!((s.grams, s.seconds), (12.34, 1750.0));
    }
    #[test]
    fn cura() {
        let s = parse(b";TIME:3600\n;Filament used: 10m\n").unwrap();
        assert_eq!(s.seconds, 3600.0);
        assert!((s.grams - 29.8).abs() < 0.1);
    }
    #[test]
    fn nothing_useful() { assert!(parse(b"G28\n; hello\n\xff\xfe").is_none()); }
}
