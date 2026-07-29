"""Scoring + segmentation.

The brief's rubric had a few overlapping rules, so this module resolves them
with an explicit, documented precedence (first matching rule wins). Tweak the
thresholds in config.py or reorder the rules here to change behaviour.

Rubric intent (higher score = better prospect / more need for our services):
  - No Instagram ............................. 8
  - Instagram inactive (>30d), no website .... 9   (strong "both" opportunity)
  - Instagram inactive (>30d), has website ... 6   (SMM opportunity)
  - No website + active Instagram ............ 8   (web-design lead)
  - <500 followers + posting regularly ....... 7
  - >1000 followers + posting 2+/week ........ 3   (low priority, they're sorted)
  - otherwise ................................ 5

Segmentation is separate from the score (see segment()):
  - Web design = no website (a distinct bucket).
  - SMM        = good Google rating AND Instagram needs work (missing/inactive/
                 weak). Website presence is NOT required.
  - Both       = qualifies for both.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Tuple

from config import THRESHOLDS as T
from models import Business, InstagramData, ScoredLead


def _days_since(dt) -> float:
    if dt is None:
        return 10 ** 6  # effectively "never"
    return (datetime.now(timezone.utc) - dt).days


def is_inactive(ig: InstagramData) -> bool:
    return ig.exists and _days_since(ig.last_post_date) > T.INACTIVE_DAYS


def score_lead(business: Business, ig: InstagramData) -> Tuple[int, List[str]]:
    has_site = business.has_website
    reasons: List[str] = []

    # Rule 1: no Instagram presence at all.
    if not ig.exists:
        reasons.append("No Instagram profile found")
        return 8, reasons

    inactive = is_inactive(ig)
    active_strong = (
        ig.followers > T.HIGH_FOLLOWERS and ig.avg_posts_per_week >= T.ACTIVE_PER_WEEK
    )
    small_but_regular = (
        ig.followers < T.LOW_FOLLOWERS and ig.avg_posts_per_week >= T.REGULAR_PER_WEEK
    )

    # Rule 2: inactive Instagram — precedence depends on whether a site exists.
    if inactive:
        if not has_site:
            reasons += ["No website", f"Instagram inactive (>{T.INACTIVE_DAYS}d)"]
            return 9, reasons  # needs both services
        reasons += ["Has website", f"Instagram inactive (>{T.INACTIVE_DAYS}d)"]
        return 6, reasons  # SMM opportunity

    # From here the account is ACTIVE.
    # Rule 3: strong, well-run account -> low priority.
    if active_strong:
        reasons.append(">1000 followers, posting 2+/week — already well-run")
        return 3, reasons

    # Rule 4: no website but an active IG -> still a web-design lead.
    if not has_site:
        reasons.append("No website; active Instagram")
        return 8, reasons

    # Rule 5: small but consistent audience -> growth opportunity.
    if small_but_regular:
        reasons.append("<500 followers, posting regularly — growth opportunity")
        return 7, reasons

    # Rule 6: default moderate presence.
    reasons.append("Moderate online presence")
    return 5, reasons


def ig_needs_work(ig: InstagramData) -> bool:
    """True when the Instagram presence is a good SMM opportunity: missing,
    inactive, or weak (small audience AND not posting regularly)."""
    if not ig.exists:
        return True
    if is_inactive(ig):
        return True
    if ig.followers < T.LOW_FOLLOWERS and ig.avg_posts_per_week < T.REGULAR_PER_WEEK:
        return True
    return False


def has_good_rating(business: Business) -> bool:
    """SMM leads must be established businesses (good Google rating)."""
    if business.rating is None:
        return not T.SMM_REQUIRE_RATING  # unknown rating -> only if we don't require it
    return business.rating >= T.MIN_SMM_RATING


def segment(business: Business, ig: InstagramData, score: int) -> Tuple[str, List[str]]:
    """Return (primary_category, all_matching_categories).

    Rules (independent of each other):
      - Web design  = the business has NO website. (distinct bucket)
      - SMM         = good Google rating AND the Instagram needs work.
                      Website presence is NOT required.
      - Both        = qualifies for BOTH of the above.
    """
    is_web = not business.has_website
    is_smm = has_good_rating(business) and ig_needs_work(ig)

    if is_web and is_smm:
        return "Both services", ["Both services"]
    if is_web:
        return "Web design", ["Web design"]
    if is_smm:
        return "Social media management", ["Social media management"]
    return "Low priority", []


def score_and_segment(business: Business, ig: InstagramData) -> ScoredLead:
    score, reasons = score_lead(business, ig)
    primary, cats = segment(business, ig, score)
    return ScoredLead(
        business=business, ig=ig, score=score,
        category=primary, categories=cats, reasons=reasons,
    )
