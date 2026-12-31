//! Several processor cores train one model. The result does not depend on how many there are: every line of the text leaves
//! its gradients in a place of its own, and they are always added up in the same order.
use crate::trainer::Trainer;
use std::sync::{
    atomic::{AtomicUsize, Ordering::Relaxed},
    Mutex,
};

pub struct Plan {
    pub steps: u32,
    /// How many pieces of the text it looks at before each step.
    pub lines: usize,
    pub threads: usize,
}
pub struct Note {
    pub step: u32,
    pub loss: f32,
    /// The mistake on the part it never saw, at the last exam. NaN when the text is too short for one.
    pub held: f32,
}
/// Steps from one exam to the next, and how many pieces are asked.
const EXAM: u32 = 20;
const QUESTIONS: usize = 16;

/// Gives the step whose weights were kept: the ones that did best on the part it never saw.
pub fn train(main: &mut Trainer, plan: &Plan, mut each: impl FnMut(&Note)) -> u32 {
    let lines = plan.lines.max(1);
    let threads = plan.threads.clamp(1, lines);
    let n = main.model.weights.len();
    let mut twins: Vec<Trainer> = (0..threads).map(|_| main.twin()).collect();
    let slots: Vec<Mutex<(f32, Vec<f32>)>> = (0..lines).map(|_| Mutex::new((0.0, vec![0.0; n]))).collect();
    let mut held = main.exam(QUESTIONS);
    let mut best: Option<(f32, u32, Vec<f32>)> = None;
    for i in 0..plan.steps {
        let weights = &main.model.weights;
        let next = AtomicUsize::new(0);
        std::thread::scope(|s| {
            for t in &mut twins {
                let (next, slots) = (&next, &slots);
                s.spawn(move || {
                    t.model.weights.copy_from_slice(weights);
                    // Whoever is free takes the next line, so a slow core holds nobody up.
                    loop {
                        let k = next.fetch_add(1, Relaxed);
                        let Some(slot) = slots.get(k) else { break };
                        let Ok(mut slot) = slot.lock() else { break };
                        std::mem::swap(&mut t.model.grads, &mut slot.1);
                        slot.0 = t.study(1, u64::from(i) * lines as u64 + k as u64 + 1);
                        std::mem::swap(&mut t.model.grads, &mut slot.1);
                    }
                });
            }
        });
        let mut slots: Vec<_> = slots.iter().filter_map(|s| s.lock().ok()).collect();
        let loss = slots.iter().map(|s| s.0).sum::<f32>() / lines as f32;
        // The mean of all the gradients, each core on its own part of the weights.
        let part = n.div_ceil(threads);
        let k = 1.0 / lines as f32;
        main.model.grads.resize(n, 0.0);
        std::thread::scope(|s| {
            let mut pieces: Vec<_> = slots.iter_mut().map(|s| s.1.chunks_mut(part)).collect();
            for to in main.model.grads.chunks_mut(part) {
                let from: Vec<&mut [f32]> = pieces.iter_mut().filter_map(Iterator::next).collect();
                s.spawn(move || {
                    for from in from {
                        for (g, o) in to.iter_mut().zip(from) {
                            *g += *o;
                            *o = 0.0;
                        }
                    }
                    to.iter_mut().for_each(|g| *g *= k);
                });
            }
        });
        drop(slots);
        let warm = ((i + 1) as f32 / 12.0).min(1.0);
        let left = 0.5 + 0.5 * (std::f32::consts::PI * i as f32 / plan.steps as f32).cos();
        main.model.step(3e-3 * warm * (0.08 + 0.92 * left));

        let last = i + 1 == plan.steps;
        if (i + 1) % EXAM == 0 || last {
            held = main.exam(QUESTIONS);
            if best.as_ref().is_none_or(|b| held < b.0) {
                let mut kept = best.take().map_or_else(Vec::new, |b| b.2);
                kept.clear();
                kept.extend_from_slice(&main.model.weights);
                best = Some((held, i + 1, kept));
            }
        }
        each(&Note { step: i + 1, loss, held });
    }
    match best {
        Some((score, step, weights)) if score < held => {
            main.model.weights = weights;
            step
        }
        _ => plan.steps,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Config;

    #[test]
    fn any_number_of_threads_gives_the_same_model() {
        let text = "The smith folds the iron. The rider ties the helmet. The rain falls on the gate.\n".repeat(20);
        let run = |threads| {
            let mut t = Trainer::new(&text, 300, Config { vocab: 0, dim: 32, layers: 2, heads: 2, hidden: 48, ctx: 24 }, 7).unwrap();
            let mut losses = Vec::new();
            train(&mut t, &Plan { steps: 25, lines: 5, threads }, |n| losses.push(n.loss));
            (t.model.weights, losses)
        };
        let one = run(1);
        assert!(one.1[24] < one.1[0] * 0.8, "{:?}", one.1);
        for threads in [2, 3, 64] {
            assert!(run(threads) == one, "{threads} threads");
        }
    }

    /// A text that says one thing and then another: learning the first part by heart makes the exam worse.
    #[test]
    fn keeps_the_weights_that_did_best() {
        let mut chance = crate::math::Rng::new(4);
        let words = ["iron", "gate", "rain", "helmet", "smith", "river", "horse", "stone", "lamp", "bread"];
        let text: String = (0..400).map(|_| format!("{} ", words[chance.below(10)])).collect();
        let mut t = Trainer::new(&text, 300, Config { vocab: 0, dim: 48, layers: 2, heads: 2, hidden: 96, ctx: 32 }, 7).unwrap();
        let mut held = Vec::new();
        let step = train(&mut t, &Plan { steps: 200, lines: 4, threads: 2 }, |n| held.push(n.held));
        let best = held[19..].iter().copied().fold(f32::MAX, f32::min);
        assert!(step < 200 && held[199] > best, "it did not learn by heart: {step} {best} {}", held[199]);
        assert_eq!(t.exam(QUESTIONS), best);
    }
}
