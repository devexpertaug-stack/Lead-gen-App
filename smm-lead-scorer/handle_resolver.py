"""Resolve a business's Instagram handle.

Google Maps data doesn't include the IG handle, so we discover it. Order of
preference (most reliable first):
  1. An `instagram` column already present in the input CSV.
  2. A link to instagram.com found on the business's own website.
  3. (Optional) A web search fallback via an Apify Google-search actor.

Handle resolution is the fuzziest step in the whole pipeline — treat matches
as best-effort and spot-check before outreach.
"""
from __future__ import annotations

import re
import time
from concurrent.futures import ThreadPoolExecutor
from typing import List, Optional

from models import Business

# Matches instagram.com/<handle> (ignores share/explore/p/reel/stories paths).
_IG_RE = re.compile(
    r"(?:instagram\.com|instagr\.am)/(?!p/|reel/|reels/|explore/|stories/|share/|accounts/)"
    r"([A-Za-z0-9_.]{1,30})",
    re.IGNORECASE,
)
_BAD_HANDLES = {"p", "reel", "reels", "explore", "stories", "share", "accounts", "about"}


def handle_from_text(text: str) -> Optional[str]:
    if not text:
        return None
    m = _IG_RE.search(text)
    if not m:
        return None
    h = m.group(1).strip("/.").lower()
    return h if h and h not in _BAD_HANDLES else None


def handle_from_website(url: str, timeout: int = 20) -> Optional[str]:
    """Fetch the site's HTML and look for an Instagram link."""
    if not url:
        return None
    if not url.startswith(("http://", "https://")):
        url = "https://" + url
    try:
        import requests
        resp = requests.get(
            url, timeout=timeout,
            headers={"User-Agent": "Mozilla/5.0 (compatible; LeadScorer/1.0)"},
        )
        if resp.status_code >= 400:
            return None
        return handle_from_text(resp.text)
    except Exception:
        return None


def handle_from_search(business: Business, settings) -> Optional[str]:
    """Optional: use an Apify Google-search actor to find the IG profile.

    Disabled unless APIFY_TOKEN is set. Kept intentionally simple — swap in your
    preferred search actor. Returns None on any failure.
    """
    if not getattr(settings, "apify_token", ""):
        return None
    try:
        from apify_client import ApifyClient
        client = ApifyClient(settings.apify_token)
        query = f"{business.name} {business.city} instagram".strip()
        run = client.actor("apify/google-search-scraper").call(
            run_input={"queries": query, "maxPagesPerQuery": 1, "resultsPerPage": 10}
        )
        if not run:
            return None
        for item in client.dataset(run["defaultDatasetId"]).iterate_items():
            for res in item.get("organicResults", []) or []:
                h = handle_from_text(res.get("url", ""))
                if h:
                    return h
    except Exception:
        return None
    return None


def resolve_handles(businesses: List[Business], settings, use_search: bool = False) -> None:
    """Fill business.instagram_handle in place for those missing one."""
    def resolve(b: Business) -> None:
        if b.instagram_handle:  # already provided in CSV
            b.instagram_handle = b.instagram_handle.strip().lstrip("@").lower()
            return
        h = handle_from_website(b.website, settings.request_timeout) if b.has_website else None
        if not h and use_search:
            h = handle_from_search(b, settings)
        b.instagram_handle = h
        time.sleep(settings.resolve_delay)

    with ThreadPoolExecutor(max_workers=settings.max_workers) as pool:
        list(pool.map(resolve, businesses))
