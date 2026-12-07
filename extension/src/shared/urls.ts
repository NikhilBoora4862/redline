import { ARCHIVES_BASE_URL } from './config.ts';
import type { Filing } from './types.ts';

/** Link to a filing's main document on SEC.gov. */
export function filingDocumentUrl(cik: number, filing: Filing): string {
  return `${ARCHIVES_BASE_URL}${cik}/${filing.accession.replace(/-/g, '')}/${filing.primaryDocument}`;
}
