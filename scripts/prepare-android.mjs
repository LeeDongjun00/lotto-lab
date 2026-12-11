import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const destination = path.join(root, 'android/app/src/main/assets/www');
const files = ['index.html', 'app.js', 'spots.js', 'atlas-viewport.js', 'atlas-detail.js', 'atlas-street.js', 'draw-screenshot.js', 'spots.css', 'data/spots.json', 'data/print-spots.json', 'data/district-maps.json', 'data/atlas-neighborhoods.json', 'data/korea-map-extent.json', 'data/lotto-store-history.json', 'lib.js', 'machine.js', 'drum3d.js', 'outlet-rack.js', 'vendor/three/three.module.min.js', 'vendor/three/LICENSE', 'vendor/maplibre/maplibre-gl-csp.js', 'vendor/maplibre/maplibre-gl-csp-worker.js', 'vendor/maplibre/maplibre-gl.css', 'vendor/maplibre/LICENSE.txt', 'styles.css', 'readability.css', 'enhancements.css', 'data/draws.json', 'data/LICENSE.txt'];
const ocrFiles = ['tesseract.min.js', 'worker.min.js', 'tesseract-core-lstm.wasm.js', 'eng.traineddata.gz', 'kor.traineddata.gz', 'LICENSE'];
for (const file of files) {
  let content = await readFile(path.join(root, file), 'utf8');
  if (file === 'styles.css') content = content.replace(/^@import url\([^\n]+\);\s*/u, '');
  if (file === 'index.html') content = content.replace('<body>', '<body class="android-app">');
  if (file === 'readability.css') content += '\n.android-app { overscroll-behavior-y: none; -webkit-user-select: none; user-select: none; }\n.android-app input { -webkit-user-select: text; user-select: text; }\n.android-app .draw-card { touch-action: pan-y; }\n.android-app .sidebar { padding-bottom: 5px; }\n.android-app .topbar { background: #f7f8f6; }\n';
  await mkdir(path.dirname(path.join(destination, file)), { recursive: true });
  await writeFile(path.join(destination, file), content);
}
const ocrDestination = path.join(destination, 'vendor/ocr');
await mkdir(ocrDestination, {recursive:true});
for (const file of ocrFiles) await copyFile(path.join(root, 'vendor/ocr', file), path.join(ocrDestination, file));
console.log(`Bundled ${files.length + ocrFiles.length} offline assets into ${destination}`);
