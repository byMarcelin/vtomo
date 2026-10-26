import os
import sys
import argparse
import torch
import soundfile as sf
from qwen_tts import Qwen3TTSModel

STYLES = {
    "bubbly": "A cute, energetic young anime girl voice, high-pitched, bubbly, cheerful and playful with a sweet tone and a cute charming laugh.",
    "sassy": "A youthful, adorable girl voice with a slightly mischievous and confident personality, bright and expressive, laughing happily.",
    "soft": "A very soft, sweet, and adorable young girl voice, gentle, melodic, innocent and cheerful with a cute giggle.",
}

def main():
    parser = argparse.ArgumentParser(description="Generate Marcy voice lines with Qwen3-TTS VoiceDesign")
    parser.add_argument("text", type=str, help="Text for Marcy to speak (can include [laughing], [giggles], etc.)")
    parser.add_argument("--style", type=str, default="bubbly", choices=list(STYLES.keys()), help="Voice style personality")
    parser.add_argument("--custom_instruct", type=str, default=None, help="Custom voice description instructions")
    parser.add_argument("--out", type=str, default="marcy_output.wav", help="Output WAV file path")
    args = parser.parse_args()

    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    dtype = torch.bfloat16 if device.startswith("cuda") and torch.cuda.is_bf16_supported() else (torch.float16 if device.startswith("cuda") else torch.float32)

    instruction = args.custom_instruct if args.custom_instruct else STYLES[args.style]

    print(f"Loading Qwen3-TTS-12Hz-1.7B-VoiceDesign on {device}...")
    model = Qwen3TTSModel.from_pretrained(
        "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign",
        device_map=device,
        dtype=dtype,
    )

    print(f"\nSynthesizing: \"{args.text}\"")
    print(f"Personality Style: {args.style}")
    print(f"Instruction: {instruction}")

    wavs, sr = model.generate_voice_design(
        text=args.text,
        language="English",
        instruct=instruction,
    )

    sf.write(args.out, wavs[0], sr)
    print(f"\n[DONE] Saved to: {os.path.abspath(args.out)} ({sr}Hz)")

if __name__ == "__main__":
    main()
