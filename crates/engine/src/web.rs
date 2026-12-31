//! The functions the page calls. Texts and files go in through `room` and come out through `out` and `out_len`.
//! One worker owns one instance of the engine, so there is only ever one caller.
use crate::{file, model::Config, solid, trainer::Trainer};
use std::cell::RefCell;

#[derive(Default)]
struct State {
    room: Vec<u8>,
    out: Vec<u8>,
    run: Option<Trainer>,
}
thread_local!(static STATE: RefCell<State> = RefCell::default());

fn with<T>(f: impl FnOnce(&mut State) -> T) -> T {
    STATE.with(|s| f(&mut s.borrow_mut()))
}
fn run<T>(none: T, f: impl FnOnce(&mut Trainer) -> T) -> T {
    with(|s| s.run.as_mut().map_or(none, f))
}

/// Makes room for `n` bytes from the page and says where.
#[no_mangle]
extern "C" fn room(n: usize) -> *mut u8 {
    with(|s| {
        s.room = vec![0; n];
        s.room.as_mut_ptr()
    })
}
#[no_mangle]
extern "C" fn out() -> *const u8 {
    with(|s| s.out.as_ptr())
}
#[no_mangle]
extern "C" fn out_len() -> usize {
    with(|s| s.out.len())
}

/// The text to learn is in the room. Gives the number of weights, or 0.
#[no_mangle]
extern "C" fn start(tokens: usize, dim: usize, layers: usize, heads: usize, hidden: usize, ctx: usize, seed: u32) -> usize {
    with(|s| {
        let text = String::from_utf8_lossy(&s.room).into_owned();
        s.run = Trainer::new(&text, tokens, Config { vocab: 0, dim, layers, heads, hidden, ctx }, u64::from(seed));
        s.run.as_ref().map_or(0, |r| r.model.weights.len())
    })
}
/// A model file is in the room.
#[no_mangle]
extern "C" fn open() -> usize {
    with(|s| {
        s.run = file::unpack(&s.room).map(|(m, t)| Trainer::open(m, t));
        s.run.as_ref().map_or(0, |r| r.model.weights.len())
    })
}
/// The text to learn is in the room, for a model that was opened.
#[no_mangle]
extern "C" fn read_text() -> bool {
    with(|s| {
        let text = String::from_utf8_lossy(&s.room).into_owned();
        s.run.as_mut().is_some_and(|r| r.read(&text))
    })
}
#[no_mangle]
extern "C" fn learn_tokens() -> usize {
    run(0, |r| r.counts().0)
}
#[no_mangle]
extern "C" fn vocab() -> usize {
    run(0, |r| r.model.cfg.vocab)
}
#[no_mangle]
extern "C" fn study(lines: usize, seed: u32) -> f32 {
    run(f32::NAN, |r| if r.counts().0 > 16 { r.study(lines.max(1), u64::from(seed)) } else { f32::NAN })
}
/// Where the gradients are: several workers put theirs together before they take the same step.
#[no_mangle]
extern "C" fn grads() -> *mut f32 {
    run(std::ptr::null_mut(), |r| {
        r.model.grads.resize(r.model.weights.len(), 0.0);
        r.model.grads.as_mut_ptr()
    })
}
#[no_mangle]
extern "C" fn step(rate: f32) {
    run((), |r| r.model.step(rate));
}
#[no_mangle]
extern "C" fn exam(lines: usize) -> f32 {
    run(f32::NAN, |r| r.exam(lines))
}
/// The room holds the start of the text; what the model writes goes out.
#[no_mangle]
extern "C" fn write(count: usize, heat: f32, seed: u32) {
    with(|s| {
        let start = String::from_utf8_lossy(&s.room).into_owned();
        s.out = s.run.as_ref().map(|r| r.write(&start, count.min(2000), heat, u64::from(seed))).unwrap_or_default();
    });
}
/// The room holds the question and the right answer; `cut` is where the answer begins.
#[no_mangle]
extern "C" fn teach(cut: usize) -> bool {
    with(|s| {
        let cut = cut.min(s.room.len());
        let (ask, answer) = s.room.split_at(cut);
        let (ask, answer) = (String::from_utf8_lossy(ask).into_owned(), String::from_utf8_lossy(answer).into_owned());
        s.run.as_mut().is_some_and(|r| r.teach(&ask, &answer))
    })
}
#[no_mangle]
extern "C" fn repeat(rate: f32, seed: u32) -> f32 {
    run(f32::NAN, |r| r.repeat(rate, u64::from(seed)))
}
#[no_mangle]
extern "C" fn knows() -> bool {
    run(false, |r| r.knows())
}
#[no_mangle]
extern "C" fn pack() {
    with(|s| s.out = s.run.as_ref().map(|r| file::pack(&r.model, &r.tokens)).unwrap_or_default());
}
/// The room holds the name of the model.
#[no_mangle]
extern "C" fn gguf() {
    with(|s| {
        let name = String::from_utf8_lossy(&s.room).into_owned();
        s.out = s.run.as_ref().map(|r| file::gguf(&r.model, &r.tokens, &name)).unwrap_or_default();
    });
}
/// The room holds a scene as numbers (see `solid`). kind 0: GLB, 1: STL, 2: small, for the games. Gives the number of triangles.
#[no_mangle]
extern "C" fn mesh(cells: usize, kind: u32) -> usize {
    with(|s| {
        let nums: Vec<f32> = s.room.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
        let Some(m) = solid::Scene::read(&nums).map(|sc| sc.mesh(cells.clamp(16, 320))) else { return 0 };
        s.out = match kind {
            0 => m.glb(),
            1 => m.stl(),
            _ => m.small(),
        };
        m.faces.len()
    })
}
