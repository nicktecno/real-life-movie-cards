"""Orquestrador principal: Playlist YouTube -> Transcrição -> Chat Web do Gemini -> Neon Postgres.

Exemplos de uso:
  # 1. Login único no chat do Gemini
  python3 ingest/login_gemini.py

  # 2. Importar os 3 primeiros vídeos da playlist "Learn English with Movies"
  python3 ingest/run_ingest.py --limit 3

  # 3. Importar toda a playlist (145 filmes — retomável, pula o que já está no Neon/cache)
  python3 ingest/run_ingest.py

  # 4. Importar um vídeo específico (ex: Spider-Man No Way Home)
  python3 ingest/run_ingest.py --video https://www.youtube.com/watch?v=sHHX4lCbTRs

  # 5. Testar geração sem gravar no Neon (salva apenas no cache local JSON)
  python3 ingest/run_ingest.py --limit 1 --dry-run

  # 6. Subir todos os cards já gerados no cache local para o Neon
  python3 ingest/run_ingest.py --sync-cache
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import logging
import sys
import time
from pathlib import Path
from typing import Any

# Permite rodar tanto como `python3 ingest/run_ingest.py` quanto de dentro de `ingest/`
sys.path.insert(0, str(Path(__file__).resolve().parent))

from config import (  # noqa: E402
    CARDS_CACHE_DIR,
    DATABASE_URL,
    GEMINI_BROWSER_PROFILE,
    YOUTUBE_PLAYLIST_URL,
)
from db import (  # noqa: E402
    ensure_tables,
    get_connection,
    get_imported_deck_ids,
    upsert_deck_and_cards,
)
from gemini_browser import GeminiBrowserClient  # noqa: E402
from gemini_cli import GeminiCliClient  # noqa: E402
from youtube_extractor import (  # noqa: E402
    PlaylistVideo,
    fetch_playlist_videos,
    fetch_single_video_metadata,
    fetch_video_transcript,
)

LOG_FILE = Path(__file__).resolve().parent / "ingest.log"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler(LOG_FILE, encoding="utf-8"),
    ],
)
logger = logging.getLogger("reallife.ingest")


def _card_cache_path(video_id: str) -> Path:
    return CARDS_CACHE_DIR / f"{video_id}.json"


def _save_cards_cache(video: PlaylistVideo, cards: list[dict[str, Any]]) -> None:
    payload = {
        "video": dataclasses.asdict(video),
        "cards": cards,
    }
    _card_cache_path(video.video_id).write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def _load_cards_cache(video_id: str) -> tuple[PlaylistVideo, list[dict[str, Any]]] | None:
    path = _card_cache_path(video_id)
    if not path.exists():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    video = PlaylistVideo(**data["video"])
    cards = data.get("cards") or []
    return video, cards


def sync_all_cache_to_neon(force: bool = False) -> int:
    """Envia todos os arquivos JSON já gerados em ingest/.cache/cards/ para o Neon."""
    files = sorted(CARDS_CACHE_DIR.glob("*.json"))
    if not files:
        logger.info("Nenhum arquivo encontrado em %s.", CARDS_CACHE_DIR)
        return 0

    conn = get_connection()
    ensure_tables(conn)
    already_in_db = set() if force else get_imported_deck_ids(conn)

    synced = 0
    for file in files:
        data = json.loads(file.read_text(encoding="utf-8"))
        video = PlaylistVideo(**data["video"])
        cards = data.get("cards") or []
        if not cards:
            continue
        if video.video_id in already_in_db and not force:
            logger.info("Pulando %s (%s) — já está no Neon.", video.video_id, video.movie_title)
            continue
        upsert_deck_and_cards(conn, video, cards, replace_existing_cards=force)
        synced += 1

    conn.close()
    logger.info("Sincronização concluída: %d decks enviados ao Neon.", synced)
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Importa playlists do YouTube gerando flashcards no Chat Web do Gemini e salvando no Neon."
    )
    parser.add_argument(
        "--playlist",
        default=YOUTUBE_PLAYLIST_URL,
        help="URL de playlist ou aba /videos de canal do YouTube (padrão: @LearnEnglishWithTVSeries/videos).",
    )
    parser.add_argument(
        "--video",
        default="",
        help="URL ou ID de um único vídeo (substitui --playlist).",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=500,
        help="Quantidade máxima de vídeos novos para processar nesta execução (padrão: 500; 0 = todos).",
    )
    parser.add_argument(
        "--backend",
        choices=("cli", "browser"),
        default="cli",
        help="Motor de geração: 'cli' (Gemini CLI oficial com OAuth Google — padrão) ou 'browser' (Playwright).",
    )
    parser.add_argument(
        "--model",
        default="",
        help="Modelo opcional para o Gemini CLI (ex: gemini-2.5-flash). Vazio usa o padrão da conta.",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=3.0,
        help="Pausa em segundos entre vídeos (padrão: 3s no CLI).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Gera os flashcards e salva apenas no cache local JSON, sem conectar ao Neon.",
    )
    parser.add_argument(
        "--sync-cache",
        action="store_true",
        help="Apenas envia os JSONs já presentes em ingest/.cache/cards/ para o Neon.",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Reprocessa vídeos mesmo que já existam no cache ou no Neon.",
    )
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Executa o Chromium em segundo plano (recomendado manter visível para acompanhar).",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    if args.sync_cache:
        return sync_all_cache_to_neon(force=args.force)

    conn = None
    already_in_db: set[str] = set()
    if not args.dry_run:
        if not DATABASE_URL:
            logger.error(
                "DATABASE_URL não configurada no .env. "
                "Configure sua URL do Neon Postgres ou rode com --dry-run para testar."
            )
            return 1
        conn = get_connection()
        ensure_tables(conn)
        already_in_db = get_imported_deck_ids(conn)
        logger.info("Conectado ao Neon (%d decks já importados).", len(already_in_db))

    # 1. Coleta lista de vídeos alvo
    if args.video:
        videos = [fetch_single_video_metadata(args.video)]
    else:
        videos = fetch_playlist_videos(args.playlist)

    # Filtra o que já está no Neon (se não for --force)
    pending: list[PlaylistVideo] = []
    for v in videos:
        if not args.force:
            if not args.dry_run and v.video_id in already_in_db:
                continue
            if args.dry_run and _card_cache_path(v.video_id).exists():
                continue
        pending.append(v)

    if args.limit > 0:
        pending = pending[: args.limit]

    if not pending:
        logger.info("Todos os vídeos da lista já foram importados! Nada pendente.")
        if conn:
            conn.close()
        return 0

    logger.info("Processando %d vídeo(s)...", len(pending))

    def _safe_upsert(video_obj: PlaylistVideo, cards_list: list[dict[str, Any]], replace: bool) -> None:
        nonlocal conn
        for db_attempt in range(1, 3):
            try:
                if conn is None or conn.closed:
                    conn = get_connection()
                upsert_deck_and_cards(conn, video_obj, cards_list, replace_existing_cards=replace)
                return
            except Exception as db_exc:
                logger.warning(
                    "Neon: erro na gravação (tentativa %d/2): %s — reconectando...",
                    db_attempt,
                    db_exc,
                )
                try:
                    if conn is not None:
                        conn.close()
                except Exception:
                    pass
                conn = get_connection()
                if db_attempt == 2:
                    raise

    # 2. Primeiro aproveita qualquer vídeo que já tenha cache local (sem precisar abrir navegador)
    needs_gemini: list[PlaylistVideo] = []
    for video in pending:
        if not args.force:
            cached = _load_cards_cache(video.video_id)
            if cached:
                _cached_video, cached_cards = cached
                logger.info(
                    "Cache local encontrado para '%s' (%d cards) — pulando Gemini.",
                    video.movie_title,
                    len(cached_cards),
                )
                if not args.dry_run:
                    _safe_upsert(video, cached_cards, replace=False)
                continue
        needs_gemini.append(video)

    if not needs_gemini:
        logger.info("Concluído sem precisar abrir o navegador!")
        if conn:
            conn.close()
        return 0

    # 3. Processa vídeo a vídeo (via Gemini CLI oficial ou Playwright browser)
    ok_count = 0
    skip_count = 0
    fail_count = 0

    def _process_video(client: Any, idx: int, video: PlaylistVideo) -> None:
        nonlocal ok_count, skip_count, fail_count
        logger.info(
            "=== [%d/%d] %s (%s) ===",
            idx,
            len(needs_gemini),
            video.movie_title,
            video.video_id,
        )
        try:
            transcript = fetch_video_transcript(video.video_id, force_refresh=args.force)
            if not transcript or len(transcript) < 200:
                skip_count += 1
                logger.warning(
                    "Vídeo '%s' (%s) sem legenda em inglês disponível — pulando.",
                    video.movie_title,
                    video.video_id,
                )
                return

            cards = client.generate_flashcards(
                video_title=video.title,
                movie_title=video.movie_title,
                transcript=transcript,
                duration_seconds=video.duration_seconds,
            )
            _save_cards_cache(video, cards)
            if not args.dry_run:
                _safe_upsert(video, cards, replace=args.force)
            ok_count += 1
        except Exception as exc:
            fail_count += 1
            logger.error("Erro ao processar '%s': %s", video.movie_title, exc)

        if idx < len(needs_gemini) and args.delay > 0:
            logger.info("Aguardando %.1fs antes do próximo vídeo...", args.delay)
            time.sleep(args.delay)

    if args.backend == "cli":
        logger.info("Usando backend Gemini CLI oficial (@google/gemini-cli)...")
        cli_client = GeminiCliClient(model=args.model)
        for idx, video in enumerate(needs_gemini, start=1):
            _process_video(cli_client, idx, video)
    else:
        from playwright.sync_api import sync_playwright

        GEMINI_BROWSER_PROFILE.mkdir(parents=True, exist_ok=True)
        logger.info("Abrindo navegador com perfil: %s", GEMINI_BROWSER_PROFILE)
        with sync_playwright() as p:
            context = p.chromium.launch_persistent_context(
                user_data_dir=str(GEMINI_BROWSER_PROFILE),
                headless=args.headless,
                locale="pt-BR",
                viewport={"width": 1280, "height": 850},
            )
            page = context.pages[0] if context.pages else context.new_page()
            browser_client = GeminiBrowserClient(page)
            for idx, video in enumerate(needs_gemini, start=1):
                _process_video(browser_client, idx, video)
            context.close()

    if conn:
        conn.close()

    logger.info(
        "Ingestão finalizada! Sucesso: %d | Sem legenda: %d | Falhas: %d | Cache: %s",
        ok_count,
        skip_count,
        fail_count,
        CARDS_CACHE_DIR,
    )
    return 0 if fail_count == 0 else 2


if __name__ == "__main__":
    sys.exit(main())
