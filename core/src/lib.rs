//! D-Calc core, compiled to WebAssembly.
//!
//! The boundary is deliberately small: JSON or raw bytes in, JSON out, plus one
//! buffer of vertex positions for the viewer.

pub mod gcode;
pub mod mesh;
pub mod pricing;
pub mod settings;
pub mod threemf;

use serde::Serialize;
use std::cell::RefCell;

#[derive(Serialize, Default)]
struct Analysis {
    #[serde(skip_serializing_if = "Option::is_none")]
    mesh: Option<mesh::Measured>,
    #[serde(skip_serializing_if = "Option::is_none")]
    sliced: Option<gcode::Sliced>,
    #[serde(skip_serializing_if = "Option::is_none")]
    settings: Option<settings::Settings>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<&'static str>,
}

fn analyse(kind: u32, bytes: &[u8]) -> Result<(Analysis, Vec<f32>), &'static str> {
    let p = match kind {
        0 => threemf::Parsed { solid: mesh::parse_stl(bytes)?, holes: vec![], items: vec![], sliced: None, settings: None },
        1 => threemf::parse(bytes)?,
        _ => {
            let s = gcode::parse(bytes).ok_or("no_slicer_data")?;
            return Ok((Analysis { sliced: Some(s), ..Default::default() }, Vec::new()));
        }
    };
    let (sliced, settings) = (p.sliced, p.settings);
    match mesh::measure(&p.solid, &p.holes, &p.items) {
        // Beyond this the measurements are what matters; drawing it would choke a phone.
        Ok((m, _)) if m.triangles + m.holes > 3_000_000 => Ok((Analysis { mesh: Some(m), sliced, settings, error: None }, Vec::new())),
        Ok((m, pos)) => Ok((Analysis { mesh: Some(m), sliced, settings, error: None }, pos)),
        // Sliced-only 3MF files carry no geometry but still price fine.
        Err("empty") if sliced.is_some() => Ok((Analysis { sliced, settings, ..Default::default() }, Vec::new())),
        Err(e) => Err(e),
    }
}

thread_local! {
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static POSITIONS: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) };
}

/// Keeps the result alive until the next call and returns its length.
fn emit(value: &impl Serialize) -> usize {
    let bytes = serde_json::to_vec(value).unwrap_or_else(|_| b"{\"error\":\"internal\"}".to_vec());
    OUT.with(|o| {
        *o.borrow_mut() = bytes;
        o.borrow().len()
    })
}

#[no_mangle]
pub extern "C" fn out_ptr() -> *const u8 { OUT.with(|o| o.borrow().as_ptr()) }
#[no_mangle]
pub extern "C" fn positions_ptr() -> *const f32 { POSITIONS.with(|p| p.borrow().as_ptr()) }
#[no_mangle]
pub extern "C" fn positions_len() -> usize { POSITIONS.with(|p| p.borrow().len()) }

/// Reserves `len` bytes for the caller to fill; the next `quote` or `analyze`
/// call with the same `len` takes ownership and frees them.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// # Safety
/// `ptr` must come from `alloc(len)` and must not be used again.
unsafe fn take(ptr: *mut u8, len: usize) -> Box<[u8]> {
    Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len))
}

/// # Safety
/// See [`alloc`].
#[no_mangle]
pub unsafe extern "C" fn quote(ptr: *mut u8, len: usize) -> usize {
    let input = take(ptr, len);
    match serde_json::from_slice::<pricing::Request>(&input) {
        Ok(req) => emit(&pricing::quote(&req)),
        Err(_) => emit(&Analysis { error: Some("bad_input"), ..Default::default() }),
    }
}

/// # Safety
/// See [`alloc`]. `kind`: 0 STL, 1 3MF, 2 G-code.
#[no_mangle]
pub unsafe extern "C" fn analyze(kind: u32, ptr: *mut u8, len: usize) -> usize {
    let input = take(ptr, len);
    let (analysis, positions) = analyse(kind, &input)
        .unwrap_or_else(|e| (Analysis { error: Some(e), ..Default::default() }, Vec::new()));
    POSITIONS.with(|p| *p.borrow_mut() = positions);
    emit(&analysis)
}

/// # Safety
/// See [`alloc`]. Takes a [`mesh::Plan`] as JSON.
#[no_mangle]
pub unsafe extern "C" fn estimate(ptr: *mut u8, len: usize) -> usize {
    match serde_json::from_slice::<mesh::Plan>(&take(ptr, len)) {
        Ok(plan) => emit(&mesh::estimate(&plan)),
        Err(_) => emit(&Analysis { error: Some("bad_input"), ..Default::default() }),
    }
}
