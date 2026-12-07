/** Download the Phase 2 test filings into .cache/filings (2 requests per second, checksums verified). */
import { ensurePhase2Filings, loadPhase2Filings } from '../tests/support/phase2-filings.ts';

const n = await ensurePhase2Filings((m) => console.log(m));
console.log(`${n} downloaded, ${loadPhase2Filings().length - n} already cached. All checksums match.`);
