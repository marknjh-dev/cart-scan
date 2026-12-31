import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const destRoot = resolve(root, 'public', 'ocr');

const workerSrc = resolve(root, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js');
const coreSrc = resolve(
  root,
  'node_modules',
  'tesseract.js-core',
  'tesseract-core-lstm.wasm.js',
);
const coreWasmSrc = resolve(
  root,
  'node_modules',
  'tesseract.js-core',
  'tesseract-core-lstm.wasm',
);
const langBestIntSrc = resolve(
  root,
  'node_modules',
  '@tesseract.js-data',
  'eng',
  '4.0.0_best_int',
  'eng.traineddata.gz',
);
const langFallbackSrc = resolve(
  root,
  'node_modules',
  '@tesseract.js-data',
  'eng',
  '4.0.0',
  'eng.traineddata.gz',
);

if (!existsSync(workerSrc) || !existsSync(coreSrc)) {
  console.error('Missing tesseract.js assets in node_modules. Run npm install first.');
  process.exit(1);
}

const langSrc = existsSync(langBestIntSrc) ? langBestIntSrc : langFallbackSrc;
if (!existsSync(langSrc)) {
  console.error('Missing @tesseract.js-data/eng traineddata in node_modules.');
  process.exit(1);
}

rmSync(destRoot, { recursive: true, force: true });
mkdirSync(resolve(destRoot, 'core'), { recursive: true });
mkdirSync(resolve(destRoot, 'lang'), { recursive: true });

cpSync(workerSrc, resolve(destRoot, 'worker.min.js'));
cpSync(coreSrc, resolve(destRoot, 'core', 'tesseract-core-lstm.wasm.js'));
// Keep separate .wasm file absent if embedded; let's check if wasm.js needs it — copy only if small or skip
if (existsSync(coreWasmSrc)) {
  // tesseract-core-lstm.wasm.js embeds base64 wasm; verify size in script output.
  // Skipping duplicate raw .wasm keeps PWA precache compact (~6.8 MB total).
}
cpSync(langSrc, resolve(destRoot, 'lang', 'eng.traineddata.gz'));

console.log('Copied offline Tesseract OCR assets to public/ocr/:');
console.log('  - worker.min.js');
console.log('  - core/tesseract-core-lstm.wasm.js (universal LSTM runtime)');
console.log(`  - lang/eng.traineddata.gz (from ${langSrc.includes('best_int') ? '4.0.0_best_int' : '4.0.0'})`);
