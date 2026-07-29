"""Apify-backed Instagram provider.

Uses an Apify actor (default: apify/instagram-profile-scraper) to fetch public
profile data in batches. Works on any public profile.

COMPLIANCE: Scraping Instagram is against Instagram's Terms of Service. Apify
runs in that gray area and responsibility sits with you as the operator. Keep
volumes reasonable, respect robots/rate limits, and only store the data you
actually need (follower counts / post dates on named people are personal data
under GDPR).
"""
from __future__ import annotations

from typing import Dict, Iterable, List

from models import InstagramData, build_instagram_data, parse_dt
from .base import InstagramProvider

BATCH_SIZE = 50  # usernames per actor run


class ApifyProvider(InstagramProvider):
    name = "apify"

    def __init__(self, settings):
        self.settings = settings
        if not settings.apify_token:
            raise RuntimeError("APIFY_TOKEN is not set (see .env.example).")
        try:
            from apify_client import ApifyClient
        except ImportError as e:
            raise RuntimeError("Install dependencies: pip install apify-client") from e
        self.client = ApifyClient(settings.apify_token)

    def _run_actor(self, usernames: List[str]) -> List[dict]:
        # Different actor versions accept slightly different inputs; "usernames"
        # is the common one for the profile scraper.
        run_input = {"usernames": usernames, "resultsLimit": 30}
        run = self.client.actor(self.settings.apify_actor).call(run_input=run_input)
        if not run:
            return []
        dataset_id = run.get("defaultDatasetId")
        if not dataset_id:
            return []
        return list(self.client.dataset(dataset_id).iterate_items())

    @staticmethod
    def _extract_posts(item: dict) -> List[dict]:
        latest = item.get("latestPosts") or item.get("posts")
        if isinstance(latest, list):
            return [p for p in latest if isinstance(p, dict)]
        return []

    def _to_data(self, handle: str, item: dict) -> InstagramData:
        # Field names vary slightly between actor versions — read defensively.
        followers = item.get("followersCount") or item.get("followers") or 0
        following = item.get("followsCount") or item.get("following") or 0
        posts_count = item.get("postsCount") or item.get("posts") or 0
        timestamps = []
        for p in self._extract_posts(item):
            ts = p.get("timestamp") or p.get("taken_at_timestamp") or p.get("takenAt")
            dt = parse_dt(ts)
            if dt:
                timestamps.append(dt)
        is_business = item.get("isBusinessAccount")
        return build_instagram_data(
            handle=handle,
            followers=followers,
            following=following,
            posts_count=posts_count,
            post_timestamps=timestamps,
            is_business=is_business,
        )

    def fetch_many(self, handles: Iterable[str]) -> Dict[str, InstagramData]:
        wanted = [self.norm(h) for h in handles if self.norm(h)]
        out: Dict[str, InstagramData] = {}
        # Anything we can't confirm is treated as "no profile" until proven otherwise.
        for h in wanted:
            out[h] = InstagramData.missing(h, error="not returned")

        for i in range(0, len(wanted), BATCH_SIZE):
            batch = wanted[i:i + BATCH_SIZE]
            try:
                items = self._run_actor(batch)
            except Exception as e:  # network/actor failure — mark the batch
                for h in batch:
                    out[h] = InstagramData.missing(h, error=str(e))
                continue
            for item in items:
                uname = self.norm(item.get("username") or item.get("ownerUsername") or "")
                if not uname:
                    continue
                if item.get("error") and not item.get("followersCount"):
                    out[uname] = InstagramData.missing(uname, error=str(item.get("error")))
                    continue
                out[uname] = self._to_data(uname, item)
        return out
