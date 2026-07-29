"""Instagram data providers."""
from .base import InstagramProvider
from .apify_provider import ApifyProvider
from .graph_provider import GraphProvider


def get_provider(settings):
    """Factory: return the configured provider instance."""
    name = (settings.provider or "apify").lower()
    if name == "graph":
        return GraphProvider(settings)
    if name == "apify":
        return ApifyProvider(settings)
    raise ValueError(f"Unknown IG_PROVIDER: {settings.provider!r} (use 'apify' or 'graph')")


__all__ = ["InstagramProvider", "ApifyProvider", "GraphProvider", "get_provider"]
