const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { existsSync } = require('node:fs');
const { createServer } = require('node:net');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const sampleRate = 16000;

function availablePort() {
  return new Promise((resolve, reject) => {
    const socket = createServer();
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const { port } = socket.address();
      socket.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function asWav(pcm) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.byteLength, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.byteLength, 40);
  return new Blob([header, pcm], { type: 'audio/wav' });
}

class Whisper {
  constructor(directory) {
    this.directory = directory;
    this.session = null;
  }

  start() {
    if (this.session) return this.session.ready;
    const session = { controller: new AbortController() };
    this.session = session;
    session.ready = this.launch(session).catch(error => {
      if (this.session === session) this.stop();
      throw error;
    });
    return session.ready;
  }

  async launch(session) {
    const executable = path.join(this.directory, 'whisper-server.exe');
    const model = path.join(this.directory, 'ggml-tiny.en.bin');
    if (!existsSync(executable) || !existsSync(model)) {
      throw new Error('Local Whisper needs setup. See “Talk to your companion” in the README.');
    }
    const port = await availablePort();
    session.controller.signal.throwIfAborted();
    const route = '/' + randomUUID();
    const address = 'http://127.0.0.1:' + port + route;
    const child = spawn(executable, [
      '-m', model, '-l', 'en', '-ng', '-nt', '-sns', '-bo', '1', '-nf',
      '--host', '127.0.0.1', '--port', String(port), '--request-path', route
    ], { cwd: this.directory, windowsHide: true, stdio: 'ignore' });
    session.child = child;
    child.once('error', () => { session.failed = true; });
    child.once('exit', () => {
      session.failed = true;
      if (session.up && this.session === session) this.stop();
    });

    const deadline = Date.now() + 10000;
    while (!session.failed && Date.now() < deadline) {
      session.controller.signal.throwIfAborted();
      const response = await fetch(address + '/health', {
        redirect: 'error', signal: AbortSignal.any([session.controller.signal, AbortSignal.timeout(350)])
      }).catch(() => null);
      await response?.body?.cancel();
      if (response?.ok) {
        session.up = true;
        return address;
      }
      await delay(100, undefined, { signal: session.controller.signal });
    }
    throw new Error('Whisper could not start. Turn the microphone off and try again.');
  }

  stop() {
    const session = this.session;
    this.session = null;
    session?.controller.abort();
    session?.child?.kill();
  }

  async transcribe(pcm) {
    if (!(pcm instanceof ArrayBuffer) || pcm.byteLength % 2 ||
        pcm.byteLength < sampleRate / 2 || pcm.byteLength > sampleRate * 2 * 30) {
      throw new Error('Whisper received an invalid recording.');
    }
    const session = this.session;
    if (!session || session.busy) throw new Error('Whisper is unavailable or already transcribing.');
    session.busy = true;
    try {
      const address = await session.ready;
      const form = new FormData();
      form.append('file', asWav(pcm), 'speech.wav');
      form.append('audio_ctx', String(Math.min(1500, Math.max(400, Math.ceil(pcm.byteLength / 640) + 150))));
      const response = await fetch(address + '/inference', {
        method: 'POST', body: form, redirect: 'error',
        signal: AbortSignal.any([session.controller.signal, AbortSignal.timeout(30000)])
      });
      const result = await response.json();
      if (!response.ok || typeof result.text !== 'string') throw new Error('Invalid Whisper response');
      return result.text.split(/\r?\n/).map(line => line.trim())
        .filter(line => line && !/^(?:\[[^\]]+\]|\([^()]+\)|[♪♫\s]+)$/.test(line))
        .join(' ').slice(0, 4000);
    } catch {
      throw new Error('Whisper could not transcribe this recording.');
    } finally {
      session.busy = false;
    }
  }
}

module.exports = { Whisper };

