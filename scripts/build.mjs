// Build the extension into extension/dist (the folder you load in Chrome).
// Compiles TypeScript with tsc, copies the manifest, header rule, HTML and CSS, and vendors third-party code.
// REDLINE_DIST=<folder> builds somewhere else (used by tests/unit/build.test.ts).
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

const root = join(import.meta.dirname, '..');
const ext = join(root, 'extension');
const src = join(ext, 'src');
const dist = process.env.REDLINE_DIST ?? join(ext, 'dist');

rmSync(dist, { recursive: true, force: true });
execFileSync(join(root, 'node_modules', '.bin', 'tsc'), ['-p', join(root, 'tsconfig.json'), '--outDir', dist], { stdio: 'inherit' });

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

// ---- Third-party code (approved 2026-12-07: htmlparser2, streaming Parser only) ----
// Chrome cannot resolve npm package names, so the files the Parser needs are copied into dist/vendor/<package>/
// with each package's LICENSE, and package-name imports are rewritten to relative paths.
// Extension code may import only these names from these packages:
const VENDOR_ENTRIES = { htmlparser2: { file: 'dist/Parser.js', names: ['Parser'] } };

const posix = (p) => p.split(sep).join('/');
const relImport = (fromFile, toFile) => {
  const r = posix(relative(dirname(fromFile), toFile));
  return r.startsWith('.') ? r : `./${r}`;
};
const IMPORT_RE = /(\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"']+)\2/g;

function packageDir(name, fromDir) {
  for (let d = fromDir; ; d = dirname(d)) {
    const p = join(d, 'node_modules', name);
    if (existsSync(join(p, 'package.json'))) return p;
    if (dirname(d) === d) throw new Error(`build: cannot find package ${name} from ${fromDir}`);
  }
}

function resolveBare(spec, fromDir) {
  const parts = spec.split('/');
  const name = spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  const sub = '.' + spec.slice(name.length);
  const dir = packageDir(name, fromDir);
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  let target = pkg.exports?.[sub];
  if (typeof target === 'object' && target !== null) target = target.default ?? target.import;
  if (typeof target !== 'string') throw new Error(`build: ${spec} is not exported by ${name}`);
  return { name, dir, file: join(dir, target) };
}

const vendorRoot = join(dist, 'vendor');
const shipped = new Map(); // source file -> output file
const packages = new Map(); // package name -> package dir

function vendorFile(name, pkgDir, file) {
  if (shipped.has(file)) return shipped.get(file);
  const out = join(vendorRoot, name, relative(pkgDir, file));
  shipped.set(file, out);
  packages.set(name, pkgDir);
  let code = readFileSync(file, 'utf8').replace(/^\/\/# sourceMappingURL=.*$/m, '');
  code = code.replace(IMPORT_RE, (m, lead, q, spec) => {
    if (spec.startsWith('.')) {
      vendorFile(name, pkgDir, join(dirname(file), spec));
      return m;
    }
    const dep = resolveBare(spec, pkgDir);
    return `${lead}${q}${relImport(out, vendorFile(dep.name, dep.dir, dep.file))}${q}`;
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, code);
  return out;
}

const entryOut = {};
for (const [name, entry] of Object.entries(VENDOR_ENTRIES)) {
  const dir = packageDir(name, root);
  entryOut[name] = vendorFile(name, dir, join(dir, entry.file));
}
for (const [name, dir] of packages) {
  const license = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  if (!license) throw new Error(`build: ${name} has no license file`);
  cpSync(join(dir, license), join(vendorRoot, name, 'LICENSE'));
}

// Rewrite package-name imports in our own compiled code.
function rewriteOwn(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (p === vendorRoot) continue;
    if (statSync(p).isDirectory()) rewriteOwn(p);
    else if (n.endsWith('.js')) {
      const code = readFileSync(p, 'utf8');
      const next = code.replace(/import\s*(\{[^}]*\})\s*from\s*(["'])([^"'.][^"']*)\2/g, (m, names, q, spec) => {
        const entry = VENDOR_ENTRIES[spec];
        if (!entry) throw new Error(`build: ${relative(dist, p)} imports ${spec}, which is not an approved vendored package`);
        const used = names.slice(1, -1).split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean);
        const extra = used.filter((u) => !entry.names.includes(u));
        if (extra.length) throw new Error(`build: ${relative(dist, p)} imports ${extra.join(', ')} from ${spec}; only ${entry.names.join(', ')} is vendored`);
        return `import ${names} from ${q}${relImport(p, entryOut[spec])}${q}`;
      });
      if (next !== code) writeFileSync(p, next);
    }
  }
}
rewriteOwn(dist);

// ---- Topic keyword lists (Phase 4) ----
// engine/topics.ts imports topics.json as a JSON module (so Node tests read the frozen file itself). In the build the
// import is replaced by the file's contents, so the service worker never has to load a JSON module.
{
  const topicsJs = join(dist, 'engine', 'topics.js');
  const JSON_IMPORT = /^import (\w+) from (["'])\.\/topics\.json\2 with \{ type: (["'])json\3 \};$/m;
  const code = readFileSync(topicsJs, 'utf8');
  const m = code.match(JSON_IMPORT);
  if (!m) throw new Error('build: engine/topics.js does not import ./topics.json as expected');
  const data = JSON.stringify(JSON.parse(readFileSync(join(src, 'engine', 'topics.json'), 'utf8')));
  writeFileSync(topicsJs, code.replace(JSON_IMPORT, `const ${m[1]} = ${data};`));
  rmSync(join(dist, 'engine', 'topics.json'), { force: true });
}

console.log(`Built ${relative(root, dist) || dist} (vendored: ${[...packages.keys()].join(', ')}; ${shipped.size} files)`);
