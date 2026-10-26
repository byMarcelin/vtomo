import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertVmdToVrma } from './vmd-core.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const VMD_DIR = path.join(ROOT, 'temp_vmd');
const MOTIONS_DIR = path.join(ROOT, 'assets', 'motions');

fs.mkdirSync(VMD_DIR, { recursive: true });
fs.mkdirSync(MOTIONS_DIR, { recursive: true });

const DANCES = [
  { num: 1, file: 'baby', label: 'Baby Dance', energy: 0.75 },
  { num: 2, file: 'bajiquan', label: 'Bajiquan Martial', energy: 0.85 },
  { num: 3, file: 'fuwari', label: 'Fuwari Soft Step', energy: 0.5 },
  { num: 4, file: 'galaxy', label: 'Galaxy Groove', energy: 0.8 },
  { num: 5, file: 'gravity', label: 'Gravity Rain', energy: 0.75 },
  { num: 6, file: 'heartbeat', label: 'Heartbeat Rhythm', energy: 0.85 },
  { num: 7, file: 'honey_miku', label: 'Honey Miku Pop', energy: 0.65 },
  { num: 8, file: 'jikan', label: 'Jikan Tempo', energy: 0.6 },
  { num: 9, file: 'neko', label: 'Neko Cat Dance', energy: 0.7 },
  { num: 10, file: 'nekomimi', label: 'Nekomimi Switch', energy: 0.8 },
  { num: 11, file: 'snow', label: 'Snow Fairy Waltz', energy: 0.5 },
  { num: 12, file: 'soba', label: 'Soba Ni Ite Sway', energy: 0.45 },
  { num: 13, file: 'tokino', label: 'Tokino Flow', energy: 0.6 },
  { num: 14, file: 'wavefile_v2', label: 'Wavefile v2 Classic', energy: 0.85 },
  { num: 15, file: 'yuki', label: 'Yuki Winter Dance', energy: 0.55 },
  { num: 16, file: 'yume', label: 'Yume Dream Routine', energy: 0.65 },
  { num: 17, file: '123motion', label: '1 2 3 Upbeat', energy: 0.9 },
  { num: 18, file: 'circulation', label: 'Renai Circulation', energy: 0.6 },
  { num: 19, file: 'elect', label: 'Elect Electro Groove', energy: 0.95 },
  { num: 20, file: 'foxsay', label: 'The Fox Pop', energy: 0.75 },
  { num: 21, file: 'help', label: 'Help Me ERINNNNN', energy: 1.0 },
  { num: 22, file: 'hp', label: 'Happy Synthesizer', energy: 0.8 },
  { num: 23, file: 'lipstick', label: 'Lipstick Routine', energy: 0.7 },
  { num: 24, file: 'shakeit', label: 'Shake It Vibrant', energy: 0.95 },
];

async function downloadFile(num) {
  const target = path.join(VMD_DIR, `${num}.vmd`);
  if (fs.existsSync(target) && fs.statSync(target).size > 1000) {
    return fs.readFileSync(target);
  }
  const url = `https://raw.githubusercontent.com/bear0830/mmd/master/${num}.vmd`;
  console.log(`Downloading ${num}.vmd...`);
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${num}.vmd`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(target, buf);
  console.log(`Saved ${num}.vmd (${(buf.length / 1024).toFixed(0)} KB)`);
  return buf;
}

// Download with worker pool
const queue = [...DANCES];
const downloaded = new Map();

async function downloadWorker() {
  while (queue.length > 0) {
    const item = queue.shift();
    try {
      const buf = await downloadFile(item.num);
      downloaded.set(item.num, buf);
    } catch (err) {
      console.error(`Error downloading ${item.num}:`, err.message);
    }
  }
}

console.log('Fetching VMD files from bear0830/mmd...');
await Promise.all(Array.from({ length: 4 }, downloadWorker));
console.log(`Downloaded ${downloaded.size}/${DANCES.length} VMD files.`);

// Convert each VMD to VRMA
let converted = 0;
for (const item of DANCES) {
  const vmdBuf = downloaded.get(item.num) || fs.readFileSync(path.join(VMD_DIR, `${item.num}.vmd`));
  const vrmaName = `mmd-${item.file}.vrma`;
  const vrmaPath = path.join(MOTIONS_DIR, vrmaName);

  try {
    const arrayBuffer = vmdBuf.buffer.slice(vmdBuf.byteOffset, vmdBuf.byteOffset + vmdBuf.byteLength);
    const result = convertVmdToVrma(arrayBuffer);
    const glbBuf = Buffer.from(result.glb);
    if (glbBuf.toString('ascii', 0, 4) !== 'glTF') {
      throw new Error(`Output for ${item.file} is not a valid glTF file`);
    }
    fs.writeFileSync(vrmaPath, glbBuf);
    converted++;
    console.log(`[${converted}/${DANCES.length}] Converted ${vrmaName} (Duration: ${result.info.duration.toFixed(1)}s, ${result.info.outFrames} frames, ${(glbBuf.length / 1024).toFixed(0)} KB)`);
  } catch (err) {
    console.error(`Error converting ${item.file}:`, err);
  }
}

console.log(`Successfully converted ${converted}/${DANCES.length} dances to VRMA.`);
