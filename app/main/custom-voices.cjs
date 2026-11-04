const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const FEMALE_PHONON_VOICES = [
  { id: 'Zoey', name: 'Zoey', description: 'Playful, upbeat & calm Gen Z energy (Default Recommended)', language: 'en', accent: 'American' },
  { id: 'Juniper', name: 'Juniper', description: 'Cheerful presence with resonance, personable & intimate', language: 'en', accent: 'American' },
  { id: 'Everly', name: 'Everly', description: 'Rounded, soft-edged tone with gentle lift & relaxed delivery', language: 'en', accent: 'American' },
  { id: 'Harper', name: 'Harper', description: 'Modern, confident and friendly voice', language: 'en', accent: 'American' },
  { id: 'Hadley', name: 'Hadley', description: 'Settled, even-toned and genuinely kind', language: 'en', accent: 'American' },
  { id: 'Delia', name: 'Delia', description: 'Low, grounded and quick to the point, sincere', language: 'en', accent: 'American' },
  { id: 'Maeve', name: 'Maeve', description: 'Sparky, attentive British voice that gets to the point with a smile', language: 'en', accent: 'British' },
  { id: 'Freya', name: 'Freya', description: 'Young British voice, glossy and confident with bubbly sparkle', language: 'en', accent: 'British' },
  { id: 'Pippa', name: 'Pippa', description: 'Confident, upbeat British voice with infectious energy', language: 'en', accent: 'British' },
  { id: 'Elodie-Rose', name: 'Elodie-Rose', description: 'Young British voice with sharp, enthusiastic energy', language: 'en', accent: 'British' },
  { id: 'Imogen', name: 'Imogen', description: 'Bubbly, friendly British voice that puts you right at ease', language: 'en', accent: 'British' },
  { id: 'Lottie', name: 'Lottie', description: 'Sparky and to the point, high forward energy', language: 'en', accent: 'British' },
  { id: 'Morwenna of the Deep', name: 'Morwenna', description: 'Sultry, low, husky alto, close-mic & purring', language: 'en', accent: 'British' },
  { id: 'The Snow Queen', name: 'The Snow Queen', description: 'Regal, crystalline mezzo voice, poised and elegant', language: 'en', accent: 'British' },
  { id: 'Fairy Godmother', name: 'Fairy Godmother', description: 'Velvety alto, cosy, grandmotherly and soothing', language: 'en', accent: 'British' }
];

const FEMALE_POCKET_VOICES = [
  { id: 'alba', name: 'Alba', description: 'Sweet, expressive female voice by Alba MacKenna (Default)', language: 'en' },
  { id: 'cosette', name: 'Cosette', description: 'Gentle, soft female voice', language: 'en' }
];

class CustomVoiceManager {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.dir = path.join(dataDir, '.local', 'custom-voices');
    this.indexFile = path.join(this.dir, 'index.json');
    this.init();
  }

  init() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      // Migrate any existing voice reference if found
      const devVoiceRef = path.join(this.dataDir, '.local', 'voice-reference.wav');
      const rootAudio = path.join(this.dataDir, 'audio.wav');
      const targetAudio = path.join(this.dir, 'marcy_reference.wav');
      if (!fs.existsSync(targetAudio)) {
        if (fs.existsSync(devVoiceRef)) {
          fs.copyFileSync(devVoiceRef, targetAudio);
        } else if (fs.existsSync(rootAudio)) {
          fs.copyFileSync(rootAudio, targetAudio);
        }
      }

      if (!fs.existsSync(this.indexFile)) {
        const initial = [];
        if (fs.existsSync(targetAudio)) {
          initial.push({
            id: targetAudio,
            name: 'Marcy Custom Reference',
            filename: 'marcy_reference.wav',
            audioPath: targetAudio,
            transcript: '',
            createdAt: new Date().toISOString()
          });
        }
        fs.writeFileSync(this.indexFile, JSON.stringify(initial, null, 2));
      }
    } catch (e) {
      console.warn('CustomVoiceManager init error:', e);
    }
  }

  getCustomVoices() {
    try {
      if (fs.existsSync(this.indexFile)) {
        const list = JSON.parse(fs.readFileSync(this.indexFile, 'utf8'));
        if (Array.isArray(list)) return list;
      }
    } catch {}
    return [];
  }

  listVoices(engine = 'phonon') {
    const custom = this.getCustomVoices().map(v => ({
      id: v.audioPath || path.join(this.dir, v.filename),
      name: `★ ${v.name} (Custom Cloned)`,
      description: v.transcript ? `Cloned: "${v.transcript.slice(0, 60)}..."` : 'User custom cloned voice sample',
      isCustom: true,
      transcript: v.transcript || ''
    }));

    if (engine === 'phonon') {
      return [...FEMALE_PHONON_VOICES, ...custom];
    } else if (engine === 'pocket') {
      return [...FEMALE_POCKET_VOICES, ...custom];
    } else {
      return custom;
    }
  }

  saveCustomVoice({ name, buffer, transcript = '', filename = '' }) {
    if (!name || typeof name !== 'string') {
      name = 'Custom Voice ' + new Date().toLocaleDateString();
    }
    const safeName = name.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().slice(0, 40) || 'CustomVoice';
    const slug = safeName.toLowerCase().replace(/\s+/g, '_') + '_' + Date.now().toString(36);
    const wavFilename = `${slug}.wav`;
    const txtFilename = `${slug}.txt`;
    const wavPath = path.join(this.dir, wavFilename);
    const txtPath = path.join(this.dir, txtFilename);

    fs.mkdirSync(this.dir, { recursive: true });

    if (buffer) {
      fs.writeFileSync(wavPath, buffer);
    }

    if (transcript) {
      fs.writeFileSync(txtPath, transcript, 'utf8');
    }

    const customVoices = this.getCustomVoices();
    const entry = {
      id: wavPath,
      name: safeName,
      filename: wavFilename,
      audioPath: wavPath,
      transcript: transcript || '',
      createdAt: new Date().toISOString()
    };
    customVoices.push(entry);
    fs.writeFileSync(this.indexFile, JSON.stringify(customVoices, null, 2));

    return entry;
  }
}

module.exports = { CustomVoiceManager, FEMALE_PHONON_VOICES, FEMALE_POCKET_VOICES };

