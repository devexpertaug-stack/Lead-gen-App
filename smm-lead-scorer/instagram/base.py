"""Provider interface for fetching Instagram profile data."""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Dict, Iterable

from models import InstagramData


class InstagramProvider(ABC):
    """Abstract backend. Implementations resolve a handle -> InstagramData."""

    name: str = "base"

    @abstractmethod
    def fetch_many(self, handles: Iterable[str]) -> Dict[str, InstagramData]:
        """Fetch data for a batch of handles.

        Returns a dict keyed by the lowercased handle. Missing/failed profiles
        should map to InstagramData.missing(handle, error=...).
        """
        raise NotImplementedError

    def fetch(self, handle: str) -> InstagramData:
        return self.fetch_many([handle]).get(
            (handle or "").lower().lstrip("@"), InstagramData.missing(handle)
        )

    @staticmethod
    def norm(handle: str) -> str:
        return (handle or "").strip().lstrip("@").lower()
