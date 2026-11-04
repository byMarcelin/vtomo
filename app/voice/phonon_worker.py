"""Persistent Phonon TTS worker: Rust-accelerated CPU, calm prosody & studio warmth."""
import argparse
import base64
import contextlib
import hashlib
import io
import json
import os
import queue
import sys
import threading
import time
import wave
from pathlib import Path

# Force UTF-8 encoding for console on Windows
if sys.stdout.encoding != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass

OUTPUT = sys.stdout
LOCK = threading.Lock()

def send(message):
    with LOCK:
        OUTPUT.write(json.dumps(message) + '\n')
        OUTPUT.flush()

def apply_studio_warmth(audio_data, sample_rate=24000):
    """
    Applies gentle studio vocal mastering to eliminate digital harshness:
    1. Low-mid warmth bump (250Hz proximity effect for intimate mic feel)
    2. Gentle high-end softening above 9kHz (removes harsh digital sizzle)
    3. Low-cut below 70Hz to remove inaudible sub-rumble
    4. Soft peak normalization
    """
    import numpy as np
    from scipy.signal import butter, lfilter

    nyquist = sample_rate / 2.0
    cutoff = min(9200.0, nyquist - 200.0)
    b_soft, a_soft = butter(2, cutoff / nyquist, btype='low')
    softened = lfilter(b_soft, a_soft, audio_data)

    b_hp, a_hp = butter(2, 70.0 / nyquist, btype='high')
    cleaned = lfilter(b_hp, a_hp, softened)

    low_b, high_b = 200.0 / nyquist, 450.0 / nyquist
    b_mid, a_mid = butter(2, [low_b, high_b], btype='band')
    warm_band = lfilter(b_mid, a_mid, cleaned)

    mastered = cleaned + (0.25 * warm_band)

    max_val = np.max(np.abs(mastered))
    if max_val > 0:
        mastered = mastered / max_val * 0.92

    return mastered.astype(np.float32)

class StreamingWarmer:
    def __init__(self, sample_rate=24000):
        import numpy as np
        from scipy.signal import butter, lfilter_zi
        self.sample_rate = sample_rate
        nyquist = sample_rate / 2.0
        cutoff = min(9200.0, nyquist - 200.0)
        self.b_soft, self.a_soft = butter(2, cutoff / nyquist, btype='low')
        self.zi_soft = lfilter_zi(self.b_soft, self.a_soft)

        self.b_hp, self.a_hp = butter(2, 70.0 / nyquist, btype='high')
        self.zi_hp = lfilter_zi(self.b_hp, self.a_hp)

        low_b, high_b = 200.0 / nyquist, 450.0 / nyquist
        self.b_mid, self.a_mid = butter(2, [low_b, high_b], btype='band')
        self.zi_mid = lfilter_zi(self.b_mid, self.a_mid)

    def process(self, chunk):
        import numpy as np
        from scipy.signal import lfilter
        softened, self.zi_soft = lfilter(self.b_soft, self.a_soft, chunk, zi=self.zi_soft)
        cleaned, self.zi_hp = lfilter(self.b_hp, self.a_hp, softened, zi=self.zi_hp)
        warm_band, self.zi_mid = lfilter(self.b_mid, self.a_mid, cleaned, zi=self.zi_mid)
        mastered = cleaned + (0.25 * warm_band)
        return np.clip(mastered * 0.92, -1.0, 1.0).astype(np.float32)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--voice', default='Zoey')
    parser.add_argument('--temperature', '--temp', type=float, default=0.35)
    parser.add_argument('--master', '--warmth', action='store_true', default=True)
    parser.add_argument('--no-master', dest='master', action='store_false')
    parser.add_argument('--data', default=None)
    args = parser.parse_args()

    data_dir = Path(args.data or os.environ.get('VTOMO_DATA_DIR', Path(__file__).resolve().parents[2]))
    cache_root = data_dir / '.cache' / 'phonon-speech'
    cache_root.mkdir(parents=True, exist_ok=True)

    with contextlib.redirect_stdout(sys.stderr):
        import numpy as np
        import ptts

        tts = ptts.TTS(lang="en")
        active_voice = args.voice or "Zoey"

        # Check if the requested voice is in voices or if we should register/map it
        # If voice is a file path (.wav or embedding)
        voice_path = Path(active_voice)
        if voice_path.is_file():
            if voice_path.suffix.lower() in ('.safetensors', '.bin'):
                try:
                    tts.add_voice(voice_path.stem, str(voice_path))
                    active_voice = voice_path.stem
                except Exception as e:
                    print(f"Warning: could not add voice from {voice_path}: {e}", file=sys.stderr)
                    active_voice = "Zoey"
            else:
                # WAV reference
                active_voice = "Zoey"

    send({
        'type': 'ready',
        'device': f'CPU · Phonon 31M ({active_voice})',
        'sampleRate': tts.sample_rate,
        'voice': active_voice
    })

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        tick = time.perf_counter()
        req_id = None
        try:
            item = json.loads(line)
            req_id = str(item.get('id', ''))
            if item.get('command') == 'cancel':
                continue

            text = str(item.get('text', '')).strip()
            if not text or len(text) > 4000:
                raise ValueError('Invalid speech text.')

            req_voice = item.get('voice') or active_voice
            req_temp = float(item.get('temperature', args.temperature))
            req_master = bool(item.get('master', args.master))

            voice_cache = cache_root / hashlib.sha256(req_voice.encode()).hexdigest()[:12]
            voice_cache.mkdir(parents=True, exist_ok=True)

            text_hash = hashlib.sha256(f"{text}:{req_temp}:{req_master}".encode()).hexdigest()
            cached_wav = voice_cache / f"{text_hash}.wav"

            streaming = item.get('command') == 'speak'
            if streaming:
                send({'type': 'audio-start', 'id': req_id, 'sampleRate': tts.sample_rate})

            if cached_wav.exists():
                with wave.open(str(cached_wav), 'rb') as source:
                    pcm_bytes = source.readframes(source.getnframes())
                    samples = np.frombuffer(pcm_bytes, dtype='<i2').astype(np.float32) / 32768.0

                if streaming:
                    chunk_size = 2400
                    for seq, i in enumerate(range(0, len(samples), chunk_size)):
                        chunk = samples[i:i + chunk_size]
                        send({
                            'type': 'audio-chunk',
                            'id': req_id,
                            'sequence': seq,
                            'data': base64.b64encode(chunk.tobytes()).decode(),
                            'samples': len(chunk),
                            'sampleRate': tts.sample_rate,
                            'firstAudioMs': 0
                        })
                    send({'type': 'audio-done', 'id': req_id, 'cancelled': False})
                else:
                    send({
                        'type': 'audio',
                        'id': req_id,
                        'data': base64.b64encode(cached_wav.read_bytes()).decode(),
                        'elapsedMs': round((time.perf_counter() - tick) * 1000)
                    })
                continue

            # Not cached: generate via Phonon
            if streaming:
                warmer = StreamingWarmer(tts.sample_rate) if req_master else None
                first = None
                pieces = []

                stream_iter = tts.stream(text, voice=req_voice, temperature=req_temp)
                for seq, chunk in enumerate(stream_iter):
                    samples = np.asarray(chunk, dtype='<f4').reshape(-1)
                    if not len(samples):
                        continue
                    if not np.isfinite(samples).all():
                        raise ValueError('Non-finite audio generated.')

                    if warmer:
                        samples = warmer.process(samples)

                    pieces.append(samples.copy())
                    if first is None:
                        first = round((time.perf_counter() - tick) * 1000)

                    send({
                        'type': 'audio-chunk',
                        'id': req_id,
                        'sequence': seq,
                        'data': base64.b64encode(samples.tobytes()).decode(),
                        'samples': len(samples),
                        'sampleRate': tts.sample_rate,
                        'firstAudioMs': first
                    })

                if not pieces:
                    raise RuntimeError('Phonon TTS produced no audio.')

                # Cache complete wav for future reuse
                full_audio = np.concatenate(pieces)
                with wave.open(str(cached_wav), 'wb') as out:
                    out.setnchannels(1)
                    out.setsampwidth(2)
                    out.setframerate(tts.sample_rate)
                    out.writeframes((np.clip(full_audio, -1, 1) * 32767).astype('<i2').tobytes())

                send({'type': 'audio-done', 'id': req_id, 'cancelled': False})

            else:
                # Synth command: produce full mastered audio
                raw_audio = tts.synth(text, voice=req_voice, temperature=req_temp)
                if req_master:
                    final_audio = apply_studio_warmth(raw_audio, tts.sample_rate)
                else:
                    final_audio = raw_audio

                wav_buf = io.BytesIO()
                with wave.open(wav_buf, 'wb') as out:
                    out.setnchannels(1)
                    out.setsampwidth(2)
                    out.setframerate(tts.sample_rate)
                    out.writeframes((np.clip(final_audio, -1, 1) * 32767).astype('<i2').tobytes())
                wav_bytes = wav_buf.getvalue()

                cached_wav.write_bytes(wav_bytes)
                send({
                    'type': 'audio',
                    'id': req_id,
                    'data': base64.b64encode(wav_bytes).decode(),
                    'elapsedMs': round((time.perf_counter() - tick) * 1000)
                })

        except Exception as error:
            print(f"Phonon synthesis error: {error}", file=sys.stderr, flush=True)
            send({'type': 'error', 'id': req_id, 'message': str(error)})

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(f"Phonon fatal error: {error}", file=sys.stderr, flush=True)
        send({'type': 'fatal', 'message': f'Phonon TTS could not start: {error}'})
