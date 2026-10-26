"""Small persistent CPU TTS worker using Kitten Nano ONNX and bundled eSpeak.
Model input/tokenization follows KittenML/KittenTTS 0.8.1 (Apache-2.0).
https://github.com/KittenML/KittenTTS
"""
import base64, hashlib, io, json, os, re, sys, time, wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODEL = ROOT / '.local' / 'voice-runtime' / 'models' / 'kitten-nano-int8'
CACHE = ROOT / '.cache' / 'kitten-speech'

def send(msg):
    print(json.dumps(msg), flush=True)

def main():
    import numpy as np
    import onnxruntime as ort
    import espeakng_loader
    from phonemizer.backend.espeak.wrapper import EspeakWrapper
    from phonemizer.backend import EspeakBackend
    EspeakWrapper.set_library(espeakng_loader.get_library_path())
    os.environ['ESPEAK_DATA_PATH'] = espeakng_loader.get_data_path()
    phonemizer = EspeakBackend('en-us', preserve_punctuation=True, with_stress=True)
    config = json.loads((MODEL / 'config.json').read_text(encoding='utf-8'))
    options = ort.SessionOptions()
    options.intra_op_num_threads = min(4, os.cpu_count() or 2)
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(MODEL / config['model_file']), sess_options=options, providers=['CPUExecutionProvider'])
    voices = np.load(MODEL / config['voices'])
    symbols = ['$'] + list(';:,.!?¡¿—…"«»"" ') + list('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz') + list("ɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞↓↑→↗↘'̩'ᵻ")
    tokens = {char: i for i, char in enumerate(symbols)}
    CACHE.mkdir(parents=True, exist_ok=True)
    styles = {'bubbly': ('Kiki', 1.04, 1.06), 'charming': ('Bella', 1.0, 1.04), 'soft': ('Luna', .94, 1.02), 'sassy': ('Rosie', 1.06, 1.04)}
    send({'type': 'ready', 'device': 'CPU · Kitten Nano'})
    for line in sys.stdin:
        req = {}
        try:
            req = json.loads(line)
            text = str(req.get('text', '')).strip()
            if not text:
                raise ValueError('No text to speak')
            voice, speed, pitch = styles.get(req.get('style'), styles['bubbly'])
            voice = config['voice_aliases'][voice]
            speed *= config.get('speed_priors', {}).get(voice, 1)
            started = time.monotonic()
            digest = hashlib.sha256((text + voice + str(speed) + str(pitch) + 'v1').encode()).hexdigest()
            target = CACHE / (digest + '.wav')
            if not target.exists():
                parts = []
                # Preserve sentence punctuation and every word while limiting model input length.
                chunks = re.findall(r'.{1,220}(?:\s+|$)|\S{1,220}', text)
                for chunk in chunks:
                    phonemes = phonemizer.phonemize([chunk.strip()])[0]
                    phonemes = ' '.join(re.findall(r'\w+|[^\w\s]', phonemes))
                    ids = [0] + [tokens[c] for c in phonemes if c in tokens] + [10, 0]
                    ref = min(len(chunk), voices[voice].shape[0] - 1)
                    inputs = {'input_ids': np.array([ids], dtype=np.int64), 'style': voices[voice][ref:ref+1], 'speed': np.array([speed], dtype=np.float32)}
                    samples = session.run(None, inputs)[0].reshape(-1)
                    if len(samples) > 5000:
                        samples = samples[:-5000]
                    parts.append(samples)
                samples = np.concatenate(parts)
                samples = np.interp(np.arange(0, len(samples), pitch), np.arange(len(samples)), samples)
                pcm = (np.clip(samples, -1, 1) * 32767).astype('<i2').tobytes()
                with wave.open(str(target), 'wb') as wav:
                    wav.setnchannels(1); wav.setsampwidth(2); wav.setframerate(24000); wav.writeframes(pcm)
            send({'type': 'audio', 'id': req['id'], 'data': base64.b64encode(target.read_bytes()).decode(), 'elapsedMs': round((time.monotonic()-started)*1000)})
        except Exception as error:
            print(repr(error), file=sys.stderr, flush=True)
            send({'type': 'error', 'id': req.get('id'), 'message': 'Voice could not read this line. See .local/voice.log.'})

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(repr(error), file=sys.stderr, flush=True)
        send({'type': 'fatal', 'message': 'Kitten voice could not start. Run app/voice/setup_voice.py after installing app/voice/requirements.txt.'})
