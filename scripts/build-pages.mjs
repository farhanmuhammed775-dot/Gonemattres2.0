import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'dist');

const filesToCopy = [
  'index.html',
  'googlef873995291e768c0.html',
  'google434c103267a71873.html',
  'sitemap.xml',
  'robots.txt',
  '_headers',
  '_redirects',
  'hero-newyear.jpg',
  'logo.jpeg',
  'maveli.jpg',
];

const dirsToCopy = ['admin'];

const requiredOutputs = [
  'index.html',
  'admin/index.html',
  'googlef873995291e768c0.html',
  'sitemap.xml',
  'robots.txt',
  '_headers',
  '_redirects',
  '_routes.json',
];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const file of filesToCopy) {
  const src = path.join(rootDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(outDir, file));
  }
}

for (const dir of dirsToCopy) {
  const srcDir = path.join(rootDir, dir);
  if (fs.existsSync(srcDir)) {
    fs.cpSync(srcDir, path.join(outDir, dir), { recursive: true });
  }
}

const routesConfig = {
  version: 1,
  include: ['/api/*'],
  exclude: [],
};

fs.writeFileSync(
  path.join(outDir, '_routes.json'),
  JSON.stringify(routesConfig, null, 2) + '\n',
  'utf8'
);

for (const relPath of requiredOutputs) {
  const fullPath = path.join(outDir, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required build output: ${relPath}`);
  }
}

console.log('Cloudflare Pages build completed cleanly into dist/.');
