"""LeadFlow SMM Scan API.

A thin FastAPI wrapper around the scoring pipeline so the LeadFlow web app can
trigger Instagram enrichment with ONE button — without ever exposing your Apify
token to the browser. The token lives only in this server's environment.

Endpoints:
  GET  /health  -> liveness + which provider is configured
  POST /scan    -> { businesses: [...] } -> { results: [...] }  (auth required)

Auth: the caller must send the Supabase access token of a signed-in user as
`Authorization: Bearer <token>`. We verify it against Supabase's /auth/v1/user
so only your logged-in accounts can spend your Apify credits.

Run locally:  uvicorn server:app --reload --port 8000
"""
from __future__ import annotations

import os
from typing import List, Optional

import requests
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from config import SETTINGS
from models import Business
import pipeline

ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()] or ["*"]
SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")
REQUIRE_AUTH = os.getenv("SCAN_REQUIRE_AUTH", "true").lower() in ("1", "true", "yes")
MAX_BUSINESSES = int(os.getenv("MAX_BUSINESSES", "300"))

app = FastAPI(title="LeadFlow SMM Scan API", version="1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class BusinessIn(BaseModel):
    id: str = ""
    name: str
    phone: str = ""
    website: str = ""
    city: str = ""
    instagram: Optional[str] = None
    rating: Optional[float] = None


class ScanRequest(BaseModel):
    businesses: List[BusinessIn]


def verify_user(authorization: Optional[str]) -> None:
    """Verify the caller's Supabase session token. Raises 401 if invalid."""
    if not REQUIRE_AUTH:
        return
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        raise HTTPException(status_code=500, detail="Server auth not configured")
    token = authorization.split(" ", 1)[1].strip()
    try:
        r = requests.get(
            f"{SUPABASE_URL}/auth/v1/user",
            headers={"apikey": SUPABASE_ANON_KEY, "Authorization": f"Bearer {token}"},
            timeout=10,
        )
    except Exception:
        raise HTTPException(status_code=503, detail="Auth check failed")
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid or expired session")


@app.get("/health")
def health():
    return {"ok": True, "provider": SETTINGS.provider, "auth_required": REQUIRE_AUTH}


@app.post("/scan")
def scan(req: ScanRequest, authorization: Optional[str] = Header(default=None)):
    verify_user(authorization)
    if not req.businesses:
        return {"results": []}
    if len(req.businesses) > MAX_BUSINESSES:
        raise HTTPException(status_code=413, detail=f"Too many businesses (max {MAX_BUSINESSES})")

    businesses = [
        Business(
            name=b.name, phone=b.phone, website=b.website, city=b.city,
            instagram_handle=(b.instagram or None), rating=b.rating, id=b.id or "",
        )
        for b in req.businesses if b.name
    ]
    try:
        leads = pipeline.score_all(businesses, SETTINGS, use_cache=True)
    except RuntimeError as e:
        # e.g. missing APIFY_TOKEN / provider not enabled
        raise HTTPException(status_code=500, detail=str(e))
    return {"results": [pipeline.lead_to_record(l) for l in leads]}
