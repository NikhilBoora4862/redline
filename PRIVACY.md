# Privacy policy

Redline collects no personal data.

- No accounts, no analytics, no tracking, no ads.
- The extension sends requests only to the U.S. Securities and Exchange Commission (sec.gov and data.sec.gov) to download public filings, and to the Redline Index to read this season's change-score percentiles.
- Requests to the SEC carry a User-Agent header with the project's contact email, as the SEC requires. They carry no information about you.
- Downloaded filings and the tickers you look up are stored only in your browser (IndexedDB). They never leave your computer. Removing the extension deletes them.

- Third-party code: the extension includes htmlparser2 (MIT license, by Chris Winberry and Felix Böhm) and the HTML entity decoder from entities (BSD-2-Clause license, by Felix Böhm) to read the text of filings. Both run only inside your browser and make no network requests or data collection of their own. Their license files ship with the extension in `vendor/`.

## Optional explanations from Chrome's built-in AI (in development, not in the extension yet)

A coming version can explain an added paragraph in plain English, only when you click "Explain", using the AI model that Chrome itself runs on your computer (Chrome's Prompt API).

- The paragraph text is processed on your computer and sent nowhere. Chrome's documentation says: "No data is sent to Google or any third party when using the model."
- Chrome, not Redline, downloads the model from Google, once, and only after you click a download button. Redline's own requests still go only to the SEC and the Redline Index.
- Explanations are saved only in your browser (IndexedDB), like filings. You can switch explanations off in the side panel.
- Every explanation is labelled "AI-written. It can be wrong. Not investment advice." and links to the paragraph it explains. It describes the filing; it is never investment advice.
- Google's Generative AI Prohibited Use Policy (https://policies.google.com/terms/generative-ai/use-policy) lists uses Google does not allow with its generative AI. Chrome's built-in AI documentation does not mention or require it, but Redline is built to stay within it: it makes no decisions about people, does not present AI text as expert financial or legal advice, and always says which text was written by AI.

Questions: redlineproject68@gmail.com
