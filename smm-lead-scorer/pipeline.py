"""End-to-end pipeline: CSV in -> scored & segmented CSV out."""
from __future__ import annotations

import csv
import json
import os
from datetime import datetime, timezone
from typing import Dict, List

from config import SETTINGS, THRESHOLDS
from handle_resolver import resolve_handles
from instagram import get_provider
from models import Business, InstagramData, ScoredLead
from scoring import score_and_segment

# Aliases so we accept a variety of Google-Maps scraper column names.
COLUMN_ALIASES = {
    "name": ["name", "business", "business name", "title", "company"],
    "phone": ["phone", "phone number", "tel", "mobile", "whatsapp"],
    "website": ["website", "site", "url", "web"],
    "address": ["address", "formatted_address", "location", "full address"],
    "city": ["city", "town", "locality"],
    "instagram": ["instagram", "instagram_handle", "ig", "insta", "instagram url"],
    "rating": ["rating", "stars", "google rating", "review score"],
}

OUTPUT_COLUMNS = [
    "Business Name", "Phone", "Website", "Instagram",
    "Followers", "Last Post", "Rating", "Score", "Category",
]


def _to_float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _pick(row: dict, keys: List[str]) -> str:
    lowered = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
    for k in keys:
        if k in lowered and lowered[k]:
            return lowered[k]
    return ""


def read_businesses(path: str) -> List[Business]:
    businesses: List[Business] = []
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for row in reader:
            name = _pick(row, COLUMN_ALIASES["name"])
            if not name:
                continue
            businesses.append(Business(
                name=name,
                phone=_pick(row, COLUMN_ALIASES["phone"]),
                website=_pick(row, COLUMN_ALIASES["website"]),
                address=_pick(row, COLUMN_ALIASES["address"]),
                city=_pick(row, COLUMN_ALIASES["city"]),
                instagram_handle=_pick(row, COLUMN_ALIASES["instagram"]) or None,
                rating=_to_float(_pick(row, COLUMN_ALIASES["rating"])),
            ))
    return businesses


# ---------- Simple JSON cache to avoid re-querying (saves API cost) ----------
def _load_cache(path: str) -> Dict[str, dict]:
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def _save_cache(path: str, cache: Dict[str, dict]) -> None:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(cache, f, default=str)


def _ig_to_cache(ig: InstagramData) -> dict:
    return {
        "handle": ig.handle, "exists": ig.exists, "followers": ig.followers,
        "following": ig.following, "posts_count": ig.posts_count,
        "last_post_date": ig.last_post_date.isoformat() if ig.last_post_date else None,
        "posts_last_30d": ig.posts_last_30d, "avg_posts_per_week": ig.avg_posts_per_week,
        "is_business": ig.is_business, "error": ig.error,
    }


def _cache_to_ig(d: dict) -> InstagramData:
    from models import parse_dt
    return InstagramData(
        handle=d.get("handle", ""), exists=d.get("exists", False),
        followers=d.get("followers", 0), following=d.get("following", 0),
        posts_count=d.get("posts_count", 0),
        last_post_date=parse_dt(d.get("last_post_date")),
        posts_last_30d=d.get("posts_last_30d", 0),
        avg_posts_per_week=d.get("avg_posts_per_week", 0.0),
        is_business=d.get("is_business"), error=d.get("error"),
    )


def enrich(businesses: List[Business], settings, use_cache: bool = True) -> Dict[str, InstagramData]:
    """Resolve handles then fetch IG data (batched), with caching."""
    resolve_handles(businesses, settings, use_search=False)
    handles = sorted({b.instagram_handle for b in businesses if b.instagram_handle})

    cache = _load_cache(settings.cache_path) if use_cache else {}
    to_fetch = [h for h in handles if h not in cache]

    if to_fetch:
        provider = get_provider(settings)
        fetched = provider.fetch_many(to_fetch)
        for h in to_fetch:
            ig = fetched.get(h, InstagramData.missing(h, error="not returned"))
            cache[h] = _ig_to_cache(ig)
        if use_cache:
            _save_cache(settings.cache_path, cache)

    return {h: _cache_to_ig(cache[h]) for h in handles if h in cache}


def score_all(businesses: List[Business], settings=SETTINGS, use_cache: bool = True) -> List[ScoredLead]:
    """Enrich + score + segment a list of businesses (reused by CLI and API)."""
    ig_by_handle = enrich(businesses, settings, use_cache=use_cache)
    leads: List[ScoredLead] = []
    for b in businesses:
        ig = ig_by_handle.get(b.instagram_handle) if b.instagram_handle else None
        if ig is None:
            ig = InstagramData.missing(b.instagram_handle or "")
        leads.append(score_and_segment(b, ig))
    leads.sort(key=lambda l: l.score, reverse=True)
    return leads


def run(input_path: str, output_path: str, settings=SETTINGS,
        min_score: int = 0, use_cache: bool = True) -> List[ScoredLead]:
    businesses = read_businesses(input_path)
    leads = score_all(businesses, settings, use_cache=use_cache)
    kept = [l for l in leads if l.score >= min_score]
    write_output(kept, output_path)
    return kept


def write_output(leads: List[ScoredLead], path: str) -> None:
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(OUTPUT_COLUMNS)
        for l in leads:
            ig = l.ig
            last_post = ig.last_post_date.date().isoformat() if ig.last_post_date else ("Unknown" if ig.exists else "—")
            handle = f"@{ig.handle}" if ig.handle else ""
            rating = l.business.rating if l.business.rating is not None else ""
            writer.writerow([
                l.business.name, l.business.phone, l.business.website, handle,
                ig.followers if ig.exists else "", last_post, rating, l.score, l.category,
            ])


def lead_to_record(l: ScoredLead) -> dict:
    """Serialize a scored lead to a plain dict (used by the API response)."""
    ig = l.ig
    return {
        "id": l.business.id,
        "business": l.business.name,
        "instagram": ig.handle if ig.exists else "",
        "followers": ig.followers if ig.exists else 0,
        "last_post": ig.last_post_date.date().isoformat() if ig.last_post_date else ("Unknown" if ig.exists else ""),
        "rating": l.business.rating,
        "score": l.score,
        "category": l.category,
    }


def summarize(leads: List[ScoredLead]) -> str:
    from collections import Counter
    counts = Counter(l.category for l in leads)
    lines = [f"Scored {len(leads)} businesses:"]
    for cat in ["Both services", "Web design", "Social media management", "Low priority"]:
        if counts.get(cat):
            lines.append(f"  - {cat}: {counts[cat]}")
    return "\n".join(lines)
