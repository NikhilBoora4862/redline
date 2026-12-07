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
