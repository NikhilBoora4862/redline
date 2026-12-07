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
