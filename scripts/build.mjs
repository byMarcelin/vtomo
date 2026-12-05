import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
await build({ entryPoints: ['app/renderer/index.js'], bundle: true, format: 'iife', outfile: 'dist/renderer.js', minify: true, sourcemap: true, target: 'chrome140' });
await Promise.all(['index.html','style.css','mic-worklet.js'].map(file => copyFile(`app/renderer/${file}`, `dist/${file}`)));
console.log('Companion renderer built.');
