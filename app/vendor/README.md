# Vendored runtime

Used by `app/js/browser-worker.js`, to run a model inside the browser, by `app/js/files.js`, to read a PDF, and by `app/js/seal-worker.js`, to sign. Fetched only when needed. Taken from npm on 29 December 2026, unchanged except for `pqc.min.js`, which was bundled on 30 December. Nothing here is loaded from a CDN.

| File | Bytes | From | License |
| --- | --- | --- | --- |
| transformers.min.js | 651,545 | @huggingface/transformers 4.4.0 (contains @huggingface/jinja 0.5.x, @huggingface/tokenizers 0.3.x and the JavaScript of onnxruntime-web 1.31.1) | Apache-2.0, MIT, Apache-2.0, MIT |
| ort-wasm-simd-threaded.asyncify.wasm | 28,747,738 | onnxruntime-web 1.31.1, for WebGPU models | MIT |
| ort-wasm-simd-threaded.asyncify.mjs | 53,457 | same | MIT |
| ort-wasm-simd-threaded.wasm | 14,848,852 | onnxruntime-web 1.31.1, for the small model without WebGPU | MIT |
| ort-wasm-simd-threaded.mjs | 24,738 | same | MIT |
| pqc.min.js | 46,427 | The kit of X Layer for post-quantum signatures, github.com/okx/xlayer-sdk pqc/js 0.1.0, with @noble/post-quantum 0.7.1, @noble/hashes 2.4.0 and @noble/curves, put in one file with esbuild 0.25 | MIT OR Apache-2.0, MIT |
| pdfjs/pdf.min.mjs | 474,284 | pdfjs-dist 6.5.438, Mozilla, to read a PDF that you attach | Apache-2.0 |
| pdfjs/pdf.worker.min.mjs | 1,271,915 | same | Apache-2.0 |
| ../icons/makers.svg | 28,112 | 21 small signs of makers from @lobehub/icons-static-svg 1.107.0, put in one file. The signs belong to their owners. Kabto shows them only to say who made a model | MIT |

A visitor fetches one pair, never both: 29.5 MB with WebGPU, 15.5 MB without (7.3 MB and 4.0 MB when the host compresses with gzip).

License texts are in `licenses/`. The ONNX Runtime texts come from the `onnxruntime` 1.32.0 Python package, because the npm package has none.

To update: `npm pack @huggingface/transformers`, copy `dist/transformers.min.js`, then take the four `ort-*` files from the exact `onnxruntime-web` version named in its `package.json`.

Model files are not here. They are downloaded from huggingface.co by the user. Nine are Apache-2.0 according to their pages: Qwen/Qwen2.5-0.5B-Instruct, Qwen/Qwen3-0.6B, Qwen/Qwen3-1.7B, Qwen/Qwen3.5-0.8B, Qwen/Qwen3.5-2B and Qwen/Qwen2.5-Coder-1.5B-Instruct (the converted onnx-community repositories do not repeat a license), HuggingFaceTB/SmolLM2-360M-Instruct, onnx-community/granite-4.0-1b-ONNX-web (from ibm-granite/granite-4.0-1b), and onnx-community/Bonsai-1.7B-ONNX (from prism-ml/Bonsai-1.7B-unpacked, read on 31 December 2026). Two are not Apache-2.0: onnx-community/LFM3-1.7B-ONNX and onnx-community/LFM2.5-350M-ONNX (from LiquidAI/LFM3-1.7B and LiquidAI/LFM2.5-350M) carry the LFM Open License v1.0 of Liquid AI, read on 1 January 2027. It allows commercial use only below 10 million dollars of revenue a year.

LFM3 needs Transformers.js 4.3.2 or later, according to its page.

Bonsai uses the dtype `q1`, one bit for each weight. Transformers.js has it since 4.1.0; the one here is 4.4.0. It runs only with WebGPU here.
