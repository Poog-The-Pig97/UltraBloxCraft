import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const projectRoot = process.cwd();
const dist = path.join(projectRoot, 'dist');

function cleanWhitespace(content) {
  return content.split('\n')
    .map(line => line.replace(/[ \t]+$/, '').replace(/^( +)(\t+)/, '$2'))
    .join('\n');
}

async function inlineBundle(htmlFile) {
  let html = await readFile(path.join(dist, htmlFile), 'utf8');
  const cssReference = html.match(/<link\b[^>]*href="([^"]+\.css)"[^>]*>/);
  const jsReference = html.match(/<script\b[^>]*src="([^"]+\.js)"[^>]*><\/script>/);
  if (!cssReference || !jsReference) {
    throw new Error(`Build output ${htmlFile} did not reference both CSS and JavaScript`);
  }
  const cssPath = path.join(dist, cssReference[1].replace(/^\.\//, ''));
  const jsPath = path.join(dist, jsReference[1].replace(/^\.\//, ''));
  const css = await readFile(cssPath, 'utf8');
  const js = (await readFile(jsPath, 'utf8')).replace(/<\/script/gi, '<\\/script');
  html = html.replace(cssReference[0], () => `<style>${css}</style>`);
  html = html.replace(jsReference[0], () => `<script type="module">${js}</script>`);
  return cleanWhitespace(html);
}

const gameHtml = await inlineBundle('index.html');
const patcherHtml = await inlineBundle('client-workshop.html');
for (const [name, html] of [['game', gameHtml], ['patcher', patcherHtml]]) {
  if (/<(?:script|link)\b[^>]*(?:src|href)="\.\/assets\//.test(html) || !html.includes('<script type="module">')) {
    throw new Error(`Could not create a self-contained ${name} HTML file`);
  }
}

const gameFilename = 'ultrabloxcraft-offline.html';
const patcherFilename = 'client-workshop-offline.html';
await mkdir(path.join(projectRoot, 'public'), { recursive: true });
await writeFile(path.join(dist, gameFilename), gameHtml);
await writeFile(path.join(dist, patcherFilename), patcherHtml);
await writeFile(path.join(projectRoot, 'public', gameFilename), gameHtml);
await writeFile(path.join(projectRoot, 'public', patcherFilename), patcherHtml);

const rootAssets = path.join(projectRoot, 'assets');
await mkdir(rootAssets, { recursive: true });
const distAssets = path.join(dist, 'assets');
const [builtAssets, publishedAssets] = await Promise.all([
  readdir(distAssets),
  readdir(rootAssets),
]);
for (const asset of publishedAssets) {
  if (/\.(js|css)$/.test(asset) && !builtAssets.includes(asset)) {
    await rm(path.join(rootAssets, asset));
  }
}
await cp(distAssets, rootAssets, { recursive: true });
for (const asset of await readdir(rootAssets)) {
  if (!/\.(js|css)$/.test(asset)) continue;
  const assetPath = path.join(rootAssets, asset);
  await writeFile(assetPath, cleanWhitespace(await readFile(assetPath, 'utf8')));
}
await writeFile(path.join(projectRoot, 'index.html'), await readFile(path.join(dist, 'index.html')));
await writeFile(path.join(projectRoot, 'client-workshop.html'), await readFile(path.join(dist, 'client-workshop.html')));
console.log(`Created ${gameFilename} and ${patcherFilename}`);
