"""Instagram Graph API provider using the Business Discovery endpoint.

This is the OFFICIAL route. Important limitations:
  - Requires your own Facebook app + an Instagram BUSINESS/CREATOR account
    connected to it (that account id is IG_USER_ID) and a long-lived token.
  - Business Discovery only returns data for PUBLIC business/creator accounts.
    Personal/private accounts return an error -> treated as "no data".
  - You must already know the target username (see handle_resolver.py).

Docs: Instagram Graph API > Business Discovery.
"""
from __future__ import annotations

from typing import Dict, Iterable

from models import InstagramData, build_instagram_data, parse_dt
from .base import InstagramProvider


class GraphProvider(InstagramProvider):
    name = "graph"

    def __init__(self, settings):
        self.settings = settings
        if not settings.ig_user_id or not settings.graph_token:
            raise RuntimeError("IG_USER_ID and FB_ACCESS_TOKEN are required for the Graph provider.")
        try:
            import requests  # noqa: F401
        except ImportError as e:
            raise RuntimeError("Install dependencies: pip install requests") from e
        import requests
        self._requests = requests
        self._base = f"https://graph.facebook.com/{settings.graph_version}/{settings.ig_user_id}"

    def _fetch_one(self, handle: str) -> InstagramData:
        h = self.norm(handle)
        fields = (
            f"business_discovery.username({h})"
            "{followers_count,media_count,media.limit(30){timestamp}}"
        )
        params = {"fields": fields, "access_token": self.settings.graph_token}
        try:
            resp = self._requests.get(self._base, params=params, timeout=self.settings.request_timeout)
            data = resp.json()
        except Exception as e:
            return InstagramData.missing(h, error=str(e))

        if "error" in data:
            # e.g. account is personal/private, not found, or rate limited.
            return InstagramData.missing(h, error=data["error"].get("message", "graph error"))

        bd = data.get("business_discovery")
        if not bd:
            return InstagramData.missing(h, error="no business_discovery data")

        media_nodes = (bd.get("media") or {}).get("data", []) if isinstance(bd.get("media"), dict) else []
        timestamps = [dt for dt in (parse_dt(m.get("timestamp")) for m in media_nodes) if dt]
        return build_instagram_data(
            handle=h,
            followers=bd.get("followers_count", 0),
            following=0,  # not exposed by Business Discovery
            posts_count=bd.get("media_count", 0),
            post_timestamps=timestamps,
            is_business=True,
        )

    def fetch_many(self, handles: Iterable[str]) -> Dict[str, InstagramData]:
        # Business Discovery is one-username-per-request; loop (rate-limited by FB).
        out: Dict[str, InstagramData] = {}
        for h in handles:
            nh = self.norm(h)
            if not nh:
                continue
            out[nh] = self._fetch_one(nh)
        return out
