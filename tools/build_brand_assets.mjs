// Rebuilds the light logo and icon files from the full-size master.
//
//   node tools/build_brand_assets.mjs /path/to/node_modules/sharp
//
// The master (assets/brand/source/weinbergers-logo-master-2048.svg) is the original
// 2048 x 1127 artwork: one embedded bitmap plus the traced lettering highlight.
// Visitors never download it. This script writes:
//   assets/weinbergers-logo-smooth.svg   same viewBox and lettering, 800 px bitmap (about 90 KB gzipped, was 981 KB)
//   assets/brand/logo-{240,480,720}.webp transparent renditions for <img srcset>
//   assets/brand/favicon-48.png, assets/brand/apple-touch-icon.png  from the app icon
// Keep the published logo path (assets/weinbergers-logo-smooth.svg) as the <img src>:
// site-content.js resets any other src to the published one and drops srcset.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const sharpDir = process.argv[2];
if (!sharpDir) { console.error('Pass the path to an installed sharp package.'); process.exit(1); }
const sharp = (await import(pathToFileURL(path.join(sharpDir, 'dist/index.mjs')).href)).default;

const master = path.join(root, 'assets/brand/source/weinbergers-logo-master-2048.svg');
const svg = fs.readFileSync(master, 'utf8');
const start = svg.indexOf('<image'), end = svg.indexOf('>', start);
const data = /href="data:image\/png;base64,([^"]*)"/.exec(svg.slice(start, end + 1));
if (!data) throw new Error('Master logo has no embedded PNG.');
const bitmap = Buffer.from(data[1], 'base64');

// 1. Light SVG. PNG (not WebP) inside the SVG so every SVG renderer can draw it.
const small = await sharp(bitmap).resize({ width: 800, kernel: 'lanczos3' })
  .png({ palette: true, quality: 90, effort: 10, compressionLevel: 9 }).toBuffer();
const light = svg.slice(0, start)
  + `<image href="data:image/png;base64,${small.toString('base64')}" width="2048" height="1127" />`
  + svg.slice(end + 1);
fs.writeFileSync(path.join(root, 'assets/weinbergers-logo-smooth.svg'), light);

// 2. WebP renditions rendered from the master, lettering highlight included.
for (const width of [240, 480, 720]) {
  await sharp(master, { density: 72 }).resize({ width, kernel: 'lanczos3' })
    .webp({ quality: 90, alphaQuality: 100, effort: 6 })
    .toFile(path.join(root, `assets/brand/logo-${width}.webp`));
}

// 3. Small icons from the existing app icon (logo on brand yellow).
const icon = path.join(root, 'apps/try/icon-512.png');
await sharp(icon).resize(48, 48, { kernel: 'lanczos3' }).png({ palette: true, quality: 95, effort: 10, compressionLevel: 9 })
  .toFile(path.join(root, 'assets/brand/favicon-48.png'));
await sharp(icon).resize(180, 180, { kernel: 'lanczos3' }).png({ palette: true, quality: 95, effort: 10, compressionLevel: 9 })
  .toFile(path.join(root, 'assets/brand/apple-touch-icon.png'));

for (const f of ['assets/weinbergers-logo-smooth.svg', 'assets/brand/logo-240.webp', 'assets/brand/logo-480.webp', 'assets/brand/logo-720.webp', 'assets/brand/favicon-48.png', 'assets/brand/apple-touch-icon.png']) {
  console.log(String(fs.statSync(path.join(root, f)).size).padStart(8), f);
}
