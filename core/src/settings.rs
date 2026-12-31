//! The print profile a slicer saves inside a 3MF. Bambu Studio, OrcaSlicer and
//! Anycubic Slicer Next write JSON; PrusaSlicer writes "; key = value" lines.

use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;

type Own = HashMap<String, String>;

#[derive(Serialize, Default, Debug, Clone, PartialEq)]
pub struct Settings {
    pub filament: Option<String>,
    /// "#rrggbb"
    pub color: Option<String>,
    /// Per kg, as typed in the filament profile.
    pub cost: Option<f64>,
    /// 0 to 100.
    pub infill: Option<f64>,
    pub walls: Option<f64>,
    pub layer: Option<f64>,
    /// Mean thickness of the solid top and bottom, mm.
    pub skin: Option<f64>,
    /// mm³/s
    pub flow: Option<f64>,
}

fn number(s: &str) -> Option<f64> {
    s.trim().trim_end_matches(['%', 'm']).trim().parse().ok().filter(|n: &f64| n.is_finite() && *n >= 0.0)
}

impl Settings {
    pub fn from_json(bytes: &[u8], own: &Own) -> Option<Self> {
        let all: HashMap<String, Value> = serde_json::from_slice(bytes).ok()?;
        Some(Self::build(own, |key, slot| match all.get(key)? {
            Value::Array(list) => list.get(slot).or(list.first())?.as_str().map(str::to_string),
            Value::String(s) => Some(s.clone()),
            other => Some(other.to_string()),
        }))
    }
    pub fn from_ini(bytes: &[u8], own: &Own) -> Option<Self> {
        let text = String::from_utf8_lossy(bytes);
        let all: HashMap<&str, &str> = text.lines()
            .filter_map(|l| l.trim_start_matches([';', ' ']).split_once('='))
            .map(|(k, v)| (k.trim(), v.trim())).collect();
        if all.is_empty() {
            return None;
        }
        Some(Self::build(own, |key, slot| {
            let v = all.get(key)?;
            // Text lists use ";" and number lists ",".
            let list: Vec<_> = v.split(if v.contains(';') { ';' } else { ',' }).collect();
            list.get(slot).or(list.first()).map(|s| s.trim().trim_matches('"').to_string())
        }))
    }
    fn build(own: &Own, look: impl Fn(&str, usize) -> Option<String>) -> Self {
        let slot = own.get("extruder").and_then(|s| s.parse::<usize>().ok()).unwrap_or(1).max(1) - 1;
        // Each setting has its Bambu-style name and its Prusa one; the object's own value wins.
        let any = |keys: [&str; 2]| keys.iter().find_map(|k| own.get(*k).cloned().or_else(|| look(k, slot))).filter(|s| !s.is_empty() && s != "nil");
        let num = |keys| any(keys).and_then(|s| number(&s));
        let layer = num(["layer_height", "layer_height"]).filter(|n| (0.02..=2.0).contains(n));
        let walls = num(["wall_loops", "perimeters"]).filter(|n| *n <= 100.0);
        let side = |layers, least| {
            let n = num(layers)? * layer?;
            Some(n.max(num(least).unwrap_or(0.0)).min(50.0))
        };
        let top = side(["top_shell_layers", "top_solid_layers"], ["top_shell_thickness", "top_solid_min_thickness"]);
        let bottom = side(["bottom_shell_layers", "bottom_solid_layers"], ["bottom_shell_thickness", "bottom_solid_min_thickness"]);
        let cap = num(["filament_max_volumetric_speed", "filament_max_volumetric_speed"]).filter(|n| *n > 0.0).unwrap_or(60.0);
        let line = |keys| Some((num(keys).filter(|n| *n > 0.0)? * 0.45 * layer?).min(cap));
        let speeds = [
            line(["outer_wall_speed", "external_perimeter_speed"]),
            line(["inner_wall_speed", "perimeter_speed"]),
            line(["sparse_infill_speed", "infill_speed"]),
        ];
        let known: Vec<f64> = speeds.into_iter().flatten().collect();
        Settings {
            filament: any(["filament_type", "filament_type"]).map(|s| s.chars().take(24).collect()),
            color: any(["filament_colour", "extruder_colour"])
                .and_then(|c| c.get(..7).map(str::to_ascii_lowercase))
                .filter(|c| c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit())),
            cost: num(["filament_cost", "filament_cost"]).filter(|n| *n > 0.0),
            infill: num(["sparse_infill_density", "fill_density"]).map(|n| n.min(100.0)),
            walls,
            layer,
            skin: top.zip(bottom).map(|(a, b)| (a + b) / 2.0),
            flow: (!known.is_empty()).then(|| (known.len() as f64 / known.iter().map(|n| 1.0 / n).sum::<f64>()).clamp(0.5, 60.0)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_prusa() {
        let ini = b"; fill_density = 20%\n; perimeters = 3\n; layer_height = 0.2\n; filament_type = PLA;PETG\n; extruder_colour = #FF8000;#112233\n; filament_cost = 21,30\n; top_solid_layers = 5\n; bottom_solid_layers = 4\n; perimeter_speed = 45\n";
        let s = Settings::from_ini(ini, &Own::from([("extruder".into(), "2".into()), ("fill_density".into(), "40%".into())])).unwrap();
        assert_eq!((s.filament.as_deref(), s.color.as_deref(), s.cost), (Some("PETG"), Some("#112233"), Some(30.0)));
        assert_eq!((s.infill, s.walls), (Some(40.0), Some(3.0)));
        assert!((s.skin.unwrap() - 0.9).abs() < 1e-9 && (s.flow.unwrap() - 4.05).abs() < 1e-9);
    }
    #[test]
    fn nonsense_leaves_everything_unknown() {
        let s = Settings::from_json(br#"{"filament_colour":["azul"],"layer_height":"-3","wall_loops":{},"filament_cost":[]}"#, &Own::new()).unwrap();
        assert_eq!(s, Settings::default());
        assert!(Settings::from_json(b"nope", &Own::new()).is_none() && Settings::from_ini(b"", &Own::new()).is_none());
    }
}
