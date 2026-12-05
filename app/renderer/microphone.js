const prerollFrames = 6;
const silenceFrames = 13;
const trailingFrames = 3;
const maxFrames = 600;

export class SpeechDetector {
  constructor() {
    this.noiseFloor = 0.001;
    this.reset();
  }

  reset() {
    this.frames = [];
    this.speechFrames = 0;
    this.quietFrames = 0;
    this.recording = false;
  }

  push(frame) {
    let power = 0;
    for (const sample of frame) power += sample * sample;
    const rms = Math.sqrt(power / frame.length) / 32768;
    const threshold = Math.max(this.recording ? 0.004 : 0.007, this.noiseFloor * 3);
    const voiced = rms >= threshold;
    this.frames.push(frame);

    if (!this.recording) {
      if (!voiced) this.noiseFloor += (rms - this.noiseFloor) * 0.05;
      this.speechFrames = voiced ? this.speechFrames + 1 : 0;
      if (this.frames.length > prerollFrames) this.frames.shift();
      this.recording = this.speechFrames >= 2;
      return null;
    }

    this.quietFrames = voiced ? 0 : this.quietFrames + 1;
    if (this.quietFrames < silenceFrames && this.frames.length < maxFrames) return null;

    const trim = Math.max(0, this.quietFrames - trailingFrames);
    const count = this.frames.length - trim;
    const pcm = new Int16Array(count * frame.length);
    for (let i = 0; i < count; i++) pcm.set(this.frames[i], i * frame.length);
    this.reset();
    return pcm.buffer;
  }
}

export async function listenToMicrophone(onFrame, onEnded) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  });
  let context;
  const close = () => {
    stream.getTracks().forEach(track => track.stop());
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  };
  try {
    context = new AudioContext({ sampleRate: 16000 });
    await context.audioWorklet.addModule('/mic-worklet.js');
    const capture = new AudioWorkletNode(context, 'microphone-capture');
    capture.port.onmessage = event => onFrame(event.data);
    context.createMediaStreamSource(stream).connect(capture);
    // The processor sends PCM over its port and leaves audio output silent.
    capture.connect(context.destination);
    for (const track of stream.getTracks()) track.addEventListener('ended', onEnded, { once: true });
    await context.resume();
    return () => {
      capture.port.close();
      capture.disconnect();
      close();
    };
  } catch (error) {
    close();
    throw error;
  }
}
