# Redline: Final Project Plan

Dec 7, 2026 · @Nikhil Boora

## Summary

Redline is still worth building, but only in a sharper form: a free tool **plus** an original research study, launched before the February 2027 annual-report season.

Redline is a Chrome extension that shows what changed in a public company's annual report (Form 10-K) since the prior year: new text, deleted text and reworded sentences, with a change score for each section. The idea rests on a published finding: changes in 10-K wording predict future earnings, returns and even bankruptcies, and investors largely miss them ([Lazy Prices, Journal of Finance 2020](https://www.nber.org/papers/w25084)).

Two review passes found 23 flaws. Five change the project's shape:

1. **A free competitor exists.** Quiver Quantitative already shows risk-factor changes between 10-Ks for free. Redline must compete on depth and research, not on the idea of a diff.
2. **The research study as first designed could not produce a valid result.** It is redesigned around a question free data can answer well.
3. **You cannot sign the Chrome Web Store agreement yourself if you are under 18.** A parent or guardian holds the developer account.
4. **Chrome's built-in AI cannot read a whole section.** AI is limited to explaining the added paragraphs, and the tool works fully without it.
5. **Timing matters.** Large companies file 10-Ks within 60 days of year-end, so most arrive in February and early March. Launch by early February 2027.

This version is ready to build. Export it as Markdown, save it as `PLAN.md` in the repo, and start Claude Code with the Phase 1 prompt in the **Claude Code handoff** section.

## Flaws and fixes

Eight flaws are high severity; every one has a fix that costs $0.

| # | Area | Severity | Flaw | Fix |
| --- | --- | --- | --- | --- |
| 1 | Market | High | A free tool already exists: [Quiver Quantitative's Risk Factors Dashboard](https://www.quiverquant.com/riskfactors/PRTM) marks new risk-factor text in green and changed text in blue. Paid tools ([BamSEC](https://help.bamsec.com/docs/compare-filings), [AlphaSense](https://help.alpha-sense.com/en/articles/5653956-track-changes-between-major-filings-with-blacklining)) do full redlines. | Compete on depth: every key section (not just Risk Factors), deletions shown, a change score ranked against all filers, topic trends, and the research study. |
| 2 | Research | High | Published return patterns shrink after publication: [McLean and Pontiff](https://www.gwern.net/doc/economics/2016-mclean.pdf) found portfolio returns 58% lower post-publication. Lazy Prices came out in 2018–2020. | Do not promise a trading edge. Make the main study descriptive (what companies changed, and when) and test no returns. |
| 3 | Research | High | 150–200 of today's large companies over 5 years is too small and has survivorship bias: companies that failed are no longer in the index, and free prices for delisted stocks are hard to get. | Sample from EDGAR's own filing indexes for each year, which still list companies that later failed, and use outcomes reported to the SEC instead of stock prices. |
| 4 | Research | Medium | Case studies of famous collapses are chosen with hindsight, so they prove nothing. | Write the hypothesis and method down before running anything. Report every result, including nulls. Use case studies only as illustrations. |
| 5 | Data | Medium | Smaller reporting companies may skip risk factors entirely; their Item 1A often just says it is not required ([example](https://www.quiverquant.com/riskfactors/KUSA), [rule summary](https://www.olshanlaw.com/Securities-Law-Blog/Reminders-Proxy-Statement-Anti-Disclosure)). | Detect "not required" language, say so plainly, and fall back to MD&A and Legal Proceedings. |
| 6 | Data | Medium | Matching "last year's report" breaks on amended 10-K/As, fiscal-year changes, mergers and foreign companies that file 20-Fs instead of 10-Ks. | Match on form type plus period of report. Version 1 supports original 10-Ks only and explains any case it skips. |
| 7 | Data | Medium | Routine edits (new dates, updated dollar figures, renumbered items) inflate the change score. | Normalize numbers, dates and item numbers before scoring; score paragraphs, not raw characters. |
| 8 | Technical | High | The SEC blocks undeclared automated requests and caps traffic at 10 requests per second ([SEC fair access](https://www.sec.gov/edgar/searchedgar/accessing-edgar-data.htm)). | Declare a User-Agent with a contact email through a Chrome declarativeNetRequest header rule, rate-limit to 2 requests per second, cache every filing. |
| 9 | Technical | Medium | Injecting highlights into SEC web pages is fragile: page layouts and the inline XBRL viewer differ across filings. | Download the raw filing and render the comparison in Redline's own side panel. On-page highlights wait for version 2. |
| 10 | AI | High | Chrome's built-in AI is desktop-only, needs 22 GB of free storage and skips non-Plus Chromebooks ([Prompt API](https://developer.chrome.com/docs/ai/prompt-api)); its input limit is about 9,216 tokens and can change ([Chrome team](https://groups.google.com/a/chromium.org/g/chrome-ai-dev-preview-discuss/c/IUHkRzyZcOE)). A risk-factor section is far longer. | AI explains only the added paragraphs, in chunks, after checking availability. Keyword-based topic tags work without AI. Every AI sentence links to the filing text it describes. |
| 11 | Users | Medium | School-managed Chromebooks often block extensions and cannot run the built-in AI, so classmates may be unable to install it. | Target personal computers, and publish the study results as a free public website anyone can open. |
| 12 | Legal | High | The Chrome Web Store agreement cannot be accepted by anyone not of legal age to form a binding contract ([developer agreement](https://developer.chrome.com/docs/webstore/terms)). | A parent or guardian registers and pays the $5; you are credited as developer in the listing and on GitHub. |
| 13 | Legal | Low | Change scores could be read as stock tips. | Descriptive language only, no buy/sell signals, a visible "not investment advice" line, and a privacy policy stating no user data is collected. |
| 14 | Credibility | Medium | An AI-assisted build invites the question "did you write this?" | Disclose that Claude Code assisted, keep a dev log, write tests, and be able to explain the paragraph-matching algorithm without notes. |
| 15 | Brand | Low | "Redline" is a common word and likely used by other products. | Search the Chrome Web Store and USPTO trademark records before launch; keep two backup names. |
| 16 | Scope | Medium | The first plan listed 10 features for a solo student on a deadline. | Ship 5 features in version 1; everything else waits for real user feedback. |
| 17 | Data | Medium | The Cybersecurity section (Item 1C) only exists for fiscal years ending on or after December 15, 2023 ([DLA Piper](https://www.dlapiper.com/en/insights/publications/2024/02/updates-to-form-10-k-for-fiscal-year-2023)), so some comparisons have no prior-year version and would score as 100% changed. | Label a section with no prior version "New section" and give it no score. |
| 18 | Product | Medium | Early in filing season only a few 10-Ks are scored, so a "this season" percentile is unstable. | Rank against last full season until 500 filings this season are scored. |
| 19 | Research | Medium | Downloading every 10-K for 7 years is tens of thousands of large files, far beyond a laptop schedule. | Sample 1,000 original 10-Ks per fiscal year at random, about 7,000 filings in total. |
| 20 | Research | Medium | Bankruptcies and restatements are rare, so the secondary test may be too small to show anything. | Add auditor changes (8-K Item 4.01) as a more common outcome, and commit in advance to reporting a null result. |
| 21 | Schedule | High | The first schedule ran the paper into mid-May, but 2027 AP Exams run May 3–7 and May 10–14 ([College Board](https://apcentral.collegeboard.org/courses/exam-dates-and-fees)). | Finish the study by March 31 and the paper by April 30; no project work during exams. |
| 22 | Privacy | Medium | The SEC User-Agent needs a contact email, and every request would carry yours. | Create a project-only address (for example redline.project@…) for the header and the store listing. |
| 23 | Process | High | The plan had no build order, definitions or "done" tests, so Claude Code would have to guess. | The Claude Code handoff section sets exact definitions, a repo layout, six phases with acceptance tests and ground rules. |

## Product scope

Version 1 is five features that work for any large U.S. company's 10-K, with no account and no AI required.

### Version 1 (ships by early February 2027)

| Feature | What the user gets |
| --- | --- |
| Two ways in | Type a ticker in the toolbar popup, or click the Redline button on any 10-K page on SEC.gov |
| Prior-year match | The previous year's original 10-K is found automatically, with a clear message when it can't be |
| Section comparison | Risk Factors, Cybersecurity, Legal Proceedings and MD&A, each showing added, deleted and reworded paragraphs in the side panel |
| Change score with rank | A 0–100 score per section plus its percentile against every 10-K filed this season ("more changed than 91% of filers") |
| Topic tags and explanations | Keyword tags (AI, tariffs, cybersecurity, litigation, supply chain, interest rates, climate) on every added paragraph; plain-English explanations from Chrome's built-in AI where the computer supports it |

### Version 2 (after user feedback)

- Watchlist with an alert when a followed company files
- Five-year timeline of one risk topic
- Side-by-side comparison of two companies
- Highlights drawn directly on the SEC page
- Quarterly reports (10-Qs)
- A shareable image of a comparison for social posts
- Follow in-filing note references (e.g. "See Note 15") for Legal Proceedings
- Cross-reference layouts: read 10-Ks that use a Form 10-K cross-reference index instead of Item headings (GE, Citigroup); v1 flags them

### Out of scope

- Buy or sell signals of any kind
- User accounts, servers that store personal data, paid tiers at launch

### Companion website

A free public site, **the Redline Index**, hosted on GitHub Pages, publishes this season's change-score rankings and the research study. It works on any device, including school Chromebooks, and is the link to share.

## Technical architecture

Every comparison runs inside the user's browser; the only outside pieces are the SEC's free data and a static site that publishes this season's percentiles.

&#91;embedded content: Redline architecture · 6 parts in the browser, 3 free services\]

The service worker downloads both filings from EDGAR and caches them; the comparison engine scores them; the side panel shows results, with the season percentile pulled from the Redline Index.

### Key technical decisions

| Decision | Choice | Reason |
| --- | --- | --- |
| Extension format | Chrome Manifest V3 with a side panel | Current standard; the side panel avoids fragile edits to SEC pages |
| Language | TypeScript | Type checks catch parsing bugs early |
| SEC header | declarativeNetRequest rule setting a User-Agent with a contact email | The SEC blocks undeclared automated requests |
| Permissions | sec.gov, data.sec.gov, the Index site, storage, side panel | Fewer permissions mean fewer warnings at install |
| Paragraph matching | Term-frequency cosine similarity to pair paragraphs, then a word-level diff inside each pair | Handles moved and lightly reworded paragraphs |
| Storage | IndexedDB in the browser | Holds full filings; no server |
| Season percentiles | A Python job on GitHub Actions, run nightly in February and March | Free for public repositories; one table serves every user |
| Testing | A fixed set of 50 real 10-Ks with expected section boundaries | Catches format edge cases before users do |

## Research study

The study asks a question free SEC data can answer for every company, including ones that later failed: **how did U.S. companies rewrite their risk disclosures from 2019 to 2026, and which risks spread fastest?**

### Primary study: descriptive (the main result)

1. **Sample:** a random sample of 1,000 original 10-Ks per fiscal year, 2019–2025, drawn from EDGAR's quarterly form indexes, which still list companies that later stopped filing. About 7,000 filings take a few hours to download at 2 requests per second.
2. **Change score:** year-over-year similarity of each section, using term-frequency similarity as in [Lazy Prices](https://www.nber.org/digest/nov18/are-investors-inattentive-sec-mandated-corporate-reports), after normalizing dates and numbers.
3. **Topic spread:** the share of filers each year whose Risk Factors mention AI, tariffs, cybersecurity, pandemics, interest rates or climate.
4. **Findings to report:** which topics spread fastest, which industries rewrote the most, and how change scores are distributed.

### Secondary study: exploratory, labeled as such

**Question:** do companies with the largest rewrites more often hit trouble in the next 12 months?

- **Outcomes from SEC filings, not stock prices:** a bankruptcy report (8-K Item 1.03), a statement that past financials can no longer be relied on (8-K Item 4.02), or a change of auditor (8-K Item 4.01). All three are in EDGAR for failed companies too, which avoids survivorship bias and paid price data.
- **Comparison:** top 20% of change scores vs. bottom 20%, same year and industry.

### Rules that keep it honest

- Hypotheses and method are committed to the public GitHub repo, with a date, **before** any data is analyzed.
- Every result is reported, including null results.
- No claim of a trading strategy. Returns after publication of a pattern shrink ([McLean and Pontiff](https://www.gwern.net/doc/economics/2016-mclean.pdf)), and this study does not test returns.
- Limits are stated plainly: keyword topics miss synonyms, the outcomes are rare so the secondary test may show nothing, and correlation is not causation.

### Outputs

- An 8–12 page working paper, with Claude assistance disclosed
- The full dataset as a public CSV
- Charts on the Redline Index website

## Schedule

The extension is built in eight weeks, including winter break, and goes public on February 8, 2027; the study finishes by March 31 and the paper by April 30, before AP Exams on May 3–7 and May 10–14. Plan on about 10 hours a week through January (more over winter break) and 5 a week during filing season.

&#91;embedded content: Build and research schedule · Dec 2026 to May 2027\]

Submit to the Chrome Web Store by February 1 so review time does not push launch past the first big wave of filings.

### Milestones

- [ ] Parent or guardian registers the Chrome Web Store account ($5)
- [ ] Name checked in the Chrome Web Store and USPTO records
- [ ] Prior-year match works for 20 test companies
- [ ] Section finder passes all 50 test filings
- [ ] Change score and side panel working end to end
- [ ] Hypotheses and method committed to GitHub
- [ ] Redline Index site live with the nightly job
- [ ] Submitted to the Chrome Web Store
- [ ] Public launch
- [ ] 100 installs
- [ ] Working paper published

## Claude Code handoff

Claude Code builds Redline in six phases; each phase ends only when its acceptance test passes.

### Exact definitions

| Term | Definition (starting values, tuned on the test set) |
| --- | --- |
| Normalized text | *(Updated 2026-12-07.)* Lowercase. Item numbers ("Item 1A", "Items 7 and 7A") removed. Then, in this order: dates become `_date_` (a month name, full or abbreviated, followed by a day, a year or both, such as "September 28, 2024", "Sept. 2024" or "March 25"; or a numeric date such as "9/28/2024". A month name on its own is not a date, so "may" in "the Company may incur" stays a word); dollar amounts become `_money_` ("$391", "$1.2 billion"); percentages become `_pct_` ("5.2%", "12 percent"); every other number becomes `_num_`, including years such as "2024". A possessive "'s" is dropped. The normalized text is the sequence of tokens: runs of letters, digits and underscores. Punctuation is not a token. The placeholders stay as tokens and are counted; they are never dropped. Stop words stay in the normalized text and are removed only when a cosine is computed (see Similarity). No stemming. Page headers, footers and page numbers inside a section are removed when paragraphs are built. |
| Paragraph | A block-level element of the filing; fragments under 40 characters merged into the next paragraph. *(Clarified 2026-12-07.)* The item heading line is not a paragraph. Page numbers, page footers, "Table of Contents" lines and running headers inside a section are removed first (the Section end rule's page-break lines). A fragment under 40 characters with no next paragraph stays as its own paragraph. *(Bullet rule added 2026-12-07.)* A line under 40 characters whose first character is a bullet (•, ●, ○, ◦, ▪, ■, □, ‣, ∙, ➢) joins the previous paragraph, never the next one: if short lines are waiting to be merged, it joins them and they become a paragraph of their own; if nothing comes before it in the section, it starts a paragraph that later short bullets join. Example: Apple FY2024 MD&A "•Apple Watch Series 10; and" and "•AirPods 4." join the iPhone 16 bullet before them, so "Fiscal Period" still heads the next paragraph. Bullet lines of 40 characters or more are paragraphs as before. |
| Paragraph match | Similarity (below) between paragraphs of the two years, paired greedily from the highest score down. *(Clarified 2026-12-07.)* Ties are broken by this year's position, then last year's position. |
| Unchanged | Matched with similarity 0.95 or higher. *(2026-12-07)* Except under the Sentence rule below, which makes such a pair reworded. |
| Reworded | Matched with similarity from 0.50 to 0.95; a word-level diff is shown |
| Added or deleted | No match at 0.50 or higher; added if only in the new year, deleted if only in the old year |
| Stop words | *(Added 2026-12-07.)* Removed before similarity is computed, for both paragraph matching and the section score. The fixed list (114 words): a, an, the, this, that, these, those, and, or, but, if, as, than, then, so, because, while, whether, also, of, to, in, on, at, by, for, from, with, into, onto, upon, about, over, under, between, through, during, before, after, above, below, within, against, among, across, toward, towards, via, per, is, are, was, were, be, been, being, am, has, have, had, having, do, does, did, doing, it, its, itself, they, them, their, theirs, themselves, we, us, our, ours, ourselves, he, him, his, she, her, hers, i, me, my, you, your, yours, which, who, whom, whose, what, where, when, how, why, there, here, such, any, each, other, some, all, both, more, most, same, own, only, very. Negations (no, not, nor, never, none, without, cannot, and the pieces of n't forms such as "isn't" → isn, t) and modal verbs (may, might, can, could, will, would, shall, should, must) are kept because they change meaning; "is not currently subject to" and "is currently subject to" never become identical (tested). "Without" was removed from the list on 2026-12-07 because it is a negation. The extension's list must equal this one (tested). |
| Similarity | *(Added 2026-12-07.)* For two paragraphs or two sections, in this order: (1) **1** if their normalized texts (token sequences, stop words included) are identical, decided before any cosine is computed; (2) **0** if either has no tokens left after stop words are removed, for example "It is what it is." against "It was what it was."; (3) otherwise the cosine of their term-frequency vectors, stop words removed. Rounded to 6 decimal places before it is compared with a threshold or turned into a score. A paragraph pair that is identical after normalization but whose original text differs (for example, only a year or a comma changed) is unchanged and is shown as "only numbers, dates or punctuation changed". *(Added 2026-12-07.)* In the similarity step numbers and dates are not ignored: each becomes its placeholder token (`_num_`, `_money_`, `_pct_`, `_date_`), which is counted like a word, so a changed amount gives the same token and a removed or added amount changes the similarity. In the side panel, only an unchanged paragraph whose original text is exactly the same in both years is folded under "Unchanged". Every unchanged paragraph whose text differs is shown in place with its marker ("Only numbers, dates or punctuation changed", or "Small wording changes" when it is not identical after normalization) and its word diff, so a changed dollar amount never looks like an untouched paragraph. |
| Moved | *(Added 2026-12-07.)* A matched paragraph (unchanged or reworded) is moved when it is not part of the longest run of matched paragraphs that appears in the same order in both years: the longest increasing subsequence of this year's positions, taken in last year's order. If several longest runs exist, the one using the earliest paragraphs of this year's report is kept. A moved paragraph keeps its unchanged or reworded label and is also shown as moved. |
| Sentence | *(Added 2026-12-07.)* A paragraph's original text is split into sentences after ".", "!" or "?" (with any closing quotes or brackets right after it) when whitespace follows, and at every line break. A period does not end a sentence when the word it ends is a single letter (an initial, "S." in "U.S."), is single letters joined by periods ("U.S.", "e.g.", "N.A.", "L.P."), or is one of these abbreviations, matched with capitals as written: Inc., Corp., Co., Ltd., No., Nos., Mr., Mrs., Ms., Dr., St., Jr., Sr., vs., Sec., Jan., Feb., Mar., Apr., Jun., Jul., Aug., Sep., Sept., Oct., Nov., Dec. A period between digits ("3.5", "$1.2 billion") is not followed by whitespace, so it never splits; a number at the end of a sentence ("was 1.5.") does end it. Known limit: a real sentence ending in "U.S." is joined to the next one. |
| Sentence rule | *(Added 2026-12-07.)* A matched pair at 0.95 or higher whose normalized texts are not identical is reworded, regardless of its paragraph similarity, when either version has a sentence of at least 8 tokens of normalized text (stop words included) with no counterpart in the other version. A counterpart is a sentence of the other version with similarity (as defined above) of at least 0.50. The rule only changes the label of a pair already matched; it does not change which paragraphs are paired, the similarity shown, or the section score. Pairs identical after normalization stay unchanged. |
| Section change score | 100 × (1 − similarity of the two sections' normalized texts), rounded half up to a whole number. *(Rounding and worked examples added 2026-12-07.)* Computed from the 6-decimal similarity in whole millionths, so no floating-point error can move a half. "Half up" means 12.5 becomes 13; Python's `round()` would give 12, so the research pipeline must not use it. Worked examples: (1) the same text both years: similarity 1, score **0**; (2) "supply risk" vs "tariff exposure": no shared tokens, similarity 0, score **100**; (3) "risk risk supply" vs "risk supply supply": (2+2)/(√5·√5) = 0.8, score **20**; (4) "alpha bravo charlie delta echo foxtrot golf hotel" vs "alpha bravo charlie delta echo foxtrot golf india": 7/8 = 0.875, 12.5, score **13**; (5) "Revenue grew 5% to $383 billion in 2023." vs "Revenue grew 7% to $391 billion in 2024.": identical after normalization, score **0**. |
| Change score display | *(Added 2026-12-07.)* The side panel shows the score as "Change score: N out of 100". When the score rounds to 0 but the two sections' normalized texts are not identical (similarity below 1), it shows "under 1 out of 100" instead of 0. Next to the score it always shows the paragraph counts, zeros included: added, removed, reworded and moved (and unchanged). The score definition itself is unchanged. The score text always ends: "The score measures how much the wording changed, not how important the change is. Compare the counts below." *(Added 2026-12-07.)* |
| Season percentile | Rank against all 10-Ks scored this filing season; until 500 are scored, rank against last full season |
| New section | A section with no prior-year version; shown as "New section", no score. *(Rules for one missing year added 2026-12-07.)* Per section, using this year's and last year's status (present, not required, pointer-only, absent): (a) this year absent: "required but missing" if Item 1C was required for this year; otherwise "not in this year's report" if last year was present or pointer-only; otherwise "absent". (b) this year not required: "not in this year's report" if last year was present or pointer-only; otherwise "not required". (c) this year pointer-only: "pointer-only", whatever last year was. (d) this year present: "compared" (scored) if last year was present; "pointer-only" if last year was pointer-only; "New section" if last year was absent or not required. If either filing is flagged (cross-reference layout), the whole comparison is flagged and no section is shown. Only "compared" gets a score. |
| Pointer-only section | *(Added 2026-12-07.)* A section whose text under its item heading only points elsewhere instead of giving the content, for example "Refer to pages 6 through 42 of the Annual Report to Stockholders, which are incorporated herein by reference" or "Refer to Note 15 – Contingencies". Its expected boundary is that pointer text, marked `pointer`; the section finder counts as exact when it returns the pointer text with the mark. The side panel tells the user in plain English that this section's content is elsewhere (for example in an annual report exhibit or another part of the filing) and that Redline v1 doesn't read exhibits. No change score, like "New section". The research pipeline excludes pointer-only sections from the study. |
| Section end | *(Added 2026-12-07.)* A section ends at its last content line, excluding trailing page numbers ("33", "44.", "K-29"), page footers ("2024 FORM 10-K 33"), "Table of Contents" lines, running headers (a short line printed on many pages, such as the company name, or a title line after a page number) and separator lines (a row of underscores or dashes). The section finder applies this rule; expected boundaries are never hand-patched to work around it. Tested by `tests/unit/section-end.test.ts`. |
| Topic tag | A keyword list per topic in `topics.json`, matched on whole words. *(Rules added 2026-12-08.)* Eight topics, in this order: AI, Tariffs, Cybersecurity, Litigation, Supply chain, Interest rates, Climate, Pandemics (one list shared by the side panel and the Phase 5 study). Only **added** paragraphs (decision 3) and the paragraphs of a **New section** (Nikhil, 2026-12-08; for example a first Item 1C) are tagged. A tagged paragraph is marked `inNewSection` (true for a New section's paragraphs, false for added ones), so the study can separate them. Matching, on the paragraph's original text: (1) whole words: the characters just before and after a match are not letters or digits, so "AI-enabled" and "AI’s" match "AI", but "Cybertruck" does not match "cyber" and "COVID19" does not match "covid"; (2) any case, except a keyword written entirely in capitals ("AI", "GHG", "COVID-19"), which matches only in capitals; (3) a run of spaces, line breaks or hyphens between words matches any other such run ("supply chain" = "supply-chain"); curly and straight apostrophes are the same; (4) no stemming: plurals and other forms are listed separately; (5) a match inside a phrase on the topic's exclude list ("business climate") does not count. Each tag shows the keyword of the earliest match in the paragraph (the longest one at the same place), for example "AI · matched "generative AI"". The keyword lists in `tests/fixtures/phase4/topics-approved.json` were approved by Nikhil on 2026-12-08 as drafted, plus a mechanical audit adding the missing singular or plural of every countable keyword (11 keywords). They are **frozen**: `extension/src/engine/topics.json` must equal them (tested) and they are not changed without asking Nikhil. The expected tags of 60 hand-labelled added paragraphs (`tests/fixtures/phase4/topic-labels.json`) were written before any matching code or keyword list. Known disagreements are listed in that file (R3, R5, R26, P3); the test passes only when exactly those cases disagree, and the paper reports how many of the 60 agreed and which did not. Any other disagreement, or a listed case that starts agreeing, stops the work and goes to Nikhil; labels, keywords and the list are never changed to make the test pass. |

### Repo layout

```
redline/
  PLAN.md            this document, exported as Markdown
  DEVLOG.md          one entry per work session
  PRIVACY.md         no data collected; requests go only to the SEC and the Index
  extension/         Manifest V3 extension (TypeScript)
    src/background/  fetching, prior-year match, rate limiter, cache
    src/engine/      section finder, matcher, scores, topic tags
    src/sidepanel/   results view
    src/popup/       ticker entry
    rules/           declarativeNetRequest header rule for sec.gov
  tests/fixtures/    50 real 10-Ks + expected section boundaries
  pipeline/          Python: sample, download, score, write CSV and percentiles
  site/              Redline Index (GitHub Pages)
  research/          HYPOTHESES.md, analysis notebooks, paper
  .github/workflows/ nightly scoring job
```

### Phases and acceptance tests

| Phase | Build | Done when |
| --- | --- | --- |
| 1 | Extension skeleton, ticker-to-CIK lookup from the SEC's ticker file, filing history from data.sec.gov, prior-year 10-K match, header rule, 2-per-second rate limiter, cache | 20 test tickers return the correct filing pair, including one smaller reporting company, one company with a 10-K/A and one 20-F filer that gets a clear message |
| 2 | Section finder for Items 1A, 1C, 3 and 7 | 48 of 50 fixtures match expected boundaries exactly; the other 2 are flagged, not wrong |
| 3 | Matcher, change scores, side panel | Unit tests pass for moved, reworded, added and deleted paragraphs; a cached comparison renders in under 5 seconds on a typical laptop |
| 4 | Topic tags, Gemini Nano explanations *(Done 2026-12-24, except one open item: see "Phase 4 status" below.)* | Everything works with AI turned off; every AI sentence links to its source paragraph |
| 5 | Python pipeline, nightly job, Redline Index site | The nightly job writes `percentiles.json`; the site and the extension both read it |
| 6 | Store listing, privacy policy, demo video | Submitted to the Chrome Web Store by February 1 |

### Phase 4 decisions (approved 2026-12-08)

- **Explanations** use Chrome's Prompt API, run only when the user clicks "Explain the N added paragraphs" in a section, and explain **added paragraphs only** (not the paragraphs of a New section, which get topic tags but no explanations; Nikhil, 2026-12-08), one paragraph per conversation, so every sentence comes from one known paragraph and links to it ("source paragraph").
- **Answer checks.** An answer is shown only if it is 1 or 2 sentences, at most 40 words, has no phrase from the advice list (buy or sell the stock, good investment, you should, recommend, price target, bullish, bearish, undervalued, overvalued, outperform, underperform and others), and has no number that isn't in the paragraph. A rejected answer is never shown or saved. Paragraphs longer than a fixed limit are not sent. **English is requested, not verified** *(Nikhil, 2026-12-08)*: Redline asks Chrome for English (`expectedInputs` and `expectedOutputs` with language "en", and instructions written in English), but does not check that an answer is in English. PRIVACY.md, the README and the store listing must never say that answers are checked or guaranteed to be in English.
- **Label** under every explanation *(changed by Nikhil, 2026-12-08)*: "AI-written. It can be wrong. Not investment advice."
- **Switch:** "Explanations from Chrome's built-in AI: On/Off" in the panel footer, saved in IndexedDB (no new permission), on by default (nothing runs without a click).
- **Download:** if Chrome reports the model as downloadable, the panel offers a button that says Chrome downloads it from Google, one time, several GB. Redline never starts the download on its own. Redline's own requests still go only to the SEC hosts.
- **Saved explanations** are keyed by prompt version and the paragraph text, so a paragraph is explained once.
- **When the built-in AI is unavailable**, everything else in the panel is the same (paragraphs, word diffs, topic tags, scores, counts). One notice at the top, once. *(Wording changed by Nikhil, 2026-12-08.)* It reads exactly: "The built-in AI isn't available on this computer. It needs a recent Chrome and enough free space and memory. Redline works fully without it." The same wording is used whether Chrome reports the model unavailable or the browser has no built-in AI at all; it never names a Chrome version or operating system, because the cause can be disk space, hardware or policy. No Explain buttons. While downloading: a progress bar. Switched off: only the switch. A failed or rejected answer: "Redline couldn't explain this paragraph. The paragraph itself is shown above."
- **PRIVACY.md** gets a line when explanations ship: the paragraph text is processed on this computer by Chrome's built-in AI and sent nowhere.
- **Acceptance** (`npm run test:phase4`): with AI off, the results for all 14 same-company test pairs equal Phase 3's once tags are removed, and only added paragraphs and New-section paragraphs carry tags; with a fake built-in AI, every sentence links to an existing paragraph of its section; the 60 labelled paragraphs match. Plus a manual Chrome check on a computer with the built-in AI and one without.

### Phase 4 Stage 2 decisions (Nikhil, 2026-12-08)

Phase 4 is built in two stages. Stage 1 (topic tags, no AI) is done (commit 275202e). **Stage 2 (the built-in AI) does not start, and `extension/dist` is not rebuilt, until Nikhil reports the result of his manual Chrome check of Stage 1.**

- **Prompt API facts** (developer.chrome.com, pages updated October 21, 2026): available to extensions from Chrome 138; no manifest permission is named, and the expired `aiLanguageModelOriginTrial` permission must not be used; it runs only in top-level windows and same-origin iframes, not workers, so the AI code runs in the side panel page (`sidepanel/ai.ts`), never in the service worker; `create()` needs a user gesture while the model is downloadable or downloading (the download button is a click); input limits are `contextWindow` and `contextUsage`; structured output via `responseConstraint`; English is requested in `expectedInputs` and `expectedOutputs`.
- **Sampling:** set **both** `topK` and `temperature` (extensions must set both or neither). Read the allowed ranges from `LanguageModel.params()` (`defaultTopK`, `maxTopK`, `defaultTemperature`, `maxTemperature`) and clamp to them. Use a **low temperature**. Planned values: temperature 0.2 and topK 3, each clamped to the allowed range (temperature to 0 through `maxTemperature`, topK to 1 through `maxTopK`). The values actually used, and the ranges Chrome reports, are recorded in DEVLOG. Tested with a fake `params()`. *(Approved by Nikhil, 2026-12-08:)* if `params()` is missing or fails, neither value is set (Chrome's defaults), because the planned values can't be checked against the allowed ranges and an out-of-range value would make every session fail. The download session also sets both or neither.
- **Unavailable wording:** as in "When the built-in AI is unavailable" above. The Stage 2 panel-text tests change to this exact text for both the unavailable and no-built-in-AI states (the earlier draft test expected the old wording and a mention of Chrome and the computer; Nikhil replaced that wording before any code used it).
- **What the panel shows** *(approved by Nikhil, 2026-12-08)*, one of five views: switched off → only the switch; no built-in AI, or unavailable → the one notice; downloadable → the download button; downloading → the progress bar; available → the Explain buttons. The panel asks Chrome for the status again (never reusing an earlier answer) each time it shows a comparison, when the panel becomes visible again, and when an Explain click finds the model gone.
- **Model deleted by Chrome:** Chrome removes the model when free space falls below 10 GB (and, from Chrome 160, after 45 days unused). Test required: if the model's status goes back to "downloadable" after it was available, the panel's download button comes back (and no Explain button is offered until the model is available again).
- **Google's Generative AI Prohibited Uses Policy:** looked up at the start of Stage 2, before any AI code; what it says, and whether it applies to Redline, is recorded in DEVLOG and in PRIVACY.md.
- **PRIVACY.md** also gets, when explanations ship: the paragraph text is processed on this computer by Chrome's built-in AI and sent nowhere ("No data is sent to Google or any third party when using the model", per Chrome's documentation); Chrome itself downloads the model from Google once.

### Phase 4 status (Nikhil, 2026-12-24)

**Done, except one open item: the failure reasons for two Apple paragraphs** (FY2026 10-K against FY2025). Each was reported showing "Redline couldn't explain this paragraph", and it is not known yet why:

- `p-1A-31`, Risk Factors: the data-center paragraph, 2,488 characters (reported 2026-12-10).
- `p-7-5`, MD&A: the product list "•MacBook Neo, MacBook Air and MacBook Pro •AirPods Max 2", 56 characters (reported 2026-12-24).

When an answer was rejected, the side panel's console line for that paragraph says why. The item closes when both reasons are in DEVLOG.

### Phase 6 polish list

Small changes noted during earlier phases, to be done in Phase 6. Not built yet.

- *(Added 2026-12-08.)* **Shorter score text.** In the side panel only "Change score: N out of 100" is bold; today the whole score paragraph is bold. The explanation after it appears once and is shorter; today it explains what the score measures twice ("This measures how much the wording changed since last year..." and "The score measures how much the wording changed, not how important the change is..."). The "under 1" rule and the point that the score measures wording, not importance, stay. The "Change score display" definition above and its tests change first.
- Before submitting to the Chrome Web Store: re-read Google's Generative AI Prohibited Use Policy, because a new version takes effect January 5, 2027 (Nikhil, 2026-12-08).
- Store listing text: must not claim that explanations are checked to be in English (they are only requested in English; Nikhil, 2026-12-08).

### Ground rules for Claude Code

- Plan before coding each phase, and write engine tests before engine code.
- Network requests go only to sec.gov, data.sec.gov and the Redline Index; no analytics, no other servers.
- The User-Agent uses the project-only email, never a personal one.
- Ask before adding any dependency; prefer small, well-known libraries.
- Never word output as investment advice.
- Add a DEVLOG.md entry at the end of every session.

### First prompt (Phase 1)

```
Read PLAN.md in full. We are building Phase 1 of Redline only.
Before writing code, propose the Phase 1 file structure, the manifest permissions,
and how you will test the prior-year match. Wait for my approval.
Then build Phase 1 and stop when its acceptance test in PLAN.md passes.
```

## Launch and users

Launch in the first week of February 2027 and post weekly through March, when most large companies file.

Large accelerated filers must file their 10-K within 60 days of fiscal year-end, accelerated filers within 75 days, and all others within 90 days ([17 CFR 249.310](https://www.ecfr.gov/current/title-17/chapter-II/part-249/subpart-D/section-249.310)). For the many companies whose year ends December 31, that puts filing season in February and March.

### Weekly content during filing season

Each week, post "This week's biggest rewrites": the five companies with the highest change scores and one plain-English example of a new risk. Each post links to the Redline Index and the extension.

### Channels

| Channel | Action |
| --- | --- |
| Chrome Web Store | Listing with a 30-second demo video and three screenshots |
| Reddit | Weekly posts in r/SecurityAnalysis and r/ValueInvesting, following each subreddit's self-promotion rules |
| College investment clubs | A short email offering a free tool, sent to clubs at schools you are applying to |
| LinkedIn | Launch post, then one post per notable finding |
| Product Hunt | One launch day after the first 50 installs |

### Targets by March 31, 2027

- 100 Chrome Web Store installs
- 10 short user conversations, with notes kept in the repo
- A bug list from real filings, each fixed or documented

## On the application

The project reads as tool, research and users together; the numbers in brackets are filled in only with real results.

**Activities list (under 150 characters):**

> Founder, Redline: free extension tracking 10-K changes; studied \[N\] filings 2019–26; \[X\] users

**Resume line:**

> Built Redline, a free Chrome extension and public index that track year-over-year changes in SEC annual reports, inspired by "Lazy Prices" (Journal of Finance, 2020). Analyzed \[N\] 10-K filings from 2019–2026 and found \[main finding\]. \[X\] installs.

### Interview talking points

1. **Why:** a published paper found investors miss changes in annual reports, and the tools that show them cost professionals hundreds of dollars a year.
2. **The hard part:** matching paragraphs that moved or were lightly reworded, and finding the same section in differently formatted filings.
3. **What went wrong:** the first research design had survivorship bias and a likely-decayed trading signal, so the study was redesigned before any data was run.
4. **Honesty about tools:** Claude Code assisted with the build; you designed the method, tested it on real filings and can explain every part.

## Sources

- [Lazy Prices, NBER working paper](https://www.nber.org/papers/w25084) and [NBER Digest summary](https://www.nber.org/digest/nov18/are-investors-inattentive-sec-mandated-corporate-reports)
- [McLean and Pontiff, Does Academic Research Destroy Stock Return Predictability?](https://www.gwern.net/doc/economics/2016-mclean.pdf)
- [Quiver Quantitative Risk Factors Dashboard](https://www.quiverquant.com/riskfactors/PRTM)
- [BamSEC: Compare Filings](https://help.bamsec.com/docs/compare-filings)
- [AlphaSense: Blacklining](https://help.alpha-sense.com/en/articles/5653956-track-changes-between-major-filings-with-blacklining)
- [SEC: Accessing EDGAR Data](https://www.sec.gov/edgar/searchedgar/accessing-edgar-data.htm)
- [17 CFR 249.310, Form 10-K deadlines](https://www.ecfr.gov/current/title-17/chapter-II/part-249/subpart-D/section-249.310)
- [Olshan: smaller reporting company disclosure relief](https://www.olshanlaw.com/Securities-Law-Blog/Reminders-Proxy-Statement-Anti-Disclosure)
- [Chrome: The Prompt API](https://developer.chrome.com/docs/ai/prompt-api)
- [Chrome AI developer forum: input quota](https://groups.google.com/a/chromium.org/g/chrome-ai-dev-preview-discuss/c/IUHkRzyZcOE)
- [Chrome: declarativeNetRequest](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest)
- [Chrome Web Store Developer Agreement](https://developer.chrome.com/docs/webstore/terms)

* [DLA Piper: Item 1C cybersecurity disclosure in fiscal 2023 10-Ks](https://www.dlapiper.com/en/insights/publications/2024/02/updates-to-form-10-k-for-fiscal-year-2023)
* [College Board: 2027 AP Exam dates](https://apcentral.collegeboard.org/courses/exam-dates-and-fees)
* [SEC: EDGAR APIs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)
