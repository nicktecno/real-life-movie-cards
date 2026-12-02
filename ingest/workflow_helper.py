"""Helper CLI chamado pelo workflow nativo do Antigravity (ingest/antigravity_workflow.py).

Subcomandos:
  list-pending --playlist <URL> --limit <N> [--video <URL>]
  fetch-transcript --video-id <ID>
  save-cards --payload-file <JSON_PATH>
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from config import CACHE_DIR, CARDS_CACHE_DIR, YOUTUBE_PLAYLIST_URL

NO_SUBS_FILE = CACHE_DIR / "no_subs.json"


def _load_no_subs() -> set[str]:
    if not NO_SUBS_FILE.exists():
        return set()
    try:
        return set(json.loads(NO_SUBS_FILE.read_text(encoding="utf-8")))
    except Exception:
        return set()


def _mark_no_sub(video_id: str) -> None:
    items = _load_no_subs()
    items.add(video_id)
    NO_SUBS_FILE.write_text(
        json.dumps(sorted(items), ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
from db import ensure_tables, get_connection, get_imported_deck_ids, upsert_deck_and_cards
from gemini_browser import parse_and_validate_flashcards
from youtube_extractor import (
    PlaylistVideo,
    fetch_playlist_videos,
    fetch_single_video_metadata,
    fetch_video_transcript,
)


def cmd_list_pending(playlist: str, limit: int, video: str) -> int:
    conn = get_connection()
    ensure_tables(conn)
    already_in_db = get_imported_deck_ids(conn)
    no_subs = _load_no_subs()

    if video:
        videos = [fetch_single_video_metadata(video)]
    else:
        videos = fetch_playlist_videos(playlist)

    pending: list[dict] = []
    synced_from_cache = 0

    for v in videos:
        if v.video_id in already_in_db or v.video_id in no_subs:
            continue
        cache_path = CARDS_CACHE_DIR / f"{v.video_id}.json"
        if cache_path.exists():
            data = json.loads(cache_path.read_text(encoding="utf-8"))
            cards = data.get("cards") or []
            if cards:
                upsert_deck_and_cards(conn, v, cards, replace_existing_cards=False)
                synced_from_cache += 1
                continue
        pending.append(dataclasses.asdict(v))
        if limit > 0 and len(pending) >= limit:
            break

    conn.close()
    print(
        json.dumps(
            {
                "already_in_db": len(already_in_db),
                "synced_from_cache": synced_from_cache,
                "pending": pending,
            },
            ensure_ascii=False,
        )
    )
    return 0


def cmd_fetch_transcript(video_id: str) -> int:
    transcript = fetch_video_transcript(video_id)
    ok = bool(transcript and len(transcript) >= 200)
    if not ok:
        _mark_no_sub(video_id)
    print(
        json.dumps(
            {
                "video_id": video_id,
                "ok": ok,
                "transcript": transcript,
            },
            ensure_ascii=False,
        )
    )
    return 0


def cmd_save_cards(payload_file: str) -> int:
    raw = json.loads(Path(payload_file).read_text(encoding="utf-8"))
    video = PlaylistVideo(**raw["video"])
    raw_cards = raw["cards"]

    # Passa pelo mesmo validador/saneador (normaliza timestamps, cloze_sentence e deduplicação)
    cleaned = parse_and_validate_flashcards(
        json.dumps(raw_cards, ensure_ascii=False),
        max_duration_sec=video.duration_seconds,
    )
    if not cleaned:
        raise ValueError("Nenhum flashcard válido após validação.")

    # 1. Salva cache local
    cache_path = CARDS_CACHE_DIR / f"{video.video_id}.json"
    cache_path.write_text(
        json.dumps(
            {"video": dataclasses.asdict(video), "cards": cleaned},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    # 2. Grava no Neon Postgres
    conn = get_connection()
    ensure_tables(conn)
    inserted = upsert_deck_and_cards(conn, video, cleaned, replace_existing_cards=False)
    conn.close()

    print(
        json.dumps(
            {
                "video_id": video.video_id,
                "movie_title": video.movie_title,
                "validated": len(cleaned),
                "inserted": inserted,
            },
            ensure_ascii=False,
        )
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_list = sub.add_parser("list-pending")
    p_list.add_argument("--playlist", default=YOUTUBE_PLAYLIST_URL)
    p_list.add_argument("--limit", type=int, default=500)
    p_list.add_argument("--video", default="")

    p_tr = sub.add_parser("fetch-transcript")
    p_tr.add_argument("--video-id", required=True)

    p_save = sub.add_parser("save-cards")
    p_save.add_argument("--payload-file", required=True)

    args = parser.parse_args()
    if args.cmd == "list-pending":
        return cmd_list_pending(args.playlist, args.limit, args.video)
    if args.cmd == "fetch-transcript":
        return cmd_fetch_transcript(args.video_id)
    if args.cmd == "save-cards":
        return cmd_save_cards(args.payload_file)
    return 1


if __name__ == "__main__":
    sys.exit(main())

