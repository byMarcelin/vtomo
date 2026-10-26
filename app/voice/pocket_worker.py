"""Persistent Pocket TTS: local --voice conditioning, cancellable PCM streaming."""
import argparse, base64, contextlib, hashlib, io, json, os, queue, sys, threading, time, wave
from pathlib import Path

ROOT = Path(os.environ.get('VTOMO_DATA_DIR', Path(__file__).resolve().parents[2]))
OUTPUT = sys.stdout
LOCK = threading.Lock()

def send(message):
    with LOCK:
        OUTPUT.write(json.dumps(message) + '\n')
        OUTPUT.flush()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--voice', default='alba')
    parser.add_argument('--config')
    args = parser.parse_args()
    with contextlib.redirect_stdout(sys.stderr):
        import numpy as np
        import torch
        from pocket_tts import TTSModel, export_model_state
        from importlib.metadata import version
        torch.set_num_threads(2)
        model = TTSModel.load_model(**({'config': args.config} if args.config else {}))
        reference = Path(args.voice)
        preset = args.voice in ('alba', 'marius', 'cosette')
        if not preset and not reference.is_file():
            raise RuntimeError('The Pocket TTS reference WAV could not be found.')
        if not preset and not model.has_voice_cloning:
            raise RuntimeError('Pocket TTS needs access to kyutai/pocket-tts on Hugging Face to use your WAV. Accept model access and run hf auth login locally.')
        fingerprint = hashlib.sha256((reference.read_bytes() if not preset else args.voice.encode()) + (version('pocket-tts') + (args.config or 'english')).encode()).hexdigest()
        cache = ROOT / '.cache' / 'pocket-speech' / fingerprint
        cache.mkdir(parents=True, exist_ok=True)
        embedding = cache / 'voice.safetensors'
        state = model.get_state_for_audio_prompt(str(embedding) if embedding.exists() else args.voice)
        if not embedding.exists():
            export_model_state(state, embedding)
    send({'type': 'ready', 'device': 'CPU · Pocket TTS', 'sampleRate': model.sample_rate, 'reference': reference.name if not preset else args.voice, 'voiceFingerprint': fingerprint})
    jobs = queue.Queue()
    stops = {}
    def receive():
        for line in sys.stdin:
            try:
                item = json.loads(line)
                if item.get('command') == 'cancel':
                    event = stops.get(str(item.get('id')))
                    if event: event.set()
                else:
                    item['id'] = str(item['id'])
                    event = threading.Event()
                    stops[item['id']] = event
                    jobs.put((item, event))
            except Exception:
                continue
        for event in stops.values(): event.set()
        jobs.put(None)
    threading.Thread(target=receive, daemon=True).start()
    while True:
        job = jobs.get()
        if job is None: break
        item, stop = job
        tick = time.perf_counter()
        try:
            if stop.is_set(): continue
            text = str(item.get('text', '')).strip()
            if not text or len(text) > 4000: raise ValueError('Invalid speech text.')
            target = cache / (hashlib.sha256(text.encode()).hexdigest() + '.wav')
            streaming = item.get('command') == 'speak'
            if streaming:
                send({'type': 'audio-start', 'id': item['id'], 'sampleRate': model.sample_rate})
            pieces = []
            if target.exists():
                with wave.open(str(target), 'rb') as source:
                    cached = np.frombuffer(source.readframes(source.getnframes()), dtype='<i2').astype(np.float32) / 32768
                chunks = (cached[i:i + 2400] for i in range(0, len(cached), 2400))
            else:
                chunks = model.generate_audio_stream(state, text, stop=stop)
            first = None
            with contextlib.redirect_stdout(sys.stderr):
                for sequence, chunk in enumerate(chunks):
                    if stop.is_set(): break
                    samples = chunk.detach().cpu().numpy() if hasattr(chunk, 'detach') else chunk
                    samples = np.asarray(samples, dtype='<f4').reshape(-1)
                    if not len(samples): continue
                    if not np.isfinite(samples).all(): raise ValueError('Non-finite audio.')
                    first = first if first is not None else round((time.perf_counter() - tick) * 1000)
                    pieces.append(samples.copy())
                    if streaming:
                        send({'type': 'audio-chunk', 'id': item['id'], 'sequence': sequence, 'data': base64.b64encode(samples.tobytes()).decode(), 'samples': len(samples), 'sampleRate': model.sample_rate, 'firstAudioMs': first})
            if stop.is_set():
                send({'type': 'audio-done', 'id': item['id'], 'cancelled': True})
                continue
            if not pieces: raise RuntimeError('Pocket TTS produced no audio.')
            if not target.exists():
                with wave.open(str(target), 'wb') as out:
                    out.setnchannels(1); out.setsampwidth(2); out.setframerate(model.sample_rate)
                    out.writeframes((np.clip(np.concatenate(pieces), -1, 1) * 32767).astype('<i2').tobytes())
            elapsed = round((time.perf_counter() - tick) * 1000)
            if streaming:
                send({'type': 'audio-done', 'id': item['id'], 'elapsedMs': elapsed, 'firstAudioMs': first, 'chunks': len(pieces)})
            else:
                send({'type': 'audio', 'id': item['id'], 'data': base64.b64encode(target.read_bytes()).decode(), 'elapsedMs': elapsed})
        except Exception as error:
            print(repr(error), file=sys.stderr, flush=True)
            send({'type': 'error', 'id': item['id'], 'message': str(error)})
        finally:
            stops.pop(item['id'], None)

if __name__ == '__main__':
    try: main()
    except Exception as error:
        print(repr(error), file=sys.stderr, flush=True)
        send({'type': 'fatal', 'message': str(error)})
