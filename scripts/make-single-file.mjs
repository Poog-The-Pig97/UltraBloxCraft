import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve('dist');
const files = await readdir(path.join(dist, 'assets'));
const cssFile = files.find(file => file.endsWith('.css'));
const jsFile = files.find(file => file.endsWith('.js'));

if (!cssFile || !jsFile) {
  throw new Error('Vite build did not produce both CSS and JavaScript assets');
}

let html = await readFile(path.join(dist, 'index.html'), 'utf8');
const css = await readFile(path.join(dist, 'assets', cssFile), 'utf8');
const js = await readFile(path.join(dist, 'assets', jsFile), 'utf8');
html = html.replace(/<link\b[^>]*href="[^"]+\.css"[^>]*>/, () => `<style>${css}</style>`);
html = html.replace(/<script\b[^>]*src="[^"]+\.js"[^>]*><\/script>/, () => `<script type="module">${js}</script>`);
html = html.split('\n')
  .map(line => line.replace(/[ \t]+$/, '').replace(/^( +)(\t+)/, '$2'))
  .join('\n');

if (html.includes('/assets/') || !html.includes('<script type="module">')) {
  throw new Error('Could not inline all game assets into the offline HTML file');
}

const filename = 'ultrabloxcraft-offline.html';
await mkdir(path.resolve('public'), { recursive: true });
await writeFile(path.join(dist, filename), html);
await writeFile(path.join('public', filename), html);
const rootAssets = path.resolve('assets');
await mkdir(rootAssets, { recursive: true });
await cp(path.join(dist, 'assets'), rootAssets, { recursive: true });
for (const asset of await readdir(rootAssets)) {
  if (!/\.(js|css)$/.test(asset)) continue;
  const assetPath = path.join(rootAssets, asset);
  const contents = await readFile(assetPath, 'utf8');
  const cleanContents = contents.split('\n')
    .map(line => line.replace(/[ \t]+$/, '').replace(/^( +)(\t+)/, '$2'))
    .join('\n');
  await writeFile(assetPath, cleanContents);
}
await writeFile(path.resolve('index.html'), await readFile(path.join(dist, 'index.html')));
console.log(`Created ${filename} with bundled CSS and JavaScript`);
