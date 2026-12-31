//! Kabto's own engine. It has no dependency and talks to the page through a few plain functions.
//!
//! - `tokenizer`: cuts a text into pieces, learned from the text itself
//! - `math`, `model`: a small Llama, forward and backward
//! - `trainer`: a run, its exam and its corrections
//! - `team`: the same run on several processor cores (the browser has its own way, in app/js/engine-worker.js)
//! - `file`: Kabto's own model file, and GGUF
//! - `solid`: turns a 3D scene into one closed mesh, saved as GLB or STL
pub mod file;
pub mod math;
pub mod model;
pub mod solid;
#[cfg(not(target_arch = "wasm32"))]
pub mod team;
pub mod tokenizer;
pub mod trainer;

#[cfg(target_arch = "wasm32")]
mod web;
