"""Configurações do pipeline de ingestão (YouTube -> Gemini Web -> Neon Postgres)."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

INGEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = INGEST_DIR.parent

# Carrega .env da raiz do projeto e/ou da pasta ingest/
load_dotenv(PROJECT_ROOT / ".env")
load_dotenv(INGEST_DIR / ".env")

DEFAULT_SOURCE_URL = "https://www.youtube.com/@LearnEnglishWithTVSeries/videos"

DATABASE_URL = (os.getenv("DATABASE_URL") or "").strip()
YOUTUBE_PLAYLIST_URL = (
    os.getenv("YOUTUBE_PLAYLIST_URL") or DEFAULT_SOURCE_URL
).strip()
GEMINI_AUTHUSER_EMAIL = (os.getenv("GEMINI_AUTHUSER_EMAIL") or "").strip()

_custom_profile = (os.getenv("GEMINI_BROWSER_PROFILE") or "").strip()
GEMINI_BROWSER_PROFILE = (
    Path(_custom_profile).expanduser().resolve()
    if _custom_profile
    else INGEST_DIR / "gemini_browser_profile"
)

CACHE_DIR = INGEST_DIR / ".cache"
TRANSCRIPTS_CACHE_DIR = CACHE_DIR / "transcripts"
CARDS_CACHE_DIR = CACHE_DIR / "cards"

TRANSCRIPTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
CARDS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
