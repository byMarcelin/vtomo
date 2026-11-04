const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Settings } = require('../../app/main/settings.cjs');
const { Voice } = require('../../app/main/voice.cjs');
const { CustomVoiceManager, FEMALE_PHONON_VOICES, FEMALE_POCKET_VOICES } = require('../../app/main/custom-voices.cjs');
const { syncDevData } = require('../../app/main/runtime-paths.cjs');

const mockStorage = {
  isEncryptionAvailable: () => true,
  encryptString: s => Buffer.from(s),
  decryptString: b => b.toString()
};

test('Settings defaults to Phonon TTS with Zoey voice and studio warmth enabled', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-test-'));
  try {
    const s = new Settings(dir, mockStorage);
    assert.equal(s.data.voiceEngine, 'phonon');
    assert.equal(s.data.voiceReference, 'Zoey');
    assert.equal(s.data.studioWarmth, true);

    s.save({ voiceReference: 'Juniper', studioWarmth: false });
    assert.equal(s.data.voiceReference, 'Juniper');
    assert.equal(s.data.studioWarmth, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CustomVoiceManager lists only female voices and saves custom cloned audio and transcripts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'custom-voice-test-'));
  try {
    const manager = new CustomVoiceManager(dir);
    const phononVoices = manager.listVoices('phonon');
    assert.ok(phononVoices.some(v => v.id === 'Zoey'));
    assert.ok(phononVoices.some(v => v.id === 'Juniper'));
    // Ensure no scary male voices in the default catalog
    assert.ok(!phononVoices.some(v => /marius|trevor|russell|preston|miles|alfie|hugh|edwin|spencer|toby|teddy|azgorath|mortlake/i.test(v.id)));

    // Save a custom cloned voice with transcript
    const audioBuf = Buffer.from('RIFF....WAVEfmt ');
    const saved = manager.saveCustomVoice({
      name: 'Zoey Whisper',
      buffer: audioBuf,
      transcript: 'Hey... thanks for staying with me tonight.'
    });

    assert.equal(saved.name, 'Zoey Whisper');
    assert.ok(fs.existsSync(saved.audioPath));
    assert.equal(saved.transcript, 'Hey... thanks for staying with me tonight.');

    const updated = manager.listVoices('phonon');
    assert.ok(updated.some(v => v.isCustom && v.name.includes('Zoey Whisper')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Voice helper correctly selects Zoey as reference for Phonon', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-test-'));
  try {
    const s = new Settings(dir, mockStorage);
    const v = new Voice(dir, s, () => {});
    assert.equal(v.reference(), 'Zoey');

    s.save({ voiceReference: 'Everly' });
    assert.equal(v.reference(), 'Everly');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('syncDevData safely copies companion memories, chat history, and models without data loss', () => {
  const source = fs.mkdtempSync(path.join(os.tmpdir(), 'vtomo-source-'));
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'vtomo-target-'));
  try {
    const sourceLocal = path.join(source, '.local');
    const sourceModels = path.join(source, 'models');
    fs.mkdirSync(sourceLocal, { recursive: true });
    fs.mkdirSync(sourceModels, { recursive: true });

    fs.writeFileSync(path.join(sourceLocal, 'memories.json'), JSON.stringify([{ text: 'Marcelin and I are engaged' }]));
    fs.writeFileSync(path.join(sourceLocal, 'chat-history.json'), JSON.stringify([{ role: 'assistant', content: 'Hi Marcelin!' }]));
    fs.writeFileSync(path.join(sourceModels, 'Marcy.vrm'), 'VRM_DATA');

    syncDevData(source, target);

    assert.ok(fs.existsSync(path.join(target, '.local', 'memories.json')));
    assert.ok(fs.existsSync(path.join(target, '.local', 'chat-history.json')));
    assert.ok(fs.existsSync(path.join(target, 'models', 'Marcy.vrm')));

    const memories = JSON.parse(fs.readFileSync(path.join(target, '.local', 'memories.json'), 'utf8'));
    assert.equal(memories[0].text, 'Marcelin and I are engaged');
  } finally {
    fs.rmSync(source, { recursive: true, force: true });
    fs.rmSync(target, { recursive: true, force: true });
  }
});

