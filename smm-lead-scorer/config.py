"""Central configuration for the SMM lead scorer.

All secrets come from environment variables (see .env.example). Scoring
thresholds live here so you can tune the rubric without touching logic.
"""
from __future__ import annotations

import os
from dataclasses import dataclass

try:
    from dotenv import load_dotenv
    load_dotenv()
except Exception:  # python-dotenv is optional; env vars still work without it
    pass


@dataclass(frozen=True)
class Thresholds:
    # A profile with no post in the last N days is considered "inactive".
    INACTIVE_DAYS: int = 30
    # "posting regularly" = at least this many posts per week (rolling 30 days).
    REGULAR_PER_WEEK: float = 1.0
    # "posting 2+ times/week" for the strong/low-priority bucket.
    ACTIVE_PER_WEEK: float = 2.0
    LOW_FOLLOWERS: int = 500
    HIGH_FOLLOWERS: int = 1000
    # How many recent posts to analyse for cadence / last-post date.
    RECENT_POSTS: int = 12
    # An SMM lead must be an established business — i.e. a good Google rating.
    MIN_SMM_RATING: float = 4.0
    # If True, a business with unknown/low rating is NOT an SMM lead.
    SMM_REQUIRE_RATING: bool = True


@dataclass(frozen=True)
class Settings:
    # Which backend to use for Instagram data: "apify" or "graph".
    provider: str = os.getenv("IG_PROVIDER", "apify")

    # --- Apify ---
    apify_token: str = os.getenv("APIFY_TOKEN", "")
    # Actor that scrapes public IG profiles. Batch-capable via "usernames".
    apify_actor: str = os.getenv("APIFY_ACTOR", "apify/instagram-profile-scraper")

    # --- Instagram Graph API (Business Discovery) ---
    # The IG *Business* account id connected to your Facebook app.
    ig_user_id: str = os.getenv("IG_USER_ID", "")
    graph_token: str = os.getenv("FB_ACCESS_TOKEN", "")
    graph_version: str = os.getenv("GRAPH_VERSION", "v19.0")

    # --- Runtime ---
    max_workers: int = int(os.getenv("MAX_WORKERS", "5"))
    cache_path: str = os.getenv("CACHE_PATH", ".cache/ig_cache.json")
    request_timeout: int = int(os.getenv("REQUEST_TIMEOUT", "20"))
    # Politeness delay (seconds) between website fetches during handle resolution.
    resolve_delay: float = float(os.getenv("RESOLVE_DELAY", "0.5"))


THRESHOLDS = Thresholds()
SETTINGS = Settings()
