# Redline

Redline is a free Chrome extension that shows what changed in a public company's annual report (Form 10-K) since the prior year. It lists new, deleted and reworded paragraphs in Risk Factors, Cybersecurity, Legal Proceedings and MD&A, and gives each section a change score. It comes with **the Redline Index**, a public website with this season's change-score rankings and an original research study on how U.S. companies rewrote their risk disclosures from 2019 to 2026.

Everything runs in your browser. Redline collects no user data and sends requests only to the SEC (sec.gov, data.sec.gov) and the Redline Index. See [PRIVACY.md](PRIVACY.md).

**Not investment advice.** Redline describes changes in public filings. It does not recommend buying, selling or holding any security.

Built with help from Claude Code. The design, testing and research method are documented in [PLAN.md](PLAN.md) and [DEVLOG.md](DEVLOG.md).

## Status

In development. See PLAN.md for the phases. Phase 1 is done: type a ticker and Redline finds the company's two most recent back-to-back yearly reports (10-Ks). Phase 2 is done: the section finder locates Risk Factors, Cybersecurity, Legal Proceedings and MD&A in a 10-K. It is tested against 50 real filings whose section boundaries were checked by hand. Phase 3 is done: the side panel compares the two reports section by section. It lists added, removed, reworded and moved paragraphs with word-level changes and gives each section a change score. Phase 4 is in progress: added paragraphs, and the paragraphs of a section that is new this year, now carry topic tags (AI, tariffs, cybersecurity, litigation, supply chain, interest rates, climate, pandemics) from fixed keyword lists. Optional plain-English explanations of added paragraphs, written on your computer by Chrome's built-in AI, are built and being checked in Chrome.

## Known limitations

- **Companies that replaced an earlier company in SEC filings.** When a business moves under a new parent company, the ticker can move to a new SEC record that has no yearly report yet, while all earlier reports stay under the old record. Example: since July 2026, XOM points to ExxonMobil Holdings Corp, whose first 10-K is not filed yet; Exxon Mobil Corp's earlier 10-Ks are under its old record. Redline explains this instead of comparing, and it can't follow a company across that change yet.
- **Only original 10-Ks are compared.** Amendments (10-K/A) and transition reports (10-KT) are mentioned in a note but not compared.
- **Foreign companies are not covered yet.** Companies that file 20-F or 40-F yearly reports get a message instead of a comparison.
- **Cross-reference layouts.** A few large companies lay out their 10-K as an annual report with a "Form 10-K cross-reference index" instead of "Item 1A"-style headings (in our test set: GE Aerospace and Citigroup). Redline can't find the sections in this layout yet, so it says so instead of comparing. Citigroup's MD&A (Management's Discussion and Analysis) is also split across several page ranges. Reading cross-reference layouts is planned for version 2.
- **A paragraph split into several shows the extra pieces as added.** Redline pairs each paragraph with at most one paragraph from the other year. When a company splits one paragraph into several, the closest piece is paired with last year's paragraph (as reworded) and the other pieces are shown as added, even though their sentences were in last year's report. Example: Apple's FY2024 Risk Factors split the FY2023 paragraph "Many of the Company's operations and facilities..." into three, so "Following any interruption to its business..." appears as added. The same happens with "Changes or additions to the Company's supply chain...", which was moved out of the paragraph "Substantially all of the Company's manufacturing...".
- **Paragraphs written from a shared template can pair with a sibling.** Paragraphs such as per-region sales ("Greater China net sales decreased...", "Japan net sales decreased...") share most of their words. Each region normally pairs with its own paragraph from last year, but when the true counterpart is missing, a sibling region's paragraph can be paired with it and shown as reworded instead of added or removed.
- **Back-to-back years only.** If a company changed its fiscal year or skipped a year, Redline says so instead of comparing reports that cover different periods.

## Third-party code

The extension includes htmlparser2 (MIT license, by Chris Winberry and Felix Böhm) and the HTML entity decoder from entities (BSD-2-Clause license, by Felix Böhm) to read the text of filings. Both run only inside your browser and make no network requests or data collection of their own. Their license files ship with the extension in `vendor/`.

## Development

Requires Node.js 22.18 or later.

```
npm install
npm test             # offline unit tests
npm run test:live    # Phase 1 acceptance test against live SEC data (about 15 seconds)
npm run build        # builds extension/dist
npm run fetch-filings     # downloads the 50 Phase 2 test 10-Ks into .cache/filings (about 230 MB, checksums verified)
npm run draft-boundaries  # drafts expected section boundaries (needs Python 3.12+)
npm run review            # boundary review page at http://127.0.0.1:4173
```

To try it: open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose `extension/dist`.
