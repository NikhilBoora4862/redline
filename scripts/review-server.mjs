// Local review server for Phase 2 section boundaries.
//   npm run review   ->  open http://127.0.0.1:4173
// Serves tests/review.html and saves verdicts to tests/fixtures/phase2/verdicts.json.
// Listens on 127.0.0.1 only, makes no outside requests, and accepts saves only from its own page.
import { createServer } from 'node:http';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const PAGE = join(ROOT, 'tests', 'review.html');
const FIX = join(ROOT, 'tests', 'fixtures', 'phase2');
const VERDICTS = join(FIX, 'verdicts.json');
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 4173;
const ITEMS = new Set(['1A', '1C', '3', '7']);
const MAX_BODY = 5_000_000;

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

// Block other websites (and DNS-rebinding tricks) from reading or writing through this server.
function sameOrigin(req) {
  const allowed = new Set([`${HOST}:${PORT}`, `localhost:${PORT}`]);
  if (!allowed.has(req.headers.host ?? '')) return false;
  const origin = req.headers.origin;
  return origin === undefined || allowed.has(origin.replace(/^http:\/\//, ''));
}

function validate(body, boundaries) {
  if (typeof body !== 'object' || body === null || typeof body.verdicts !== 'object' || body.verdicts === null) return 'missing verdicts';
  for (const [id, items] of Object.entries(body.verdicts)) {
    if (!boundaries.filings[id]) return `unknown filing ${id}`;
    for (const [item, v] of Object.entries(items)) {
      if (!ITEMS.has(item)) return `unknown item ${item}`;
      if (v.verdict !== 'correct' && v.verdict !== 'wrong') return `bad verdict for ${id} ${item}`;
      if (v.comment !== undefined && (typeof v.comment !== 'string' || v.comment.length > 4000)) return `bad comment for ${id} ${item}`;
      if (typeof v.draftHash !== 'string' || typeof v.at !== 'string') return `missing draftHash/at for ${id} ${item}`;
    }
  }
  return null;
}

const server = createServer((req, res) => {
  if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden' });
  const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/review.html')) {
    return send(res, 200, readFileSync(PAGE, 'utf8'), 'text/html; charset=utf-8');
  }
  if (req.method === 'GET' && url.pathname === '/api/data') {
    return send(res, 200, { filings: readJson(join(FIX, 'filings.json')).filings, boundaries: readJson(join(FIX, 'boundaries.json')) });
  }
  if (req.method === 'GET' && url.pathname === '/api/verdicts') {
    return send(res, 200, existsSync(VERDICTS) ? readJson(VERDICTS) : { verdicts: {} });
  }
  if (req.method === 'PUT' && url.pathname === '/api/verdicts') {
    if (!(req.headers['content-type'] ?? '').startsWith('application/json')) return send(res, 415, { error: 'JSON only' });
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) req.destroy();
      else chunks.push(c);
    });
    req.on('end', () => {
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return send(res, 400, { error: 'bad JSON' });
      }
      const problem = validate(body, readJson(join(FIX, 'boundaries.json')));
      if (problem) return send(res, 400, { error: problem });
      const out = {
        about: 'Verdicts on the drafted Phase 2 section boundaries, saved by tests/review.html. draftHash ties each verdict to the draft it was given on.',
        updated: new Date().toISOString(),
        verdicts: body.verdicts,
      };
      const tmp = `${VERDICTS}.tmp`;
      writeFileSync(tmp, JSON.stringify(out, null, 1) + '\n');
      renameSync(tmp, VERDICTS); // atomic: a crash never leaves a half-written file
      send(res, 200, { ok: true, savedAt: out.updated });
    });
    return;
  }
  send(res, 404, { error: 'not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`Redline boundary review: http://${HOST}:${PORT}`);
  console.log(`Verdicts are saved to ${VERDICTS}`);
  console.log('Press Ctrl+C to stop.');
});
