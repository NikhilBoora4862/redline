# Privacy policy

Redline collects no personal data.

- No accounts, no analytics, no tracking, no ads.
- The extension sends requests only to the U.S. Securities and Exchange Commission (sec.gov and data.sec.gov) to download public filings, and to the Redline Index to read this season's change-score percentiles.
- Requests to the SEC carry a User-Agent header with the project's contact email, as the SEC requires. They carry no information about you.
- Downloaded filings and the tickers you look up are stored only in your browser (IndexedDB). They never leave your computer. Removing the extension deletes them.

- Third-party code: the extension includes htmlparser2 (MIT license, by Chris Winberry and Felix Böhm) and the HTML entity decoder from entities (BSD-2-Clause license, by Felix Böhm) to read the text of filings. Both run only inside your browser and make no network requests or data collection of their own. Their license files ship with the extension in `vendor/`.

Questions: redlineproject68@gmail.com
