# Redline: rules for Claude Code

- PLAN.md is the source of truth. Build only the current phase.
- Plan first and wait for my approval before writing code.
- Write engine tests before engine code.
- Network requests only to sec.gov, data.sec.gov and the Redline Index. No analytics.
- SEC User-Agent: "Redline research redlineproject68@gmail.com" (project email only, never a personal one).
- Rate limit SEC requests to 2 per second. Cache every filing.
- Ask before adding any dependency.
- Never word output as investment advice.
- Git commits: plain messages. NO "Co-Authored-By" or "Claude-Session" lines.
- At the end of every session, append a DEVLOG.md entry: date, what was built, what broke, what's next.
