# SMM Lead Scorer

Takes your Google-Maps scraper output (CSV), finds each business's Instagram,
scores how good a prospect they are, segments them into **Web design / Social
media management / Both**, and exports a ranked CSV — fully automated.

```
Google Maps CSV ─▶ resolve IG handle ─▶ fetch IG data ─▶ score ─▶ segment ─▶ CSV
                     (website/search)     (Apify | Graph)
```

## Project structure

```
smm-lead-scorer/
├── main.py              # CLI entry point
├── pipeline.py          # orchestration: read → resolve → fetch → score → export (+ cache)
├── config.py            # env-driven settings + tunable scoring thresholds
├── models.py            # Business, InstagramData, ScoredLead + timestamp parsing
├── handle_resolver.py   # find the IG handle (CSV column → website → search)
├── scoring.py           # scoring rubric + segmentation (documented precedence)
├── instagram/
│   ├── base.py          # provider interface
│   ├── apify_provider.py    # Apify actor backend (any public profile)
│   └── graph_provider.py    # Instagram Graph API — Business Discovery (official)
├── requirements.txt
├── .env.example
└── sample_input.csv
```

## Setup

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env         # then fill in your keys
```

## Run

```bash
# Apify backend (default)
python main.py --input sample_input.csv --output leads_scored.csv

# Official Graph API backend, only export strong prospects
python main.py -i maps.csv -o out.csv --provider graph --min-score 6
```

Output columns: `Business Name | Phone | Website | Instagram | Followers | Last Post | Score | Category`, sorted by score.

## Instagram backends

### Option A — Apify (works on any public profile)
1. Create an Apify account → copy your API token from **Settings → Integrations**.
2. Put it in `.env` as `APIFY_TOKEN`. Default actor: `apify/instagram-profile-scraper`.
3. The provider batches usernames into one actor run (cheaper) and reads
   `followersCount`, `postsCount`, and `latestPosts[].timestamp` to derive the
   last-post date and weekly cadence.

> **Compliance:** scraping Instagram breaks Instagram's Terms of Service; Apify
> operates in that gray area and the responsibility is yours. Keep volumes
> modest and only store what you need — follower counts / post dates tied to
> named people are personal data under GDPR.

### Option B — Instagram Graph API (Business Discovery, official)
Set `IG_PROVIDER=graph` plus `IG_USER_ID` and `FB_ACCESS_TOKEN`.

- Requires a Facebook app + an Instagram **Business/Creator** account connected
  to it (that account's id is `IG_USER_ID`) and a long-lived token.
- **Business Discovery only returns public business/creator accounts.** Personal
  and private accounts error out and are treated as "no data".
- Returns `followers_count`, `media_count`, and recent `media[].timestamp`.

## Handle resolution (the fuzzy part)

Google Maps doesn't give the IG handle, so we discover it in this order:
1. An `instagram` column in your input CSV (most reliable — add it if you can).
2. A link to `instagram.com/...` scraped from the business's website.
3. Optional web-search fallback via an Apify Google-search actor
   (`use_search=True`, off by default).

Always spot-check matches before outreach — this step is inherently best-effort.

## Scoring rubric

Higher score = better prospect. Rules are evaluated in a fixed precedence
(first match wins); tune thresholds in `config.py` or reorder in `scoring.py`.

| Situation | Score |
|---|---|
| Instagram inactive (>30d) **and no website** | 9 |
| No website + active Instagram | 8 |
| No Instagram at all | 8 |
| `<500` followers + posting regularly | 7 |
| Has website + Instagram inactive | 6 |
| `>1000` followers + posting 2+/week | 3 |
| otherwise | 5 |

## Segments

- **Web design** — score 7–10 and no website
- **Social media management** — score 6–9 and has an inactive Instagram
- **Both services** — no website **and** inactive Instagram, score 8–10
- Precedence for the single `Category` column: Both → Web design → SMM → Low priority

## Notes

- **Caching:** results are cached in `.cache/ig_cache.json` keyed by handle, so
  re-runs don't re-bill the API. Use `--no-cache` to force fresh fetches.
- **Concurrency:** website handle-resolution runs in a thread pool (`MAX_WORKERS`).
- The exported CSV imports straight into the LeadFlow app (Import tab).
