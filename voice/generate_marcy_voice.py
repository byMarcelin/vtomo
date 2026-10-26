import os
import sys
import argparse
import torch
import soundfile as sf

def get_model(device_choice="auto"):
    if device_choice == "auto":
        target_device = "cuda:0" if torch.cuda.is_available() else "cpu"
    else:
        target_device = device_choice

    if target_device.startswith("cuda"):
        dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    else:
        dtype = torch.float32

    print(f"Loading Qwen3-TTS-12Hz-1.7B-VoiceDesign model on {target_device} (dtype={dtype})...")
    from qwen_tts import Qwen3TTSModel
    
    try:
        model = Qwen3TTSModel.from_pretrained(
            "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign",
            device_map=target_device,
            dtype=dtype,
        )
        return model, target_device
    except Exception as e:
        if target_device.startswith("cuda"):
            print(f"Failed to load on CUDA ({e}). Falling back to CPU...")
            model = Qwen3TTSModel.from_pretrained(
                "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign",
                device_map="cpu",
                dtype=torch.float32,
            )
            return model, "cpu"
        raise e

def main():
    parser = argparse.ArgumentParser(description="Generate Marcy VTuber Voice using Qwen3-TTS VoiceDesign")
    parser.add_argument("--device", type=str, default="auto", choices=["auto", "cuda", "cpu"], help="Device to use")
    parser.add_argument("--output_dir", type=str, default="marcy_voice_samples", help="Output directory")
    args = parser.parse_args()

    os.makedirs(args.output_dir, exist_ok=True)
    
    model, device = get_model(args.device)
    print(f"Model successfully loaded on {device}!")

    # Variations to find the absolute cutest, most viral VTuber persona for Marcy
    variations = [
        {
            "id": "marcy_v1_bubbly_anime",
            "name": "Bubbly & Cheerful Anime Girl",
            "text": "HIII my name is marceline u can call me marcy [laughing]",
            "language": "English",
            "instruct": "A cute, energetic young anime girl voice, high-pitched, bubbly, cheerful and playful with a sweet tone and a cute charming laugh."
        },
        {
            "id": "marcy_v2_sweet_tsundere",
            "name": "Playful & Sassy Cute Marcy",
            "text": "HIII! My name is Marceline, but you can call me Marcy! [laughing]",
            "language": "English",
            "instruct": "A youthful, adorable girl voice with a slightly mischievous and confident personality, bright and expressive, laughing happily."
        },
        {
            "id": "marcy_v3_soft_kawaii",
            "name": "Soft & Wholesome Kawaii Marcy",
            "text": "HIII, my name is Marceline. You can call me Marcy! [laughing]",
            "language": "English",
            "instruct": "A very soft, sweet, and adorable young girl voice, gentle, melodic, innocent and cheerful with a cute giggle."
        }
    ]

    print("\nStarting generation of Marcy voice lines...")
    for var in variations:
        out_file = os.path.join(args.output_dir, f"{var['id']}.wav")
        print(f"\n--> Generating [{var['name']}]...")
        print(f"    Instruction: {var['instruct']}")
        print(f"    Text: {var['text']}")

        wavs, sr = model.generate_voice_design(
            text=var["text"],
            language=var["language"],
            instruct=var["instruct"],
        )

        sf.write(out_file, wavs[0], sr)
        print(f"    Saved: {out_file} ({sr}Hz)")

    print("\nAll voice lines generated successfully in:", os.path.abspath(args.output_dir))

if __name__ == "__main__":
    main()
