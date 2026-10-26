import os
import sys
import torch
import soundfile as sf
from qwen_tts import Qwen3TTSModel

def main():
    out_dir = "marcy_hi_samples"
    os.makedirs(out_dir, exist_ok=True)

    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    dtype = torch.bfloat16 if device.startswith("cuda") and torch.cuda.is_bf16_supported() else (torch.float16 if device.startswith("cuda") else torch.float32)

    print(f"Loading Qwen3-TTS model on {device}...")
    model = Qwen3TTSModel.from_pretrained(
        "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign",
        device_map=device,
        dtype=dtype,
    )
    print("Model loaded successfully!")

    # 5 specialized cute styles saying ONLY 'Hi' without any bracket tags
    samples = [
        {
            "id": "01_energetic_anime_hi",
            "title": "Energetic Anime Girl",
            "text": "Hi!",
            "instruct": "A cute teenage anime girl voice, high-pitched, enthusiastic, cheerful and vibrant, saying hi with a big sunny smile and bubbly energy.",
            "temp": 0.85
        },
        {
            "id": "02_kawaii_idol_hiii",
            "title": "Ultra-Kawaii Anime Idol",
            "text": "Hiii~!",
            "instruct": "An extremely cute young anime idol girl, very high-pitched, ultra-sweet, playful, melodic and charming.",
            "temp": 0.8
        },
        {
            "id": "03_giggly_playful_hi",
            "title": "Playful & Giggly Marcy",
            "text": "Hi! hehe~",
            "instruct": "A cute, playful, slightly mischievous young anime girl with an adorable sweet voice, chuckling and giggling happily.",
            "temp": 0.85
        },
        {
            "id": "04_soft_sweetheart_hi",
            "title": "Soft & Gentle Sweetheart",
            "text": "Hi~",
            "instruct": "A soft, delicate, innocent and sweet young girl voice, gentle, melodic, warm, airy and adorable.",
            "temp": 0.75
        },
        {
            "id": "05_bouncy_streamer_hiii",
            "title": "Bouncy VTuber Streamer",
            "text": "Hiii!",
            "instruct": "A bright, lively, and bubbly young female VTuber streamer voice, youthful, sweet, natural, confident and cute.",
            "temp": 0.85
        }
    ]

    print("\n--- Generating 'Hi' Voice Samples ---")
    for s in samples:
        out_path = os.path.join(out_dir, f"{s['id']}.wav")
        print(f"\n--> Synthesizing [{s['title']}]...")
        print(f"    Text: \"{s['text']}\"")
        print(f"    Prompt: {s['instruct']}")

        wavs, sr = model.generate_voice_design(
            text=s["text"],
            language="English",
            instruct=s["instruct"],
            temperature=s["temp"],
            top_p=0.95,
        )

        sf.write(out_path, wavs[0], sr)
        print(f"    Saved: {out_path} ({sr}Hz)")

    print(f"\n[DONE] All samples saved to: {os.path.abspath(out_dir)}")

if __name__ == "__main__":
    main()
