Marcy uses the full precision **Kokoro 82M v1.0** ONNX model and the original voice pack, without pitch resampling.

- Model: [hexgrad/Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache-2.0.
- ONNX runtime: [thewh1teagle/kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx), MIT.
- Downloads: official `model-files-v1.1` release. File sizes and SHA-256 hashes are recorded by `setup_kokoro.py` in `Kokoro-assets.json`.
- Voice presets: Heart, Bella, Nicole and Sarah. Speech stays local; no audio is uploaded.

To restore models in a fresh workspace, install `requirements.txt` into the voice environment and run `setup_kokoro.py`. The previous Kitten worker remains available in Settings.
