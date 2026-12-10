# ZENFREE: Free OpenCode Model Ranking

A static site that collects free OpenCode Zen models every day, compares them with the
Intelligence Index on Artificial Analysis, and shows them as a ranking.

## How it works

- `scripts/sync.mjs` reads `https://opencode.ai/zen/v1/models`, filters to chat/decision
  models with input and output price 0, then matches each `canonical_id` to a model in
  the official free Artificial Analysis API (`GET /api/v2/language/models/free`, header
  `x-api-key`) and reads `evaluations.artificial_analysis_intelligence_index`. The API
  key lives in the `AA_API_KEY` secret (GitHub Actions) or environment variable locally;
  without it the sync refuses to run. Page scraping is deliberately not used: the AA
  Terms of Use prohibit automated scraping and require attribution for API use, which
  this site provides in its footer.
- Results go to `data/data.json` (scored models sorted descending, unrated models below
  them by largest context, plus the delta from the previous snapshot).
- `index.html` + `assets/` only read that JSON. No server, no dependencies.

## Run locally

```bash
npm run sync    # pull fresh data into data/data.json
npm test        # unit tests (slug, free filter, AA parsing, ranking)
npm run serve   # http://localhost:4173
```

You can skip `npm run serve` and use any static server. Opening the file directly
(`file://`) cannot read `data.json` because of browser policy.

## Deploy and daily updates

1. Push this repo to GitHub.
2. Enable GitHub Actions. The `.github/workflows/daily-sync.yml` workflow runs daily at
   17:00 UTC (00:00 Jakarta time), runs sync + tests, then commits `data/data.json` when
   it changes. It can also be run manually from the Actions tab.
3. For hosting, enable GitHub Pages from the same branch (Settings, Pages, deploy from
   branch `main`, root folder), or host this folder on Vercel/Netlify as-is.

## Known limits

- AA serves `intelligenceIndex` per model page. Models without a canonical ID in Zen
  (e.g. Big Pickle) or without an AA page are marked unrated, never given a guessed score.
- Slug matching uses candidates derived from the Zen canonical ID and name. If AA changes
  a slug, that model drops to unrated until the candidates are updated.
- A guardrail protects against API shape or slug changes: if a model that had a score
  yesterday is still in the Zen list but gets no AA score today, the sync exits(1)
  without touching data.json, so the workflow fails instead of committing a silently
  degraded ranking. Models that disappear from Zen entirely do not trigger it.
