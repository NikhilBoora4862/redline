# Redline dev log

One entry per work session: date, what was built, what broke, what's next.

## 2026-12-07: Project setup (Part A)

**Built**
- Installed GitHub CLI 2.106.1 and Python 3.13.18 (Homebrew). Node 26, npm 11, git, Homebrew and Chrome were already present.
- Created the repo with PLAN.md (copied from the final project plan), CLAUDE.md (project rules), README.md, PRIVACY.md, .gitignore and the folder layout from PLAN.md.
- .claude/settings.json turns off Claude Code attribution in commits and PRs (`attribution.commit` and `attribution.pr` set to "", `attribution.sessionUrl` set to false).
- Commits use the GitHub noreply email, so no personal email appears in the public history.
- Created the public repo NikhilBoora4862/redline and pushed.

**Broke**
- The first push was rejected: GitHub needs the `workflow` token scope for anything under .github/workflows/. Fixed with `gh auth refresh -s workflow`.
- After that, git still used an old GitHub credential from the macOS keychain (403). Fixed by pointing this repo's git credential helper at gh.

**Next**
- Phase 1: Manifest V3 extension skeleton, ticker-to-CIK lookup, filing history, prior-year 10-K match, User-Agent header rule, 2-per-second rate limiter, IndexedDB cache. The file structure, permissions, build tool and 20 test tickers will be proposed for approval before any code is written.

## 2026-12-07: Phase 1 (extension skeleton and prior-year match)

**Built**
- A Manifest V3 extension in TypeScript, compiled with plain `tsc` into `extension/dist`. It has no runtime dependencies. The 4 dev-only dependencies are typescript, @types/chrome, @types/node and fake-indexeddb. Tests use Node's built-in test runner.
- Permissions: `declarativeNetRequestWithHostAccess` and `sidePanel`, with host access to www.sec.gov and data.sec.gov only.
- A declarativeNetRequest rule sets `User-Agent: Redline research redlineproject68@gmail.com`. It applies only to fetch/XHR requests to the two SEC hosts and skips requests started by sec.gov pages.
- A 2-per-second first-in, first-out rate limiter and an IndexedDB cache:
  - The ticker file is kept 24 hours, filing history 6 hours, older history pages 7 days, and filing documents forever.
  - If the SEC can't be reached, an old cached copy is used and marked as such.
- An SEC client that refuses any other host, retries 429/5xx answers twice, and turns errors into plain-English messages.
- Ticker-to-CIK lookup, which accepts BRK.B, brk/b and BRK-B.
- Filing history from data.sec.gov. For heavy filers it loads only the older history pages that can contain the prior-year 10-K (JPM needs 3 extra requests instead of 72).
- Prior-year match:
  - Compares original 10-Ks only, with a 349–381 day window for 52/53-week years.
  - Adds notes for amendments, transition reports and old reports.
  - Gives a plain-English message for 20-F and 40-F filers, a single 10-K, no 10-K, successor companies, fiscal-year changes and skipped years.
- A popup with ticker entry and a placeholder side panel.
- Tests:
  - 134 offline unit tests, all written before the code. The 20 test companies' filing histories are saved in `tests/fixtures/phase1/histories`.
  - The live acceptance test checks the 20 tickers against expected pairs taken from EDGAR independently of the code. Filings after the cutoff in `tests/config.ts` (2026-12-07) are ignored.

**Results**
- `npm test`: 134/134 pass. `npm run test:live`: 20/20 tickers correct in about 13 seconds, with no two SEC requests closer than 500 ms.

**Broke / surprises**
- Since July 2026, XOM points to a new holding company with no 10-K yet; the 10-Ks sit under Exxon Mobil Corp's old record. Listed under Known limitations in the README.
- KUSA (the smaller-reporting-company example in PLAN.md) is no longer in the SEC ticker file. LFWD and AMPY are the smaller reporting company test cases instead.
- JPM's and GS's main filing files cover only the last year, so their prior-year 10-K is in an older page.
- FERG has an 8-K12B from its 2024 reorganization. "Successor company" therefore only applies when there is no 10-K at all.
- Not yet checked in a real Chrome window: the popup, and whether the User-Agent rule matches the extension's own requests. The Node tests set the header directly.

**Next**
- Manual Chrome test of the built extension, including `chrome.declarativeNetRequest.testMatchOutcome` for the header rule.
- Phase 2: section finder for Items 1A, 1C, 3 and 7, with 50 test 10-Ks and their expected section boundaries.

## 2026-12-07: Chrome check and Phase 2 filing list (proposal only)

**Built**
- Nothing in the repo yet. Phase 1's manual Chrome test passed (reported by Nikhil), including the declarativeNetRequest User-Agent rule check.
- Proposed 50 test 10-Ks for Phase 2. Every one was downloaded from EDGAR and checked (2 requests per second, project User-Agent, scratch cache only).

**Broke / surprises**
- Real layout traps in the proposed set:
  - MSFT FY2025 renders its heading as "CY BERSECURITY".
  - JPM FY2025's Item 1C is a one-line pointer to MD&A pages.
  - Citigroup FY2023 and GE FY2024 use cross-reference indexes instead of item headings.
  - IBM and Progressive incorporate MD&A by reference to their annual reports.
  - Vanjia FY2023 has no Item 1C although it was required.
- Wrong assumption corrected: Exxon and Chevron do not combine "Items 1 and 2".

**Next**
- Waiting for approval of the 50-filing list. Then: draft UNVERIFIED boundaries, build tests/review.html, Nikhil reviews all 50, then the section finder.

## 2026-12-07: Phase 2 preparation (test filings, draft boundaries, review page)

**Built**
- PLAN.md: added the "Pointer-only section" definition. Commit 194906b.
- `tests/fixtures/phase2/filings.json`: the 50 approved 10-Ks, rebalanced so every period year 2019–2025 has at least 5 (6/6/5/6/6/10/11). Includes sha256 and size for each. Only metadata is committed.
- `npm run fetch-filings`: downloads the filings into the gitignored `.cache/filings` (2 requests per second, project User-Agent) and verifies checksums. 50 files, 223 MB, 29 s.
- `scripts/draft_boundaries.py` (Python standard library only) drafts Items 1A, 1C, 3 and 7 for all 50 filings into `boundaries.json`, all marked UNVERIFIED.
  - Result: 137 present, 9 not required, 29 pointer-only and 25 absent.
  - GE and Citigroup use a cross-reference index, so their entries are drafted by hand.
- `tests/review.html` with `npm run review`: a local page served on 127.0.0.1 only. It saves Correct/Wrong verdicts to `tests/fixtures/phase2/verdicts.json` and refuses requests from other sites. Each verdict is tied to a hash of the draft it was given on.

**Broke / corrections**
- Correction to the last entry: Microsoft FY2025's Item 1C heading is not broken. The source is `CY</span><span>BERSECURITY`; my rough extraction added the space. It stays in the set as a test that inline pieces are joined without spaces.
- Apple FY2023 does have an Item 1C heading; it only says "Not applicable". It is classed as not-required.
- The first drafting rules treated short real sections ("Item 3 … See Note 15 … Item 4") as table-of-contents lines. They also rejected headings that share a line with their text. Both are fixed; the review is the real check.
- 21 of 50 Item 3s are pointer-only (usually "see Note X"). Under the new rule they get no score and are left out of the study.

**Next**
- Nikhil reviews all 200 drafted sections. Then the parser choice (works in Node and service workers), then the section finder, tests first.

## 2026-12-07: boundary review and the section end rule

**Done**
- Review of the 200 drafted sections finished: 193 Correct, 7 Wrong, saved in `tests/fixtures/phase2/verdicts.json`. The verdicts were entered by Claude in Chrome at Nikhil's instruction; Nikhil will spot-check about 25 of them himself.
- All 7 Wrong had one cause: the section ended with a page footer, page number, "Table of Contents" line, running header or separator. They are GE 1C and 3, Alphabet FY2023 7, Duke 1C, Goldman Sachs FY2020 7, Berkshire FY2021 3 and Vinoble 3.
- PLAN.md has a new "Section end" definition. `scripts/draft_boundaries.py` now applies it as a general rule, not as hand patches. After a redraft, exactly those 7 entries changed, each ending where the review note said. The other 193 are byte-identical, so their verdicts still count.
- `tests/unit/section-end.test.ts` checks that every expected boundary obeys the rule; the old drafts fail it. It also holds 10 cases from real filings that the section finder must pass (7 trims and 3 must-keep endings). Those are marked TODO until the finder exists.
- PLAN.md Version 2 list: follow in-filing note references for Legal Proceedings. README Known limitations: Citigroup's MD&A.
- Review page: `?show=todo` opens only the entries that still need review.

**Broke**
- The first version of the rule treated any short line repeated 3 or more times as a running header. That cut Microsoft's signature block and Great Southern's "%" table cells. A running header now has to repeat at least 10 times and contain letters.

**Next**
- Nikhil re-reviews the 7 changed entries. Then the HTML parser proposal (must work in Node and in the service worker), with approval before installing.

## 2026-12-07: re-review of the 7 fixed boundaries

**Done**
- Re-review finished: all 200 drafted sections are now marked Correct, and every verdict matches the current draft. The 7 fixes were checked by Claude in Chrome at Nikhil's instruction. The expected boundaries are now the reviewed test set for the section finder. Nikhil's spot-check of about 25 verdicts still stands.

**Broke**
- Nothing.

**Next**
- HTML parser proposal and the `trimSectionEnd` interface, for approval. Nothing is installed until approved.

## 2026-12-07: HTML parser decision (htmlparser2)

**Decision.** Redline reads filing HTML with **htmlparser2 12.0.0**, pinned exactly. It is the one runtime dependency, approved by Nikhil today.

**Why we need a parser at all.** A 10-K is a large HTML page. To find "Item 1A. Risk Factors" and where it ends, the extension first has to turn that HTML into plain lines of text. That means knowing which tags start a new paragraph, decoding codes like `&amp;` and `&#8217;`, and skipping hidden parts.

**Why not DOMParser, the browser's own parser.** The extension's background work runs in a Chrome *service worker*. A service worker is a script with no web page attached, so it has none of the page tools: no `document`, no `DOMParser`, no HTML layout. Calling DOMParser there just fails. Chrome's workaround is an "offscreen document", a hidden page. It needs an extra permission and would make parsing happen in a different place from where our tests run.

**Why the parser must be the same one the tests use.** Our tests run in Node on a laptop, not inside Chrome. If the tests used one parser and the extension another, a passing test would prove nothing about what users get. Two parsers split and decode text in slightly different ways, and a different line split moves every section boundary. htmlparser2 is plain JavaScript that needs neither Node nor a browser page, so the exact same code runs in `npm test` and in the extension.

**Why htmlparser2 over the others.**
- It reads a filing as a stream of "tag opened / text / tag closed" events, the same way our reviewed Python drafts were made. It does not build the whole page in memory, which matters for 15 MB filings.
- About 144 KB ships.
- parse5 builds the whole page tree. linkedom, cheerio and jsdom imitate a browser page and are much heavier; jsdom only runs in Node. A hand-written parser would carry the risk of entity and broken-HTML bugs.

**What was installed and what ships.**
- `npm install` added htmlparser2 plus 5 packages it lists: domhandler, domutils, domelementtype, dom-serializer and a second copy of entities. That is one more than I told Nikhil (I missed dom-serializer).
- Only 8 files ship: htmlparser2's Parser and Tokenizer, and the entity decoder from entities 8.1.0. They are in `extension/dist/vendor/`, each package with its LICENSE file (MIT and BSD-2-Clause).
- `npm audit`: 0 vulnerabilities.

**Build and test.**
- `scripts/build.mjs` copies the vendored files and rewrites package names to relative paths, because Chrome can't load npm package names. It refuses any other package, or any htmlparser2 export besides `Parser`.
- `tests/unit/build.test.ts` builds into a temporary folder and checks four things:
  - every import is a relative path to a file inside the build;
  - exactly the two packages ship, each with its license;
  - the vendored code uses no Node or DOM features and makes no network calls;
  - the vendored parser loads from the build and decodes text.
- README.md and PRIVACY.md now have a "Third-party code" line.

**Next.** The section finder plan, tests first, for approval.

## 2026-12-07: Phase 2 section finder, tests first

**Decisions (approved by Nikhil)**
- Module plan, tests before code, and option A for cross-reference layouts: the finder detects a 10-K laid out with a "Form 10-K cross-reference index" instead of Item headings, flags it, and returns no boundaries. In the test set these are GE Aerospace FY2024 and Citigroup FY2023.
- **Research note:** filings flagged as cross-reference layouts are excluded from the study sample. The pipeline must count them by year and report the count, with the reason, in the paper's limitations section, so readers can see which large companies are missing. Until version 2 reads these layouts, the sample under-represents companies that use them. Those tend to be large conglomerates and banks.
- The acceptance test allows only GE and Citigroup to be flagged. It fails if any other filing is flagged, and a flagged filing must return no boundaries.

**Built (tests and fixtures only; no engine code yet)**
- `boundaries.json` now has a checksum of each filing's extracted lines (`linesSha256`). Its status is REVIEWED, which the drafting script sets only when all 200 sections have a Correct verdict on exactly the current draft. No section moved, and all 200 verdicts still match.
- Unit tests for every planned engine module, with expected values checked against the Python drafting rules:
  - `decode`, `text-lines`, `headings`, `section-end`, `classify`, `sections`;
  - `layout`: the GE and Citigroup index pages are detected, and Apple's normal contents page is not.
  Each runs as TODO until its module file exists, then as a normal test (`tests/support/engine.ts` also records the approved API).
- `tests/unit/expected-boundaries.test.ts` checks that the expected boundaries stay fully reviewed.
- `npm run test:phase2` runs the acceptance test on the 50 real filings. It checks that extracted lines are identical to the reviewed drafts, then that 48 filings match exactly and only GE and Citigroup are flagged.
- PLAN.md Version 2 list and README Known limitations: cross-reference layouts.

**Next**
- Engine modules in this order: decode, text-lines (then stop if any filing's lines differ from the drafts), headings, section-end, classify, layout, sections.

## 2026-12-07: Phase 2 section finder done

**Built**
- Engine modules in `extension/src/engine/`. All are plain functions with no DOM, network or storage, so the same code runs in Node tests and in the service worker:
  - `decode.ts` turns filing bytes into text;
  - `text-lines.ts` turns HTML into lines, using htmlparser2's Parser;
  - `headings.ts` finds item headings and table-of-contents entries;
  - `section-end.ts` holds `trimSectionEnd` (approved signature) and `countLines`;
  - `classify.ts` labels sections present, not-required or pointer-only;
  - `layout.ts` detects cross-reference layouts;
  - `sections.ts` holds `findSections`;
  - `chars.ts` holds small helpers so JavaScript counts characters and word characters the way Python does.
- **Acceptance (`npm run test:phase2`) passes:**
  - extracted lines are identical to the reviewed drafts for all 50 filings;
  - 48 filings match their reviewed boundaries exactly on all 4 sections;
  - only GE Aerospace FY2024 and Citigroup FY2023 are flagged (cross-reference layout), and they return no boundaries.
- `npm test`: 220 tests, 220 pass, 0 to-do.
- **Speed** (built extension code, Node 26 on an Apple M5):
  - the largest filing (Citigroup, 16.3 MB) extracts in about 250 ms; the finder then flags it in under 1 ms;
  - the largest filing the finder fully searches (Duke Energy, 16.0 MB) extracts in about 250 ms, and the finder takes about 4 ms (10 ms on the first, cold run).

**Broke**
- **First line comparison: 34 of 50 identical.** In the other 16, the TypeScript text stopped partway through.
  - Cause: XHTML-style self-closing tags such as `<td style="display:none"/>`. Python treats `<tag/>` as complete. htmlparser2 in HTML mode treated it as an open hidden element, so everything after it was skipped.
  - Fix, approved by Nikhil: a tag written ending in `/>` now follows Python's rule. A block tag ends the line, and nothing else happens.
  - Turning on htmlparser2's `recognizeSelfClosing` option was also needed, so that `<script/>` and `<style/>` don't swallow the rest of the filing.
  - Two new tests cover this, with expected values from the Python extractor: self-closing br, div and td, and self-closing script and style. After the fix, all 50 filings are identical.
- My file-writing tool stores `\u` escapes as the raw characters. A raw line-separator character broke a regular expression, so invisible characters in the engine and tests are now written as `\u` escapes. The existing test strings were checked byte-identical.
- No test, `boundaries.json` or `verdicts.json` was edited to make anything pass. The only test-file changes were the escapes above and the two new self-closing tests.

**Next**
- Phase 3 (matcher, change scores, side panel): propose the plan and wait for approval. The side panel needs plain-English text for flagged filings, pointer-only sections and a missing required Item 1C.

## 2026-12-07: Phase 3 plan approved; definitions written down

**Decisions (approved by Nikhil, with D1–D8 as proposed plus his changes)**
- PLAN.md "Exact definitions" now records the Phase 3 rules, so they survive a context reset:
  - **D1, score rounding and worked examples.** The section score is rounded half up (12.5 becomes 13; Python's `round()` would give 12, so the pipeline must not use it), computed from the 6-decimal similarity in whole millionths. Five worked examples: same text → 0; "supply risk" vs "tariff exposure" → 100; "risk risk supply" vs "risk supply supply" → 0.8 → 20; 7 of 8 words shared → 0.875 → 13; "Revenue grew 5% to $383 billion in 2023." vs "...7% to $391 billion in 2024." → 0.
  - **D2, stop words.** A fixed list of 115 English stop words is removed only when a cosine is computed, for both paragraph matching and the section score. Negations and modal verbs (no, not, may, could, will...) are kept. No stemming. Numbers and dates stay as placeholder tokens (`_date_`, `_money_`, `_pct_`, `_num_`) and are never dropped. Two texts identical after normalization have similarity 1 before any cosine is computed. A text with no tokens left after stop words are removed has similarity 0 with anything it isn't identical to (tested).
  - **D3, moved.** A matched paragraph is moved when it is outside the longest run of matches that keeps the same order in both years (a longest increasing subsequence; ties keep the earliest of this year's paragraphs).
  - **D4, one year missing.** Per-section rules for this year's and last year's status (present, not required, pointer-only, absent): New section when last year was absent or not required; "not in this year's report" when this year is missing but last year had it; pointer-only in either year means no score; a flagged filing in either year flags the whole comparison. Only "compared" sections get a score.
- **D5:** no season percentile until Phase 5. **D6:** the SEC.gov page button is not in Phase 3. **D7:** finished comparisons are cached in IndexedDB, keyed by both accession numbers and an engine version. **D8:** about 20 hand-labelled paragraph pairs, shown to Nikhil before the matcher is written.
- **Thresholds stay fixed** at 0.95 (unchanged) and 0.50 (match), in one constants file with a test that fails if they change. If a hand-labelled pair disagrees with them, stop and show Nikhil; never adjust them.
- The hand-labelled pairs include adversarial cases: a year-only change, a reordered paragraph, boilerplate-heavy text and two unrelated legal paragraphs.
- Manual checklist fix: the Network tab should show only https://www.sec.gov and https://data.sec.gov.

**Next**
- Commit the Phase 3 tests and fixtures first, show the hand-labelled pairs, and stop before writing engine code.

## 2026-12-07: Phase 3 tests first (no engine code yet)

**Built (tests and fixtures only)**
- `tests/fixtures/phase3/labelled-pairs.json`: 23 hand-labelled paragraph pairs (8 unchanged, 10 reworded, 5 no match), 19 of them real text from Apple and Tesla filings. Labels were written by reading the text, before any similarity code existed. The pairs include a year-only change, reordered wording and sentences, boilerplate-heavy text and unrelated legal paragraphs. Status: AWAITING REVIEW by Nikhil.
- `tests/fixtures/phase3/expected-sections.json`: expected results for the two real consecutive-year pairs (Apple FY2024/FY2023 and Tesla FY2025/FY2024): states, scores, counts and named paragraphs, plus the three timing pairs. Also AWAITING REVIEW.
- Unit tests, TODO until their module exists:
  - `thresholds`: pins 0.95, 0.50, 40 and 6 decimals; checks no other engine file writes those numbers; checks the labels at the boundaries.
  - `normalize`: 35 cases, plus the stop-word list must equal PLAN.md's.
  - `similarity`, including texts that are empty after stop words are removed.
  - `score`: half-up rounding and the five worked examples.
  - `paragraphs`, `paragraph-match` (including an every-pair comparison on random sections), `word-diff` and `compare` (every pair of statuses, plus made-up filings).
  - `labelled-pairs` and `panel-text`.
- `sidepanel-safety`: side panel and popup code never turns filing text into HTML. It passes now.
- `npm run test:phase3`: the acceptance test on the real pairs, with timings (reported, not pass/fail). `test:phase2` now runs only the Phase 2 file.
- PLAN.md: a month name on its own is not a date, so "may" stays a word.

**Results**
- `npm test`: 419 tests, 224 pass, 195 TODO, 0 fail. `test:phase2` 3/3 pass. `test:phase3`: 9 TODO.

**Broke / notes**
- Apple FY2024 split last year's "Many of the Company's operations" paragraph into three. One-to-one pairing will show two of the pieces as added. The expectations say so, rather than hiding it.
- Pair N4 (Greater China vs Japan net sales, same sentence template) is labelled "no match" by meaning. Bag-of-words similarity may put it above 0.50. If so, the rule is to stop and show Nikhil, not to change the label or the threshold.

**Next**
- Nikhil skims the 23 labelled pairs. Then the engine modules, starting with thresholds, normalize and similarity.

## 2026-12-07: stop list fix, first engine modules, stopped on 3 label disagreements

**Built**
- Stop words: "without" was on the list and is a negation, so it was removed (now 114 words). New tests check that negations (not, no, nor, never, none, without, cannot, n't forms) stay in the normalized text, so "is not currently subject to" and "is currently subject to" stay different. R10 is reworded (0.93).
- Side panel rule (PLAN.md "Similarity", tested in panel-text): only paragraphs whose text is exactly the same in both years fold under "Unchanged". A changed dollar amount shows in place, marked "Only numbers, dates or punctuation changed", with its word diff.
- README Known limitations: split paragraphs show their extra pieces as added (Apple's supply-chain example).
- Engine: `thresholds.ts`, `normalize.ts`, `similarity.ts`, `paragraph-match.ts`. Their own unit tests pass. Not committed yet.

**Broke / stopped**
- 3 of the 23 hand-labelled pairs disagree with the fixed thresholds. Following the rule, I stopped and showed Nikhil, changing neither labels nor thresholds:
  - R8 (one sentence added to a long paragraph): 0.958, reads as unchanged; labelled reworded.
  - R9 (one sentence removed from a long paragraph): 0.978, reads as unchanged; labelled reworded.
  - N4 (Greater China vs Japan net sales, same template): 0.835, reads as reworded; labelled no match.
- The other 20 agree.

**Next**
- Nikhil's decision on R8, R9 and N4. Then paragraphs, word-diff, score, compare and the side panel.

## 2026-12-07: the Sentence rule; R8, R9 and N4 resolved

**Decision (Nikhil):** keep both thresholds and all 23 labels.
- R8 and R9: PLAN.md now defines "Sentence" (the splitting rules) and the "Sentence rule". A pair at 0.95 or higher that is not identical after normalization becomes reworded when either version has a sentence of at least 8 normalized tokens with no counterpart (similarity of at least 0.50) in the other. The rule changes labels only: not the pairing, the similarity or the score.
- N4: keeps its meaning label, "no match". The test now asserts the matcher's actual output (reworded, 0.835) and gives the reason. README Known limitations: paragraphs written from a shared template can pair with a sibling when the true counterpart is missing.

**Built**
- `sentences.ts` (split, `hasUnmatchedSentence`), `MIN_SENTENCE_TOKENS = 8` in `thresholds.ts` (pinned by a test), and `labelParagraphPair` in `paragraph-match.ts`. Tests were written first:
  - 18 splitting cases: U.S., Inc., Corp., No., decimals, e.g., months, initials, quotes and brackets, line breaks;
  - 7 rule cases;
  - 4 matcher cases.
- Result, with the rule applied exactly as written: R8 and R9 are reworded; the other 20 labels still agree; U5, U6, U7 and U8 stay unchanged.
- PLAN.md wording: "single letters joined by periods" replaces "contains another period", so "was 1.5." at the end of a sentence still ends it.

**Results**
- `npm test`: 466 tests, 368 pass, 0 fail, 98 TODO (paragraphs, word-diff, score, compare, panel text).

**Next**
- paragraphs, word-diff, score, compare, then the side panel.

## 2026-12-07: paragraphs, word-diff, score, compare; stopped on 2 real-pair differences

**Built**
- `paragraphs.ts`, `word-diff.ts` (Myers diff, no dependency), `score.ts` and `compare.ts`. `section-end.ts` now exports `isPageBreakLine`, with no change in behavior. All their unit tests pass.
- `npm test`: 466 tests, 445 pass, 0 fail, 21 TODO (side panel text, not written yet). `test:phase2` 3/3.
- Timing (Node 26, Apple M5), whole pipeline from cached bytes, reported, not pass/fail:
  - Tesla FY2025 vs FY2024, all sections: 154 ms;
  - Great Southern MD&A FY2025 vs FY2019: 422 ms;
  - PTC Therapeutics 1A vs CoreWeave 1A: 244 ms (1,161 paragraphs).

**Stopped:** `test:phase3` passes 7 of 9 checks. Apple 1A and Apple 7 differ from the expectations I wrote before the matcher existed. Shown to Nikhil, nothing edited:
- Apple 1A section score is 0 (section similarity 0.997555), not above 0, although 4 paragraphs were added and 13 reworded.
- Apple 1A: FY2024's "Following any interruption..." paragraph ends with FY2023's standalone insurance-for-losses sentence. The matcher pairs them (0.61, reworded). I had expected "added" and "deleted" because I hadn't read the whole new paragraph.
- Apple 7: the Fiscal Period paragraph is unchanged and moved, as expected (0.98). But the last two short bullets of the announcements list ("•Apple Watch Series 10; and", "•AirPods 4.") merged into it under the 40-character rule, so it no longer starts with "Fiscal Period" and my lookup didn't find it.

**Next**
- Nikhil's decisions on these three, then the side panel.

## 2026-12-07: score display rule, bullet rule, Apple 1A expectation fix

**Decisions (Nikhil)**
- Score: keep the formula. PLAN.md "Change score display": a score that rounds to 0 while the sections are not identical (similarity below 1) reads "under 1 out of 100". The added, removed, reworded and moved counts are always shown next to the score, zeros included. `SectionComparison` now carries the section similarity. Tests written first; the side-panel count test changed from "leave out zero counts" to "always show them" to match this decision.
- **Apple 1A expectation corrected (approved by Nikhil).** This was a labelling error found by reading the full text, not tuned to the output.
  - Old expectations: FY2024 "Following any interruption to its business..." = added; FY2023 "While the Company maintains insurance coverage for certain types of losses..." = deleted.
  - New expectation: the two are one reworded pair (similarity 0.61).
  - Evidence: FY2024's paragraph ends, word for word, with FY2023's standalone sentence "While the Company maintains insurance coverage for certain types of losses, such insurance coverage may be insufficient to cover all losses that may arise."
- Bullet rule (PLAN.md "Paragraph"): a line under 40 characters starting with a bullet joins the previous paragraph, never the next. Tests written first, including Apple's "•Apple Watch Series 10; and" and "•AirPods 4.".

**Results after re-running everything**
- `npm test`: 476 tests, 452 pass, 0 fail, 24 TODO (side panel text). `test:phase2`: 3/3. `test:phase3`: 8 of 9.
- Apple 7's Fiscal Period paragraph is now found by the unchanged check: unchanged, moved. Apple 7's counts moved slightly (reworded 21 → 23, added 5 → 6, deleted 7 → 6); none of these counts is an expectation. No other expectation changed.
- The one remaining failure is the Apple 1A "score above 0" expectation: the score is 0 (similarity 0.997555), shown as "under 1". Waiting for Nikhil's OK to change that expectation.

## 2026-12-07: side panel (end of session)

**Built**
- `sidepanel/panel-text.ts`: all side panel wording. Its 24 tests pass.
- `background/compare-service.ts`: ticker → Phase 1 lookup → both 10-K documents → `compareFilings`.
  - Documents go through the SEC client: cached forever, rate-limited to 2/s, decoded by `decodeFiling` through a new `read` hook in `SecClient.getText` (tested).
  - Finished comparisons are cached in IndexedDB under `comparison:<COMPARISON_VERSION>:<current accession>:<prior accession>` (D7). `COMPARISON_VERSION = 'phase3-1'` lives in config.ts.
  - No-pair results (for example XOM's successor case) pass the Phase 1 message through without downloading anything.
  - Tests written first (6).
- Service worker: new `{type: 'compare'}` message.
- Side panel UI (textContent and text nodes only), showing:
  - a header and links to both reports on SEC.gov;
  - one card per section, with the score ("under 1" rule), counts with zeros included, and state messages;
  - each paragraph with labels as words and an inline word diff (`<del>` and `<ins>`);
  - identical unchanged paragraphs folded behind "Show N unchanged paragraphs";
  - "Compared in X s"; and the not-advice footer.
- Popup: a "Compare in side panel" button for a found pair. It opens the panel with `?ticker=`, or messages a panel that is already open. No new permissions.

**Results**
- `npm test`: 483/483. Typecheck clean. Build OK.
- `test:phase2`: 3/3.
- `test:phase3`: 8/9. The remaining failure is the Apple 1A "score above 0" expectation (actual 0, similarity 0.997555, shown as "under 1"). Waiting for Nikhil.
- Read-only score table: only 2 consecutive-year pairs exist among the 50 fixtures (AAPL 2023→2024, TSLA 2024→2025). The same-company table (14 pairs, gaps of 1 to 6 years) was reported for context. Nothing was changed based on it.

**Not yet verified**
- The side panel has not been tried in Chrome. Manual check needed:
  - load `extension/dist` and run AAPL, TSLA, XOM and BRK-B from the popup and from the panel's own box;
  - confirm the Network tab shows only https://www.sec.gov and https://data.sec.gov;
  - confirm a second run says "(saved comparison)";
  - confirm `sidePanel.setOptions` accepts the `?ticker=` path.

**Next**
- Nikhil's decisions:
  - the Apple 1A score expectation;
  - whether the score scale needs adjusting, given the table.
- The manual Chrome check, then close Phase 3.

## 2026-12-07: Apple 1A score expectation, score scale kept, score wording

**Decisions (Nikhil)**
- **Apple 1A score expectation changed (approved).**
  - Old expectation: score "above 0".
  - New expectation: score 0, shown in the side panel as "under 1 out of 100" (similarity 0.997555).
  - The old expectation was written before the score display rule. The display rule was approved after it.
  - The acceptance test now also checks how the panel shows the score, using the panel's own `scoreText`. This is an added check, not a looser one.
- **Score scale not changed.** The distributions below come from 2 consecutive-year pairs and 14 same-company pairs. That is too few to judge the scale. Calibration will use the Phase 5 study data, declared as a pilot in the pre-registration, with the Redline Index percentile giving context.

  Consecutive-year pairs (AAPL 2023→2024, TSLA 2024→2025):

  | Section | Pairs | Min | Median | Max | Under 1 | Under 5 | Over 20 |
  |---|---|---|---|---|---|---|---|
  | 1A | 2 | 0 | 0.5 | 1 | 1 | 2 | 0 |
  | 1C | 1 | 0 | 0 | 0 | 1 | 1 | 0 |
  | 3 | 1 | 27 | 27 | 27 | 0 | 0 | 1 |
  | 7 | 2 | 2 | 2.5 | 3 | 0 | 2 | 0 |

  Same-company pairs, any gap (14 pairs, 1 to 6 years apart):

  | Section | Pairs | Min | Median | Max | Under 1 | Under 5 | Over 20 |
  |---|---|---|---|---|---|---|---|
  | 1A | 14 | 0 | 3 | 7 | 1 | 12 | 0 |
  | 1C | 1 | 0 | 0 | 0 | 1 | 1 | 0 |
  | 3 | 6 | 5 | 25.5 | 61 | 0 | 0 | 4 |
  | 7 | 14 | 1 | 3 | 14 | 0 | 11 | 0 |

  "Under 1" means a score that rounds to 0. Medians of an even count are the mean of the middle two.
- **Score wording.** The side panel's score text now ends: "The score measures how much the wording changed, not how important the change is. Compare the counts below." It is in PLAN.md "Change score display", and the test was written first.

**Results**
- `npm test`: 484/484. `test:phase2`: 3/3. `test:phase3`: 9/9. Typecheck clean. Build OK.

**Next**
- Nikhil runs the manual Chrome check. Phase 3 closes after that.

## 2026-12-08: manual Chrome check passed, Phase 3 closed, network host test

**Manual Chrome check (Nikhil): passed, all 21 steps.** It covered:
- the User-Agent header rule matching SEC requests;
- an AAPL comparison;
- a second AAPL run showing "(saved comparison)";
- TSLA, with the amendments note and Legal Proceedings shown as pointer-only;
- XOM, with the message about the company that replaced it in SEC filings;
- BRK-B;
- switching from the popup to the panel for MSFT and NVDA, which confirms that `sidePanel.setOptions` accepts the `?ticker=` path;
- no console errors.

With `npm test`, `test:phase2` and `test:phase3` passing, **Phase 3 is done.** README status updated.

**Built**
- `tests/unit/network-hosts.test.ts` (6 tests) for the CLAUDE.md network rule. The earlier tests checked the SEC client's host guard and the URLs written in the source. Nothing failed if code sent a request outside the SEC client, if the allowed host list grew, or if a real run requested another host. The new tests check that:
  - `ALLOWED_HOSTS` is exactly www.sec.gov and data.sec.gov;
  - no file in `extension/src` or `extension/dist` other than the SEC client calls fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon or importScripts (vendored code was already checked in build.test.ts);
  - end to end, the real service worker module, with a recording fetch and fake IndexedDB, runs a comparison, a lookup and an unknown ticker, plus SEC data with hostile file names ("https://evil.example/a.htm", "//evil.example/...", an older page named "//evil.example/page.json"). Every request is https on one of the two hosts.
- The tests were checked against three deliberate breaks, each reverted. The test failed every time:
  - adding example.com to the allowed hosts and pointing filing downloads there;
  - a direct fetch() in compare-service;
  - removing the SEC client's guard.
- PLAN.md: new "Phase 6 polish list" with its first item, shorter score text. Not built.

**Results**
- `npm test`: 490/490. `test:phase2`: 3/3. `test:phase3`: 9/9. Typecheck clean. Build OK.

**Next**
- Phase 4 plan (topic tags, optional Chrome built-in AI explanations), waiting for Nikhil's approval before any code.

## 2026-12-08: redirect fix, Phase 4 tests written first (no Phase 4 code yet)

**Decisions (Nikhil)**
- Redirect fix approved.
- Phase 4 decisions 1 to 10 approved as recommended, with three changes:
  - pandemics includes COVID-19 and coronavirus variants;
  - the 60 labels are written before any topic-matching code, and a disagreement stops the work (labels and keywords are never adjusted to agree);
  - the open question below is recorded.
- Recorded in PLAN.md: "Topic tag" (matching rules) and "Phase 4 decisions".

**Built**
- **Redirects refused.** The SEC client asks fetch not to follow redirects (`redirect: 'manual'`) and refuses any redirect answer. That covers a 3xx answer in Node, Chrome's opaque redirect, and an answer marked as redirected. The user sees: "The SEC website sent Redline to a different address, so Redline stopped to keep its requests on SEC.gov. Try again later." There is no retry and nothing is cached; an old cached copy is still used, marked stale, as for other errors. Tests were written first: 5 failed, then passed.
- **Phase 4 tests, written before any Phase 4 code.** They are TODO until the code exists.
  - `tests/unit/topics.test.ts`:
    - matching rules on made-up lists;
    - `topics.json` must equal the approved lists;
    - the 60 labelled paragraphs. On a mismatch the failure message says to stop and show Nikhil.
  - `tests/unit/compare-topics.test.ts`: tags on added paragraphs only, and `COMPARISON_VERSION` becomes `phase4-1`.
  - `tests/unit/ai.test.ts`, using a fake model:
    - on/off switch and availability states;
    - the download starts only on request;
    - answer checks;
    - one paragraph per conversation;
    - every sentence carries its paragraph id;
    - saved explanations;
    - the model is never called when off or unavailable.
  - `tests/unit/panel-text-phase4.test.ts`: tag text, AI notices, Explain button, label, switch.
  - `tests/acceptance/phase4.test.ts` (`npm run test:phase4`): the AI-off check against Phase 3, the fake-AI linking check, and the labels-fixture check.
- **Fixtures** in `tests/fixtures/phase4/`:
  - `topic-labels.json`: 60 added paragraphs with expected tags, a labelling guide and notes on borderline cases. Drawn from all 984 added paragraphs of the 14 same-company pairs: 40 at random with a fixed seed, 20 picked by searching, for topic coverage and traps. **Status: DRAFT labels by Claude, not yet reviewed by Nikhil.**
  - `topics-draft.json`: the keyword lists. **DRAFT, awaiting Nikhil's review.** Written after the labels and not tuned to them.
  - `phase3-baseline.json`: SHA-256 of the Phase 3 engine's results for the 14 pairs. Checked to be the same on a second run.

**Results**
- `npm test`: 616 tests, 499 pass, 0 fail, 117 TODO (Phase 4). Typecheck clean.
- `test:phase4`: 2 pass (filings cached; all 60 labelled paragraphs are real added paragraphs with the text the engine shows), 2 TODO.
- `test:live` with the redirect fix: 22/22 on two runs.
- The first run had one failure: "never more than 2 SEC requests per second", where one gap between requests came out under the allowed 499 ms. The gap value was not captured. The redirect fix doesn't touch timing. A likely cause is that the rate limiter uses `Date.now()` (whole milliseconds) while the test measures with `performance.now()`. Not changed; to look at.

**Open questions**
- **Decide before Phase 5 freezes definitions: topic mentions inside reworded paragraphs.** Decision 3 tags only added paragraphs. A new topic mention inside a reworded paragraph is not tagged, for example one added sentence about tariffs, so the side panel and the study undercount new mentions. Option: tag the added sentences found by the Sentence rule (a sentence of 8+ tokens with no counterpart in last year's paragraph). Not implemented.
- **Paragraphs of a New section** (for example a first Item 1C) are kind "new", not "added". Under decision 3 as written they get no tags. Should they be tagged like added paragraphs?

**Next**
- Nikhil reviews the 60 labels and the keyword lists.
- Then Phase 4 code, starting with `engine/topics.ts`. No Phase 4 code has been written.

## 2026-12-08: rate limiter fix, keyword lists frozen, New-section tags, listed disagreements (no Phase 4 code yet)

**Decisions (Nikhil)**
- Keyword lists approved as drafted, plus a mechanical singular/plural audit, then frozen.
- Coronavirus "variants" means both: the spellings (COVID-19, covid, covid19, coronavirus, SARS-CoV-2, 2019-nCoV) and the Omicron and Delta strains.
- Paragraphs of a section that is new this year are tagged like added paragraphs, and marked `inNewSection`.
- Known label/matcher disagreements are listed exceptions. The test passes only when exactly they disagree, and the paper reports the count.
- The failed rate-limit test must be understood before any Phase 4 code.

**Rate limit: understood and fixed in the client**
- **Before the fix.** I ran the live test 30 times, with a diagnostic added that reports the smallest gap between SEC requests in each run (25 gaps per run, measured with `performance.now()` when fetch is called). Smallest gap per run, in ms, runs 1 to 30:

  499.808 499.159 499.648 499.389 499.196 499.689 500.009 499.494 499.762 499.156 499.459 496.218 499.151 499.552 499.921 499.640 499.823 499.775 500.464 499.570 500.225 499.745 499.826 499.844 499.359 498.887 499.671 499.978 499.961 500.391

  - 27 of 30 runs had a gap under 500 ms.
  - Runs 12 (496.218) and 26 (498.887) failed the test's old 499 ms check.
  - Smallest gap overall: **496.218 ms**.
- **The clocks were not the same.**
  - The rate limiter used `Date.now()`: wall-clock time in whole milliseconds, which can jump.
  - The test used `performance.now()`: monotonic, with fractions of a millisecond.
- **The client really did send requests early.**
  - An offline check with no network (the real limiter, a fake fetch) at a 500 ms interval saw 3 of 59 gaps under 500 ms, smallest 499.38 ms. Even `Date.now()` showed 499 ms there.
  - At a 50 ms interval, 29 of 999 gaps were under 50 ms.
  - Cause: the limiter slept once and never checked the clock again. A Node timer can fire a few milliseconds early: libuv computes the deadline from a cached loop time, which is stale after a few milliseconds of work such as reading a large JSON answer. Whole-millisecond rounding adds up to 1 ms more.
  - So the measurement was right and the client was wrong.
- **Fix (tests first):**
  - the limiter uses `performance.now()`;
  - after every sleep it checks the clock again before a request may start;
  - requests are spaced `SEC_REQUEST_SPACING_MS` = 520 ms: the 500 ms rule plus a 20 ms margin (`SEC_SPACING_MARGIN_MS`) for the small delay between the limiter's slot and the fetch call;
  - `SEC_MIN_INTERVAL_MS` stays 500;
  - every SEC rate limiter uses the 520 ms constant: the service worker, the Node test client and the filing downloader;
  - the live test now asserts gap ≥ 500 ms, with no 1 ms tolerance. The assertion is stricter, not looser.
  - New unit tests: a sleep that wakes early never lets a request start early; the clock is `performance.now()`; the constants; every limiter uses 520; real-clock spacing ≥ 500 ms. The first two failed on the old limiter.
- **After the fix**, 30 more live runs. Smallest gap per run, in ms:

  520.091 520.099 519.985 520.048 520.014 520.020 520.290 520.029 520.073 520.092 520.016 520.107 520.036 520.061 520.159 520.048 519.915 520.062 520.073 520.195 520.066 520.139 519.998 520.006 520.002 520.119 520.046 520.144 520.023 520.162

  All 30 runs pass 22/22; smallest gap 519.915 ms.
- The earlier entry's note ("Not changed; to look at") is resolved by this.

**Keyword audit (prompted by P13: "proceedings" was listed without "proceeding")**
- **Method.** Every keyword whose head noun had no singular or plural partner on its list was found mechanically: 49 keywords. The head noun is the word before " of "/" on ", otherwise the last word.
- **Added: the 11 countable ones.** duty on imports, cybercrimes, proceeding, arbitrations, indictments, federal funds rates, GHGs, carbon emission, coronaviruses, novel coronaviruses, Delta variants.
- **Exempt: the other 38**, each with its reason in `tests/unit/topics.test.ts` (mass nouns, -ing words, adjectives, a verb, names, and "logistics"). Judgment calls: "litigation", "AI" and "climate" are treated as mass nouns.
- A permanent test repeats the audit.
- Lists frozen in `tests/fixtures/phase4/topics-approved.json` (renamed from topics-draft.json). `extension/src/engine/topics.json` was created with exactly those topics; the test that it equals them is now active and passes. That file is keyword data only; `topics.ts` does not exist yet.

**Labels**
- No label changed.
- Known disagreements listed in `topic-labels.json`: R3, R5, R26, P3.
- P13 is expected to agree now ("proceeding" was added), so it is not listed. If it doesn't agree, the test fails and the case goes to Nikhil.
- The test fails if any other case disagrees or a listed case starts agreeing. A summary test reports "N of 60 agree; disagree: ...".

**New-section paragraphs**
- Tests written first:
  - paragraphs of a New section (kind "new", for example a first Item 1C) get `topics` and `inNewSection: true`;
  - added paragraphs get `inNewSection: false`;
  - no other paragraph has either field.
- The Phase 4 acceptance test strips both fields before comparing with Phase 3, and checks them on all 14 pairs.

**Results**
- `npm test`: 626 tests, 508 pass, 0 fail, 118 TODO (Phase 4). Typecheck clean. Build OK.
- `test:phase2` 3/3, `test:phase3` 9/9, `test:phase4` 2 pass and 2 TODO.
- `test:live` 30/30 runs pass after the fix.

**Open questions**
- **Decide before Phase 5 freezes definitions: Item 1C and cybersecurity trends.** Item 1C (Cybersecurity) is required by SEC rule for fiscal years ending on or after December 15, 2023. Every filer's first Item 1C is a New section, and its paragraphs are now tagged, so cybersecurity tags will spike in FY2023 for regulatory reasons, not because companies changed. The study must handle this: either exclude Item 1C from cybersecurity trends, or report them with and without it. The choice must be written into `research/HYPOTHESES.md` before the pre-registration.
- ~~Explanations from the built-in AI still cover added paragraphs only, not New-section paragraphs. Confirm with Nikhil.~~ **Decided (Nikhil, 2026-12-08):** explanations cover added paragraphs only, not New-section paragraphs. New-section paragraphs get topic tags but no Explain button.

**Next**
- Nikhil reads the borderline labels and says whether to edit any.
- Then Phase 4 code. No Phase 4 code (topics.ts, ai.ts, panel text) has been written.

## 2026-12-08: Phase 4 Stage 1, topic tags (no AI code)

**Decisions (Nikhil)**
- The 60 labels stand as written.
- AI explanations cover added paragraphs only, not New-section paragraphs (recorded in PLAN.md).
- Phase 4 is built in two stages:
  - Stage 1: topic tags, no AI.
  - Stage 2: AI, starting only after the Prompt API documentation check below has been reported.

**Built**
- `engine/topics.ts` implements PLAN.md "Topic tag" with the frozen lists in `topics.json`.
  - One regular expression per keyword and exclude phrase, built once per list.
  - Whole words via Unicode letter/digit boundaries.
  - Keywords written entirely in capitals are case-sensitive.
  - Any run of spaces, line breaks or hyphens between words matches any other.
  - Curly apostrophes are read as straight.
  - Each tag carries the keyword of the earliest match (the longest at the same place).
- `compare.ts`:
  - added paragraphs get `topics` and `inNewSection: false`;
  - a New section's paragraphs get `topics` and `inNewSection: true`;
  - no other paragraph has either field.
  - `COMPARISON_VERSION` is now `phase4-1`, so comparisons saved by Phase 3 are worked out again.
- Side panel: tagged paragraphs show "Topics:" and one chip per tag, as text ("AI · matched "generative AI""), set with textContent only.
- Build: `topics.ts` imports `topics.json` as a JSON module, so Node tests read the frozen file itself. `scripts/build.mjs` replaces that import in `dist/engine/topics.js` with the file's contents and does not ship the JSON, so the service worker never loads a JSON module. New build test: the built module has no imports and its TOPICS equals topics.json. `tsconfig.json`: `resolveJsonModule`.
- Test change, not an expectation change: the topic-tag panel-text test is now gated on `topicTagText` itself instead of the AI text, so it runs in Stage 1. A build-test check first matched the word "import" in a comment; it now looks for import statements only.

**Results**
- **Labels:** 56 of 60 agree. They disagree on exactly the listed cases: R3, R5, R26 and P3. P13 agrees (the audit added "proceeding"). Labels, keywords and the list are unchanged.
- **AI off:** all 14 same-company pairs give exactly the Phase 3 results once `topics` and `inNewSection` are removed. Only added and New-section paragraphs carry them.
- `npm test`: 627 tests, 588 pass, 0 fail, 39 TODO (all waiting for `sidepanel/ai.ts` or the AI panel text).
- `test:phase2` 3/3, `test:phase3` 9/9, `test:phase4` 3 pass and 1 TODO (fake AI).
- Typecheck clean. Build OK.
- `test:live` not rerun: no SEC request code changed.

**Not yet verified**
- The tags have not been seen in Chrome. Manual check:
  - reload `extension/dist`;
  - compare TSLA and NVDA;
  - check that added paragraphs show "Topics:" chips and that unchanged, reworded and removed paragraphs show none;
  - check that a first Item 1C (for example AAPL FY2024 against FY2023, if it is offered) shows tags;
  - check there are no console errors in the side panel and the service worker.

**Prompt API documentation check (for Stage 2; developer.chrome.com, pages last updated October 21, 2026)**
- **Version:** available to extensions from Chrome 138. The old `aiLanguageModelOriginTrial` permission has expired and must not be used. No manifest permission is named.
- **Where it runs:** top-level windows and same-origin iframes only, not Web Workers. So it runs in the side panel page, not the service worker.
- **Hardware:**
  - Windows 10/11, macOS 13+, Linux, or ChromeOS on Chromebook Plus;
  - not Android or iOS;
  - 22 GB free on the profile's drive;
  - a GPU with more than 4 GB of VRAM, or 16 GB of RAM and 4 CPU cores;
  - an unmetered connection for the download.
- **Usage:**
  - `create()` needs a user gesture when the model is downloadable or downloading.
  - Languages: en, es, ja, de, fr.
  - Extensions must set both `topK` and `temperature`, or neither.
  - Input limits are `contextWindow` and `contextUsage`.
  - Structured output via `responseConstraint`.
  - "No data is sent to Google or any third party when using the model."
- **Not confirmed by those pages:**
  - whether extension pages need a manifest permission (none is named);
  - whether the user-gesture rule applies in extension pages;
  - the model's download size;
  - enterprise policies;
  - whether Google's Generative AI Prohibited Uses Policy must be acknowledged.

**Next**
- Nikhil runs the manual Chrome check of the tags.
- Stage 2 (AI) after Nikhil's go-ahead on the Prompt API findings. Stage 2 must not start before then.

## 2026-12-08: Stage 1 pushed; Stage 2 decisions recorded (no Stage 2 work yet)

- Pushed 275202e (Phase 4 Stage 1).
- **Stage 2 decisions (Nikhil).** All are recorded in PLAN.md, "Phase 4 Stage 2 decisions":
  1. **Sampling.** Set both `topK` and `temperature`, read the allowed ranges from `LanguageModel.params()` and clamp to them, with a low temperature.
     - Planned: temperature 0.2 (clamped to 0 through `maxTemperature`) and topK 3 (clamped to 1 through `maxTopK`).
     - The ranges Chrome reports and the values actually used go here in DEVLOG when Stage 2 runs in Chrome.
  2. **Wording when the built-in AI is unavailable,** whether Chrome reports it unavailable or the browser has none: "The built-in AI isn't available on this computer. It needs a recent Chrome and enough free space and memory. Redline works fully without it."
     - It never names a Chrome version or operating system, because the cause can be disk space, hardware or policy.
     - The draft Stage 2 panel-text tests are updated to this text when Stage 2 starts.
  3. **Google's Generative AI Prohibited Uses Policy.** Look it up at the start of Stage 2 and record the findings here and in PRIVACY.md.
     - **Required test:** if the model's status goes back to "downloadable" (Chrome deletes the model when free space is low), the download button comes back.
- **Gate.** Stage 2 does not start, and `extension/dist` is not rebuilt, until Nikhil reports the result of his manual Chrome check of Stage 1. `extension/dist` is still the Stage 1 build from 275202e.

**Next**
- Nikhil's manual Chrome check of Stage 1 (steps in the previous entry).
- Then Stage 2, in this order:
  1. look up the Prohibited Uses Policy;
  2. update the Stage 2 tests (unavailable wording, model deleted → download button back, clamped sampling);
  3. write `sidepanel/ai.ts` and the AI panel text.

## 2026-12-08: Phase 4 Stage 2 started; Prohibited Use Policy looked up (no AI code yet)

**Gate passed.** Nikhil's manual Chrome check of Stage 1 passed: TSLA and NVDA show "Topics:" chips only on added paragraphs, and there are no console errors.

**Google's Generative AI Prohibited Use Policy.** Read on 2026-12-08: the current version and the preview of the update.
- **Current version** (https://policies.google.com/terms/generative-ai/use-policy), "Last Modified: December 17, 2024". Four headings:
  1. "Do not engage in dangerous or illegal activities, or otherwise violate applicable law or regulations". Includes 1.8: "Makes automated decisions that have a material detrimental impact on individual rights without human supervision in high-risk domains", for example "employment, healthcare, finance, legal, housing, insurance, or social welfare".
  2. "Do not compromise the security of others' or Google's services". Covers spam, phishing or malware; abuse of infrastructure; and "Circumvention of abuse protections or safety filters".
  3. "Do not engage in sexually explicit, violent, hateful, or harmful activities".
  4. "Do not engage in misinformation, misrepresentation, or misleading activities". Includes:
     - 4.3: "Facilitating misleading claims of expertise or capability in sensitive areas -- for example in health, finance, government services, or the law, in order to deceive";
     - 4.5: "Misrepresenting the provenance of generated content by claiming it was created solely by a human, in order to deceive".
  - Exceptions: "educational, documentary, scientific, or artistic considerations, or where harms are outweighed by substantial benefits to the public".
- **Update, in force from January 5, 2027** (before the planned February launch; https://policies.google.com/terms/generative-ai/use-policy/update):
  - Item 1 names "such as the EU AI Act".
  - New 2.4: "Reverse engineering, extracting, or replicating any component of the services, including the underlying data or models (for example, weights)."
  - 4.5 becomes simply "Misrepresenting the provenance of generated content.", dropping "in order to deceive".
  - New closing sentence: Google "may block or modify inputs and outputs that violate this policy".
  - 1.8 and 4.3 are unchanged.
- **What the policy does not say.** Nothing on investment, financial or legal advice as such, and no general accuracy requirement.
- **Scope.** "Google products and services that refer to this policy." It names no product.
  - Chrome's built-in AI pages (built-in, built-in-apis, get-started, prompt-api) do not mention this policy or any terms of service, and ask for no acknowledgement. They only recommend reviewing the People + AI Guidebook (https://pair.withgoogle.com/guidebook/).
  - So it is **not confirmed that the policy formally applies** to the Prompt API. Redline follows it anyway.
- **How Redline stays within it.**
  - 1.8: Redline makes no decisions about people; it describes filings.
  - 4.3: AI text is never presented as expert financial or legal advice. Advice phrases are rejected, every explanation carries the "can be wrong" label, and the not-advice footer stays.
  - 4.5, including the stricter 2027 wording: every explanation is labelled as written by Chrome's built-in AI, and links to the source paragraph.
  - 2.4: Redline does not extract or copy the model.
  - Recorded in PRIVACY.md, in a new section on the optional explanations, marked as in development.
- No change to the approved Stage 2 design follows from the policy.

**Next**
- Update the Stage 2 tests:
  - the unavailable wording;
  - the download button comes back when the model is downloadable again;
  - clamped `topK` and `temperature`.
- Commit, and stop for Nikhil's review before writing `sidepanel/ai.ts`.

## 2026-12-08: Phase 4 Stage 2 tests updated (no AI code yet)

**Test changes** (`tests/unit/ai.test.ts`, `tests/unit/panel-text-phase4.test.ts`):
- **Unavailable wording:** both the "unavailable" and the "no built-in AI" notice must equal Nikhil's exact text. A new test checks that the notice contains no digits and names no operating system. This replaces the draft test, which expected the old wording plus a mention of Chrome and the computer.
- **Sampling:**
  - the planned values are temperature 0.2 and topK 3;
  - they are clamped to `maxTemperature` and `maxTopK` from `params()`;
  - if `params()` is missing or fails, neither value is set and explanations still work;
  - every explanation session sets both values, clamped;
  - the download session sets both or neither.
- **Model deleted by Chrome:** a fake model goes from downloadable, to available after a download, then back to downloadable. The panel view goes from download button, to Explain buttons, back to download button.
  - Chrome is asked again each time, never remembered.
  - No explanation session opens while the model is gone.
  - The download can be started again.
- **What the panel shows:** a new `aiView(state)` maps each state to one of five views: switch only, notice, download button, progress bar, Explain buttons.
- **Test helper:** the fake model now takes a status that tests can change (`setAvailability`), and an optional `params()`.

**Proposed in PLAN.md for Nikhil's review** (decided while writing the tests, not by Nikhil):
- with no usable `params()`, set neither value;
- the five views;
- when the panel asks Chrome for the status again (each comparison shown, panel visible again, Explain finding the model gone). The re-asking itself is wiring in `sidepanel.ts`, covered by the manual Chrome check, not by a unit test.

**Next:** Nikhil reviews the tests. Then write `sidepanel/ai.ts`.

## 2026-12-08: Phase 4 Stage 2 code started; stopped at a failing test

**Decisions (Nikhil).** Pushed 946f6a6. Approved:
- if Chrome can't report the ranges, set neither `topK` nor `temperature`;
- the five panel views;
- ask Chrome for the status again in the three cases.

The AI label is now "AI-written. It can be wrong. Not investment advice." The exact-text test is updated, and PLAN.md and PRIVACY.md now use it.

**Phase 6 item (added to PLAN.md's Phase 6 list):** re-read Google's Generative AI Prohibited Use Policy before submitting to the Chrome Web Store, because a new version takes effect January 5, 2027.

**Built (not committed):**
- `sidepanel/ai.ts`:
  - the switch;
  - status and view;
  - clamped sampling;
  - the download with progress;
  - answer checks;
  - one conversation per paragraph (a clone of a session holding only the instructions, or a new session when Chrome can't clone);
  - saved explanations.
- The AI wording in `panel-text.ts`.
- **Fixed:** my code bug, not a test change. The instructions said "one or two short sentences", but the test expects the phrase "one or two sentences".
- `npm test`: 638 tests, 637 pass, **1 fail**. `test:phase4`: 4 of 4 pass, including the fake-AI acceptance test.

**What failed:** "all of it is plain English with no advice" (`tests/unit/panel-text-phase4.test.ts`).
- It runs `AI_LABEL` through `assertPlainMessage`, whose advice-word rule bans "invest(ment)".
- Nikhil's new label contains "Not investment advice", so this test can't pass with the required text.
- Not changed: it is waiting for Nikhil's decision.
- The side panel wiring isn't written yet. That comes after the decision.

**Not done yet:** the "in English" check on answers. English is requested (`expectedInputs`/`expectedOutputs` 'en', and English instructions), but answers are not checked for language; no test covers it.

## 2026-12-08: Phase 4 Stage 2, the built-in AI wired into the side panel

**Decisions (Nikhil):**
1. `AI_LABEL` is exempt from the plain-English advice-word rule by its exact text only. The other eight AI messages stay under the rule. A new test checks the exemption is narrow:
   - other messages with "investment" still fail, including near copies of the label;
   - model answers with advice words ("not investment advice", "you should sell the stock", "undervalued") are still rejected.
2. **No "in English" check on answers.** PLAN.md now says English is requested from Chrome but not verified: `expectedInputs` and `expectedOutputs` "en", and English instructions. PRIVACY.md and the README make no such claim. The Phase 6 list notes that the store listing must not claim it either.

**Built:**
- **Side panel:**
  - the switch in the footer;
  - one status area at the top: the notice, the download offer and button, or the progress bar (no percent when Chrome reports a download Redline didn't start);
  - an Explain button in each compared section that has added paragraphs. Its explanations appear under each paragraph, each sentence followed by a "source paragraph" link that scrolls to and highlights the paragraph, then the label.
  - "Redline couldn't explain this paragraph…" for failed or rejected answers; the too-long text for paragraphs over the limit.
  - Explanations stay with their paragraph when "Show unchanged" redraws the list.
  - Every paragraph element has the id `p-<item>-<index>`.
- **When the panel asks Chrome for the status again:**
  1. each comparison shown;
  2. the panel visible again;
  3. an Explain click that finds the model gone.

  It also asks when the panel opens, to draw the switch, and when the switch changes.
- **Switching off** removes explanations on screen and asks Chrome nothing.
- **Settings and saved explanations** use the same IndexedDB as filings (`IndexedDbCache`), opened from the panel page. No new permission; the manifest is unchanged.
- **Panel text added:** `aiDownloadingText(null)`, `AI_DOWNLOAD_BUTTON`, `EXPLAINING_TEXT`.

**Results:**
- `npm test`: 639 tests, 639 pass, 0 fail, 0 TODO.
- `test:phase2` 3/3, `test:phase3` 9/9, `test:phase4` 4/4.
- Typecheck clean. Build OK (`dist/sidepanel/ai.js`).
- `test:live` not rerun: no SEC code changed.

**Not yet verified:** the whole AI flow in Chrome. Nikhil's manual check needs to cover:
- the switch;
- the download and progress;
- explanations, source links and the label;
- the fallback for a rejected answer;
- that answers read as English;
- that the Network tab shows only SEC hosts.

Also to record from Chrome: the sampling ranges `params()` reports, and the values used.

**Next:** Nikhil's manual Chrome check of Stage 2.

## 2026-12-10: Stage 2 real-Chrome findings (Nikhil): first person, a failed long paragraph, a wrong meaning, a slow second click

Nikhil tested AAPL in Chrome: Risk Factors, 19 added paragraphs. In Node, the same compare service fetched the same pair from SEC.gov: Apple FY2026 10-K (0000320193-26-000026, period 2026-09-26) against FY2025 (2025-09-27). 4 SEC requests at 2/s with the project User-Agent. It gives the same 19 added paragraphs.

**1. Company voice ("We compete with other AI companies", "could affect our revenue").**
- **Tests first:**
  - an answer containing the whole words we, our, us, ourselves, I or my (any case) is rejected as `first-person`;
  - words that only contain them still pass ("weigh", "users", "its own");
  - the instructions say to write in the third person about "the company" and never use "we" or "our";
  - a fake-model answer with "our" is rejected, not saved, and the panel shows the fallback;
  - explanations saved under `phase4-1` are not reused.
- **Then the code:** the instructions gained the third-person sentence, the check gained the word list, and `AI_PROMPT_VERSION` is now `phase4-2`. Saved explanations are keyed `explanation:<version>:<SHA-256 of the paragraph text>`, so every phase4-1 explanation is written again.
- **Side effect** (follows from "any case"): an answer that writes "US" for the United States, or "i.e.", is rejected too. Nikhil to decide whether that is acceptable.

**2. The data-center paragraph showed "Redline couldn't explain this paragraph."**
- **Not the length limit.** It is p-1A-31: 2,488 characters and 344 words, tagged AI, Cybersecurity and Supply chain. The limit (`AI_MAX_PARAGRAPH_CHARS`) is 4,000 characters, so it was sent to the model.
- Either the answer was rejected by a check, or the model call threw. The panel shows the same message for both and recorded nothing, so which one cannot be known from that run.
- The paragraph has no numbers, so it was not a new-number rejection. The likely candidates are an answer over 40 words, or two sentences in one item. Unconfirmed.
- The too-long message is unchanged, because the length limit was not the cause.
- **Diagnosis added:** `explainParagraphs` now takes an `onEach` callback, tested first. It reports each paragraph's outcome: saved or sent to the model, the rejection reason, and the time taken. After each Explain click the panel prints one `console.info` line, e.g. `p-1A-31: answer rejected (too-long), 41.3 s`. The next Chrome run will show the reason.

**3. Known limitation: the checks catch numbers, advice, length and voice, not meaning.**
- Evidence: the explanation of the tariff paragraph (p-1A-10) made two errors.
  - It said other countries "responded with tariffs". The paragraph says several countries "have imposed, or threatened to impose, reciprocal tariffs".
  - It tied other countries' tariffs to the company's ability to claim refunds. The paragraph ties refunds to U.S. tariffs: "If tariffs are subsequently rescinded or revoked, the Company may not be able to successfully claim and collect tariff refunds".
- The label "AI-written. It can be wrong. Not investment advice." and the source link are the only defenses. **The prompt is not changed for this** (Nikhil).
- The paper and the store listing should say explanations can misstate the paragraph.

**4. Step 13: a second Explain click took about 2 minutes.** Diagnosis written before any fix.
- **Cache key:** `explanation:<AI_PROMPT_VERSION>:<SHA-256 hex of the paragraph's exact text>`, in the same IndexedDB as filings (`redline` / `responses`).
- **When the save happens:** after each paragraph, as soon as its answer passes the checks, before the next paragraph is sent. Rejected, failed and too-long paragraphs are not saved, so they are tried again on the next click.
- **Tests first** (they use the real `IndexedDbCache` code on a fake IndexedDB):
  - close and reopen the panel, then Explain: zero model calls, and the same text is shown;
  - Explain twice without reopening: zero model calls;
  - after one rejected answer, the second click sends only that paragraph.

  **All three pass on the unchanged code.** A Node reproduction with the same code also showed zero model calls on the second click and after reopening.
- **So the cause is not confirmed.** Nothing in the code path shows a successful explanation being regenerated. What the code does do on the second click:
  - the 18 saved explanations come back from IndexedDB;
  - p-1A-31 has no saved explanation, so it is sent again: the model starts, then the 2,488-character paragraph is sent;
  - the panel shows nothing until every paragraph is done, with the button reading "Explaining…" the whole time.
- **Leading hypothesis (unproven):** the 2 minutes were that one retry, not 19 regenerations.
- **To settle it:**
  - the new console line (it says how many came from saved explanations and how long each took);
  - or DevTools → Application → IndexedDB → redline → responses: 18 keys starting `explanation:phase4-1:` would mean they were saved.
- **No fix applied yet.** If the hypothesis holds, the cause is that the panel waits for retries before showing saved explanations. The fix would be to show each paragraph as soon as it is done, and to say which paragraphs are being tried again. Waiting for Nikhil's go-ahead.

## 2026-12-10: voice rule refined; Explain shows each paragraph as it finishes, with "Try again"

**Decisions (Nikhil).**
1. **Voice rule.** Reject, in any case, the whole words we, our, ours, ourselves, my and me. Reject "us" only in lower case. Reject "I" only as a capital standing alone, not part of "i.e." or an initial. "US" for the United States is accepted.
2. **Item 4.** The leading guess fits Nikhil's timing (one slow retry held back the whole click), so the fix goes ahead.
3. **Item 2** stays open until the next Chrome run shows the console reason. The length message is unchanged.

**Built: voice rule.**
- **Tests first:**
  - rejected: "We…", "our", "us", "I think…", "ours", "me", "MY", "Ourselves", "I believe", "I'm";
  - accepted: "US tariffs…", "The US and China…", "i.e.", "I.e.", "J. I. Smith".
- **Code:** a case-insensitive list, plus `us` matched only in lower case, plus `I` matched only as a capital with no letter, digit or period on either side.
- **Second change, found when the "J. I. Smith" test failed:** the sentence check took "J." as the end of a sentence (`not-one-sentence`). A single capital letter followed by a period is now an initial, not a sentence end. The test was not changed.
- The instructions list the words, and `AI_PROMPT_VERSION` is now `phase4-3`, so explanations saved under phase4-2 are written again.
- **Open:** "Part I" (as in the 10-K's Part I) is a capital I standing alone, so an answer that writes it is rejected.

**Built: item 4.**
- **Tests first** (they failed before the code):
  - (a) an explanation is shown while a later paragraph is still waiting for the model;
  - (b) a rejected or failed paragraph is not sent again by later Explain clicks, including after the panel is reopened (the real `IndexedDbCache` code on a fake IndexedDB). The fallback is shown instead;
  - (c) Explain after a full run asks Chrome nothing: no status check, no session, no prompt. The saved text is shown;
  - (d) Try again sends only its paragraph, and later Explain clicks show it from the saved explanations;
  - Try again rejected a second time keeps the fallback, and Explain still does not send it;
  - the model gone while new paragraphs need it gives "unavailable", and saved explanations are still shown;
  - exact text "Try again".
- **Code:**
  - `explainSection` (an Explain click) shows saved explanations and remembered failures without the model, then sends only paragraphs never tried. Each outcome is shown as soon as it is known.
  - Failures are remembered under `explanation-failed:<version>:<SHA-256>`, in the same IndexedDB.
  - `tryAgain` sends one paragraph.
  - `explainParagraphs` is unchanged: it still sends whatever it is given, so the earlier tests stand.
- **Panel:**
  - explanations appear one by one;
  - failed and rejected paragraphs show the unchanged fallback with a small "Try again" button for that paragraph only;
  - one `console.info` line per paragraph as it finishes (outcome, rejection reason, whether the model was asked, time), plus a total per click;
  - if the model is gone, the panel asks Chrome again, and the Try again button goes back to "Try again".

**Results.**
- `npm test`: 656 tests, 656 pass.
- `test:phase2` 3/3, `test:phase3` 9/9, `test:phase4` 4/4.
- Typecheck clean. Build OK.

**Next.** Nikhil's Chrome run of AAPL Risk Factors:
- explanations appear one by one;
- a second Explain is instant, and its console line says "model not asked" for every paragraph;
- Try again on the data-center paragraph (p-1A-31), whose console line gives the rejection reason, closing item 2;
- no first-person answers.

Not pushed: 163e852, 6c43003 and this commit are waiting for Nikhil.

## 2026-12-24: Stage 2 Chrome run on AAPL; Phase 4 done except one open item

Pushed 163e852, 6c43003 and f97fc6b.

**Chrome run (Nikhil), AAPL, FY2026 10-K against FY2025:**
- **Step 13 resolved.** The second Explain click is instant; it took about 2 minutes on 2026-12-10. The Explain fix (f97fc6b) resolved it.
- **Voice rule working.** Explanations are in the third person.
- **Fallback working.** Failed paragraphs show it, with a "Try again" button.
- **Network.** The service worker's Network tab listed only `company_tickers.json` and `CIK0000320193.json`, both from `sec-client.js`. No 10-K was downloaded again.

**One more wrong meaning.** `p-7-7` only lists products under a date: "Fourth Quarter 2026: •Mac mini and Mac Studio". Its explanation said "This indicates a focus on these products during that period", which the paragraph does not say. This is the known limitation from 2026-12-10 (item 3, the tariff paragraph): the checks don't catch meaning. Nothing was changed for it.

**A short list paragraph showed the fallback.** `p-7-5`, 56 characters: "•MacBook Neo, MacBook Air and MacBook Pro •AirPods Max 2". The reason is pending from the console line.

**Both of these paragraphs are in MD&A (Item 7), not Risk Factors.** Found by running the same comparison in Node (0000320193-26-000026 against 0000320193-25-000079): 4 SEC requests at 2/s with the project User-Agent. Both 10-Ks are now cached in `.cache/filings`.

**Phase 4 is done (Nikhil), except one open item: why `p-1A-31` and `p-7-5` failed.** It is listed in PLAN.md, "Phase 4 status". README status updated.
- `p-1A-31` is the data-center paragraph from 2026-12-10. Its reason has not been reported yet either, and this run's report does not say whether it failed again.
- **To read both reasons:** open the side panel's console and click Explain in each section. Explain prints the saved reason without asking the model, for example `answer rejected (too-long), earlier, model not asked`.
- **Not "Try again" first:** it asks the model again and replaces the saved reason (checked with a fake model).
- If a line says `failed` instead of `answer rejected (...)`, the model call itself stopped with an error, and Redline does not record which one.

**Not in this log yet,** although PLAN.md's Phase 4 sections ask for them:
- a Chrome check on a computer without the built-in AI;
- the ranges `params()` reports in Chrome, and the `topK` and `temperature` actually used.

**Results.** No code changed. `npm test` 656/656, `test:phase2` 3/3, `test:phase3` 9/9, `test:phase4` 4/4. Typecheck clean.

**Next.**
- The console lines for the two failed paragraphs.
- Phase 5 plan (Python pipeline, nightly job, Redline Index site), waiting for Nikhil's approval before any code.
