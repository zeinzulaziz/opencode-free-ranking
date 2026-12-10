# ZENFREE: Free OpenCode Model Ranking

A static site that collects free OpenCode Zen and OpenRouter models every day, compares them with the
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
- Free OpenRouter models are fetched the same way from the public
  `https://openrouter.ai/api/v1/models` endpoint (ids ending in `:free` with
  prompt and completion price 0 and text output). They are listed as separate
  rows per provider, so the same underlying model can appear once for Zen and
  once for OpenRouter, with a provider filter on the page. Ranks are computed
  per provider.
- Results go to `data/data.json` (scored models sorted descending, unrated models below
  them by largest context, plus the delta from the previous snapshot).
- The same sync then builds `index.html`: one self-contained file with the CSS, the data,
  and the client script inlined. A visit is a single request, so the table no longer waits
  on a chain of HTML → JS → JSON. Sources live in `index.template.html`,
  `assets/styles.css`, and `assets/app.js`; only the generated `index.html` is served.
  No server, no dependencies.

## Data sources, attribution, and terms

### Artificial Analysis scores

- Scores are obtained only through the official free Artificial Analysis API
  (`GET /api/v2/language/models/free`) using the operator's own `AA_API_KEY`.
  The key is stored only as a GitHub Actions secret or a local environment
  variable. Never commit it, publish it, or share it with third parties.
- **Source: [Artificial Analysis (artificialanalysis.ai)](https://artificialanalysis.ai/)**
- Rankings, ordering, and score deltas shown by ZENFREE are derived by this project
  and are based on data from Artificial Analysis. They do not represent the views
  of, or endorsement, validation, or approval by, Artificial Analysis.
- Artificial Analysis data remains the property of Artificial Analysis. Use is
  governed by the [Artificial Analysis Terms of Use](https://artificialanalysis.ai/docs/legal/Terms-of-Use.pdf)
  and the [Data Platform Terms](https://artificialanalysiscdn.com/legal/ProDataPlatformTerms.pdf).
  Those terms limit free-tier use, require attribution, and require prior written
  consent for certain third-party benchmarking, ranking, comparison, or
  model-selection uses, including restrictions on structured, tabular, or
  machine-readable reproduction. Nothing in this README grants rights in AA data.
  Before publishing AA-derived rankings, an operator must confirm that the intended
  use fits the applicable subscription tier or obtain written permission or another
  appropriate agreement from Artificial Analysis. If permission is unavailable or
  Artificial Analysis objects, the AA-derived display and sync should be suspended.

### OpenCode Zen and OpenRouter model metadata

- Model listings, prices, canonical IDs, context sizes, and related metadata are read
  from the public OpenCode Zen models endpoint and the public OpenRouter models endpoint. Model and provider names and
  trademarks belong to their respective owners.
- ZENFREE is not affiliated with or endorsed by OpenCode. Deployers are responsible
  for complying with the [OpenCode Terms of Service](https://opencode.ai/legal/terms-of-service)
  and any other applicable terms for the sources they use.

### Purpose, warranty, and rights-holder contact

- ZENFREE is a free, noncommercial information project. That statement is
  descriptive only; it is not a license and does not by itself grant permission to
  reuse third-party data.
- Scores and model metadata may be delayed, rounded, incomplete, or changed by
  their sources. No warranty is made about accuracy or completeness. Check the
  original sources before making decisions.
- Rights holders who believe content here infringes their rights, or who object to
  an AA-derived display, can open an issue at
  https://github.com/zeinzulaziz/opencode-free-ranking/issues. The maintainer will
  review the notice promptly and remove or suspend disputed content while it is
  resolved.

## Run locally

```bash
export AA_API_KEY="your-free-aa-api-key"  # keep secret; never commit it
npm run sync    # pull fresh data into data/data.json, then rebuild index.html
npm run build   # rebuild index.html only (after editing the template, CSS, or JS)
npm test        # unit tests (slug, free filter, AA API matching, ranking, build)
npm run serve   # build, then serve http://localhost:4173
```

Edit `index.template.html`, `assets/styles.css`, and `assets/app.js`. `index.html` is
generated: `npm run build` overwrites it, so anything typed there directly is lost.
The built page also works when opened straight from disk (`file://`), because the data
travels inside the file.

## Deploy and daily updates

1. Push this repo to GitHub.
2. Enable GitHub Actions. The `.github/workflows/daily-sync.yml` workflow runs daily at
   17:00 UTC (00:00 Jakarta time), runs sync + tests, then commits `data/data.json` and the
   rebuilt `index.html` when they change. It can also be run manually from the Actions tab.
3. For hosting, enable GitHub Pages from the same branch (Settings, Pages, deploy from
   branch `main`, root folder), or host this folder on Vercel/Netlify as-is.

## Known limits

- The free AA API returns rounded headline Intelligence Index values and may omit
  some models. Models without a canonical ID in their provider listing (e.g. Big Pickle) or without a
  matching AA API record are marked unrated, never given a guessed score.
- Slug matching uses candidates derived from the provider canonical ID and name. If AA changes
  a slug, that model drops to unrated until the candidates are updated.
- A guardrail protects against API shape or slug changes: if a model that had a score
  yesterday is still listed by its provider but gets no AA score today, the sync exits(1)
  without touching data.json, so the workflow fails instead of committing a silently
  degraded ranking. Models that disappear from a provider entirely do not trigger it.
