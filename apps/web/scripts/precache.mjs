import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const dist = process.argv[2] ?? 'dist';
const assets = (await readdir(`${dist}/assets`)).map((name) => `assets/${name}`);
const files = [
  'index.html',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png',
  'manifest.webmanifest',
  ...assets,
];
const hash = createHash('sha256');
for (const file of files) hash.update(await readFile(`${dist}/${file}`));
const version = hash.digest('hex').slice(0, 16);
await writeFile(
  `${dist}/precache.json`,
  JSON.stringify({
    version,
    urls: files.map((file) => `/finevent/${file}`),
  }),
);
// Browsers detect worker updates by script bytes, not by the fetched precache manifest.
const worker = (await readFile(`${dist}/sw.js`, 'utf8')).replace(
  /^\/\/ finevent-precache-version: [a-f0-9]{16}\r?\n/,
  '',
);
await writeFile(`${dist}/sw.js`, `// finevent-precache-version: ${version}\n${worker}`);
