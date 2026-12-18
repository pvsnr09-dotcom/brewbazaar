# Phase 8 report: submission

Measured on 2026-12-18 against https://brewbazaar.vercel.app (Vercel `sin1`), from a Windows 11 laptop in India.

## What was done

- **robots.txt** (`src/app/robots.ts`): it allows the shop and disallows `/admin`, `/api`, `/account`, `/cart`, `/checkout`, `/orders` and `/subscribe`.
- **Product page meta description:** made from the product description and cut at a word to 155 characters (`src/lib/meta.ts`, 3 unit tests). On the live tea page it is 128 characters.
- **`.env.example`:** `AI_MODEL="claude-haiku-5-5"`.
- **Session logs** in `logs/`:
  - The 3 Claude Code transcripts for this project (`~/.claude/projects/c--Users-DELL-Desktop-brewbazar/*.jsonl`) were copied to `logs/raw/`, with the running session copied last.
  - `scripts/logs-to-md.ts` converts them to `logs/session-<date>-<n>.md`.
  - `logs/README.md` explains the files.
- **README:**
  - how to try each extra on the live site;
  - status of the gates (AI pending, admin proven by tests, Lighthouse);
  - "How this was built";
  - two stale details fixed: `/subscribe` added to the logged-out redirect list, and the Lighthouse page list corrected.

## Secret check

`npm run logs:secrets -- scan|redact` matches every `.env` value literally, plus these patterns: Postgres URLs with credentials, Neon passwords, `sk-ant-` keys, GitHub tokens, JWTs, Bearer tokens, secret assignments, `bb_session` values, one-time codes, email addresses (test domains excepted) and account ids. It prints counts only.

| Step                                   | Result                                                                                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First scan of `logs/raw/`              | 2,016 matches: account-id 1,575, postgres-url 219, secret-assignment 111, email 72, one-time-code 30, anthropic-key 9. **No literal `.env` value appeared** |
| Redaction                              | all replaced with `[REDACTED-<type>]`, value by value in the `.jsonl` files; every line still parses (5,720 + 181 + 4,687 lines, 0 invalid)                 |
| Markdown, after conversion             | 1 email (from the raw text), redacted                                                                                                                       |
| Re-scan of `logs/raw/` and `logs/*.md` | **0** in every file (re-run after the last copy of the running session)                                                                                     |
| Git history (`git log -p --all`)       | 20 matches, all placeholders: `USER:PASSWORD` in docs (10), the CI dummy `ci:ci` (9), `sk-ant-replace-me` (1). None equals a real `.env` value              |
| `.env` ever tracked                    | never (0 commits); only `.env.example` is in history                                                                                                        |

## Checks

| Check                                                                                                         | Result                                                          |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| lint, typecheck, unit tests, build with a dummy `DATABASE_URL`                                                | pass; unit 447 / 447                                            |
| `/`, `/products`, `/products/darjeeling-first-flush`, `/taste-match`, `/login`, `/robots.txt` without cookies | 200 each                                                        |
| `/admin` without cookies                                                                                      | 307 → `/login?next=%2Fadmin`                                    |
| `/products/does-not-exist`                                                                                    | 404                                                             |
| `tests/e2e/done-when.spec.ts` against the live URL, 1 worker                                                  | **4 / 4**, leftovers all 0                                      |
| GitHub repository visibility                                                                                  | public (GitHub API; `gh` isn't installed)                       |
| CI                                                                                                            | green                                                           |
| Deployed commit = latest `main`                                                                               | yes (see the final commit and deployment in the closing report) |

## Gate

| Gate                                                                   | Result                      |
| ---------------------------------------------------------------------- | --------------------------- |
| README complete; every test-list item marked Pass/Fail from a real run | PASS                        |
| `logs/` checked for secrets and clean                                  | PASS                        |
| CI green; the live URL works in an incognito window                    | PASS (cookie-less requests) |

## Still open

- **AI gates:** pending. No `ANTHROPIC_API_KEY`, so there's no live AI summary or AI taste match; the labelled fallbacks run instead.
- **Lighthouse performance:** FAIL as measured on a slow laptop. An A/B shows no regression, and accessibility is 100 (see phase-7-report.md).
- **The log of the running session** ends at the last copy made before the final commit. Anything after it (the tag push and this closing summary) isn't in `logs/`.
