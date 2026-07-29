"""Data models + helpers shared across the pipeline."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import List, Optional


def parse_dt(value) -> Optional[datetime]:
    """Parse an ISO-ish timestamp from Apify or the Graph API into aware UTC.

    Handles: '2024-05-01T12:00:00.000Z', '2024-05-01T12:00:00+0000',
    and unix seconds (int/float or numeric string).
    """
    if value is None or value == "":
        return None
    # Unix seconds
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value, tz=timezone.utc)
    s = str(value).strip()
    if s.isdigit():
        return datetime.fromtimestamp(int(s), tz=timezone.utc)
    s = s.replace("Z", "+00:00")
    # Graph API uses +0000 (no colon); normalise to +00:00
    if len(s) >= 5 and (s[-5] in "+-") and s[-3] != ":":
        s = s[:-2] + ":" + s[-2:]
    try:
        dt = datetime.fromisoformat(s)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


@dataclass
class Business:
    name: str
    phone: str = ""
    website: str = ""
    address: str = ""
    city: str = ""
    instagram_handle: Optional[str] = None  # resolved later if missing
    rating: Optional[float] = None          # Google rating (0-5), used to gate SMM
    id: str = ""                            # optional external id (e.g. LeadFlow lead id)

    @property
    def has_website(self) -> bool:
        w = (self.website or "").strip().lower()
        return bool(w) and w not in ("n/a", "none", "-")


@dataclass
class InstagramData:
    handle: str
    exists: bool = False
    followers: int = 0
    following: int = 0
    posts_count: int = 0
    last_post_date: Optional[datetime] = None
    posts_last_30d: int = 0
    avg_posts_per_week: float = 0.0
    is_business: Optional[bool] = None
    error: Optional[str] = None

    @classmethod
    def missing(cls, handle: str, error: Optional[str] = None) -> "InstagramData":
        return cls(handle=handle or "", exists=False, error=error)


def build_instagram_data(
    handle: str,
    followers: int,
    following: int,
    posts_count: int,
    post_timestamps: List[datetime],
    inactive_days: int = 30,
    is_business: Optional[bool] = None,
) -> InstagramData:
    """Derive cadence metrics from a list of recent post timestamps."""
    now = datetime.now(timezone.utc)
    stamps = sorted([t for t in post_timestamps if t is not None], reverse=True)
    last_post = stamps[0] if stamps else None
    last_30 = [t for t in stamps if (now - t).days <= 30]
    posts_last_30d = len(last_30)
    avg_per_week = round(posts_last_30d / 30.0 * 7.0, 2)
    return InstagramData(
        handle=handle,
        exists=True,
        followers=int(followers or 0),
        following=int(following or 0),
        posts_count=int(posts_count or 0),
        last_post_date=last_post,
        posts_last_30d=posts_last_30d,
        avg_posts_per_week=avg_per_week,
        is_business=is_business,
    )


@dataclass
class ScoredLead:
    business: Business
    ig: InstagramData
    score: int = 0
    category: str = "Low priority"
    categories: List[str] = field(default_factory=list)
    reasons: List[str] = field(default_factory=list)
