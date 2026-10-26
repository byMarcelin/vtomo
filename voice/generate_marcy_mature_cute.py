import os
import sys
import torch
import soundfile as sf
from qwen_tts import Qwen3TTSModel

def main():
    out_dir = "marcy_voice_samples_v2"
    os.makedirs(out_dir, exist_ok=True)

    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    dtype = torch.bfloat16 if device.startswith("cuda") and torch.cuda.is_bf16_supported() else (torch.float16 if device.startswith("cuda") else torch.float32)

    print(f"Loading Qwen3-TTS VoiceDesign on {device}...")
    model = Qwen3TTSModel.from_pretrained(
        "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign",
        device_map=device,
        dtype=dtype,
    )
    print("Model loaded successfully!")

    # Crafted specifically to be CUTE & CHARMING young adult / late teen (NOT a toddler/baby)
    # Full script with 'Hi' and 'hehe' instead of [laughing]
    variations = [
        {
            "id": "marcy_01_charming_streamer",
            "title": "Charming & Natural VTuber (Early 20s)",
            "text": "Hi! My name is Marceline, you can call me Marcy! hehe",
            "instruct": "A charming young woman in her early twenties with an attractive, cute, and clear speaking voice. Natural conversational pace, smooth and bright tone, articulate and engaging, with a cute soft chuckle on hehe.",
            "temp": 0.8
        },
        {
            "id": "marcy_02_playful_anime",
            "title": "Playful & Vibrant Anime Girl (Late Teen)",
            "text": "Hi! My name is Marceline, but you can call me Marcy! hehe~",
            "instruct": "A lively late-teenage anime girl with a bright, expressive, and cheerful voice. Clear, confident, and sweet without being childish, speaking like a popular VTuber with a playful chuckle at the end.",
            "temp": 0.85
        },
        {
            "id": "marcy_03_sweet_approachable",
            "title": "Sweet & Warm Sweetheart (Young Adult)",
            "text": "Hi, my name is Marceline. You can call me Marcy! hehe",
            "instruct": "A sweet, youthful female voice around 20 years old. Smooth, warm, approachable and friendly, speaking articulately with a cute little laugh at the end.",
            "temp": 0.75
        },
        {
            "id": "marcy_04_confident_gamer",
            "title": "Confident & Sassy Gamer Girl",
            "text": "Hi! My name is Marceline, you can call me Marcy! hehe!",
            "instruct": "An attractive young female streamer voice with a confident, cute, and slightly sassy personality. Crisp articulation, energetic, warm and pleasant tone, chuckling naturally on hehe.",
            "temp": 0.8
        }
    ]

    print("\n--- Generating Marcy Full Script Variations ---")
    for v in variations:
        out_file = os.path.join(out_dir, f"{v['id']}.wav")
        print(f"\n--> Synthesizing [{v['title']}]...")
        print(f"    Text: \"{v['text']}\"")
        print(f"    Prompt: {v['instruct']}")

        wavs, sr = model.generate_voice_design(
            text=v["text"],
            language="English",
            instruct=v["instruct"],
            temperature=v["temp"],
            top_p=0.9,
        )

        sf.write(out_file, wavs[0], sr)
        print(f"    Saved: {out_file} ({sr}Hz)")

    print(f"\n[DONE] All samples saved to: {os.path.abspath(out_dir)}")

if __name__ == "__main__":
    main()
