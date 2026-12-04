"""Persistência no Neon Postgres (schema idêntico ao Drizzle ORM do Next.js)."""

from __future__ import annotations

import logging
from typing import Any

import psycopg

from config import DATABASE_URL
from youtube_extractor import PlaylistVideo

logger = logging.getLogger(__name__)

ENSURE_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY,
  playlist_id TEXT NOT NULL,
  playlist_order INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  movie_title TEXT NOT NULL,
  channel_name TEXT NOT NULL DEFAULT 'Learn English With TV Series',
  thumbnail_url TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  watched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE decks ADD COLUMN IF NOT EXISTS watched_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS flashcards (
  id SERIAL PRIMARY KEY,
  deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  expression TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'vocabulary',
  meaning_en TEXT NOT NULL,
  meaning_pt TEXT NOT NULL,
  example_sentence TEXT NOT NULL,
  cloze_sentence TEXT NOT NULL,
  cloze_answer TEXT NOT NULL,
  pronunciation_note TEXT NOT NULL DEFAULT '',
  clip_start_sec INTEGER NOT NULL DEFAULT 0,
  clip_end_sec INTEGER NOT NULL DEFAULT 10,
  explanation_start_sec INTEGER,
  due TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  stability REAL NOT NULL DEFAULT 0,
  difficulty REAL NOT NULL DEFAULT 0,
  elapsed_days INTEGER NOT NULL DEFAULT 0,
  scheduled_days INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  state INTEGER NOT NULL DEFAULT 0,
  last_review TIMESTAMPTZ,
  known_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS flashcards_deck_id_idx ON flashcards (deck_id);
CREATE INDEX IF NOT EXISTS flashcards_due_idx ON flashcards (due);

ALTER TABLE flashcards ADD COLUMN IF NOT EXISTS known_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS review_logs (
  id SERIAL PRIMARY KEY,
  card_id INTEGER NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL,
  mode TEXT NOT NULL DEFAULT 'flip',
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS review_logs_reviewed_at_idx ON review_logs (reviewed_at);
"""


def get_connection(database_url: str | None = None) -> psycopg.Connection:
    url = (database_url or DATABASE_URL).strip()
    if not url:
        raise RuntimeError(
            "DATABASE_URL não configurada. Adicione a URL do Neon Postgres no arquivo .env."
        )
    return psycopg.connect(url)


def ensure_tables(conn: psycopg.Connection) -> None:
    with conn.cursor() as cur:
        cur.execute(ENSURE_SCHEMA_SQL)
    conn.commit()


def get_imported_deck_ids(conn: psycopg.Connection) -> set[str]:
    """Retorna IDs de vídeos que já possuem pelo menos 1 flashcard no banco."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT d.id
            FROM decks d
            INNER JOIN flashcards f ON f.deck_id = d.id
            GROUP BY d.id
            """
        )
        return {row[0] for row in cur.fetchall()}


def upsert_deck_and_cards(
    conn: psycopg.Connection,
    video: PlaylistVideo,
    cards: list[dict[str, Any]],
    replace_existing_cards: bool = False,
) -> int:
    """Salva deck + flashcards em transação no Neon Postgres."""
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO decks (
              id, playlist_id, playlist_order, title, movie_title,
              channel_name, thumbnail_url, duration_seconds, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, NOW())
            ON CONFLICT (id) DO UPDATE SET
              playlist_id = EXCLUDED.playlist_id,
              playlist_order = EXCLUDED.playlist_order,
              title = EXCLUDED.title,
              movie_title = EXCLUDED.movie_title,
              channel_name = EXCLUDED.channel_name,
              thumbnail_url = EXCLUDED.thumbnail_url,
              duration_seconds = EXCLUDED.duration_seconds,
              updated_at = NOW()
            """,
            (
                video.video_id,
                video.playlist_id,
                video.playlist_order,
                video.title,
                video.movie_title,
                video.channel_name,
                video.thumbnail_url,
                video.duration_seconds,
            ),
        )

        if replace_existing_cards:
            cur.execute("DELETE FROM flashcards WHERE deck_id = %s", (video.video_id,))

        cur.execute(
            "SELECT LOWER(expression) FROM flashcards WHERE deck_id = %s",
            (video.video_id,),
        )
        existing_exprs = {row[0] for row in cur.fetchall()}

        inserted = 0
        for card in cards:
            key = card["expression"].strip().lower()
            if key in existing_exprs:
                continue
            existing_exprs.add(key)

            cur.execute(
                """
                INSERT INTO flashcards (
                  deck_id, expression, category, meaning_en, meaning_pt,
                  example_sentence, cloze_sentence, cloze_answer,
                  pronunciation_note, clip_start_sec, clip_end_sec,
                  explanation_start_sec
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    video.video_id,
                    card["expression"],
                    card["category"],
                    card["meaning_en"],
                    card["meaning_pt"],
                    card["example_sentence"],
                    card["cloze_sentence"],
                    card["cloze_answer"],
                    card["pronunciation_note"],
                    int(card["clip_start_sec"]),
                    int(card["clip_end_sec"]),
                    card.get("explanation_start_sec"),
                ),
            )
            inserted += 1

    conn.commit()
    logger.info("Neon: deck '%s' salvo (%d novos flashcards).", video.movie_title, inserted)
    return inserted
