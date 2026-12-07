// Build the extension into extension/dist (the folder you load in Chrome).
// Compiles TypeScript with tsc, then copies the manifest, header rule, HTML and CSS.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
const ext = join(root, 'extension');
const src = join(ext, 'src');
const dist = join(ext, 'dist');

rmSync(dist, { recursive: true, force: true });
execFileSync(join(root, 'node_modules', '.bin', 'tsc'), ['-p', join(root, 'tsconfig.json')], { stdio: 'inherit' });

cpSync(join(ext, 'manifest.json'), join(dist, 'manifest.json'));
mkdirSync(join(dist, 'rules'), { recursive: true });
for (const name of readdirSync(join(ext, 'rules'))) {
  if (name.endsWith('.json')) cpSync(join(ext, 'rules', name), join(dist, 'rules', name));
}

function copyStatic(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) copyStatic(p);
    else if (/\.(html|css|png|svg)$/.test(name)) {
      const out = join(dist, relative(src, p));
      mkdirSync(dirname(out), { recursive: true });
      cpSync(p, out);
    }
  }
}
copyStatic(src);
console.log(`Built ${relative(root, dist)}`);
