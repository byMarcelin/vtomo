const assert = require('node:assert/strict');
const test = require('node:test');

const detectorModule = import('../../app/renderer/microphone.js');
const frame = amplitude => new Int16Array(800).fill(amplitude);

test('a short utterance retains its onset and sends once after silence', async () => {
  const { SpeechDetector } = await detectorModule;
  const detector = new SpeechDetector();
  const quiet = frame(0);
  const onset = frame(160);
  const voiced = frame(800);
  for (let i = 0; i < 10; i++) assert.equal(detector.push(quiet), null);

  for (const input of [onset, voiced, voiced]) assert.equal(detector.push(input), null);
  assert.equal(detector.recording, true);
  for (let i = 0; i < 12; i++) assert.equal(detector.push(quiet), null);

  const audio = new Int16Array(detector.push(quiet));
  assert.equal(audio[3 * 800], 160);
  assert.equal(audio[4 * 800], 800);
  assert.equal(audio.length, 9 * 800);
  assert.equal(detector.recording, false);
  assert.equal(detector.push(quiet), null);
});

test('isolated noise does not trigger a message and reset discards partial speech', async () => {
  const { SpeechDetector } = await detectorModule;
  const detector = new SpeechDetector();
  const noise = frame(1500);
  const quiet = frame(0);
  for (let i = 0; i < 30; i++) {
    assert.equal(detector.push(noise), null);
    assert.equal(detector.push(quiet), null);
  }
  assert.equal(detector.recording, false);

  detector.push(noise);
  detector.push(noise);
  assert.equal(detector.recording, true);
  detector.reset();
  for (let i = 0; i < 30; i++) assert.equal(detector.push(quiet), null);
});
