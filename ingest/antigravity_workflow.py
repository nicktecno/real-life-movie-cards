"""Workflow nativo do Antigravity para gerar flashcards em paralelo (model='flash') e gravar no Neon."""

import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(WORKSPACES[0]) if WORKSPACES else Path.cwd()
VENV_PYTHON = str(ROOT / "ingest" / ".venv" / "bin" / "python")
HELPER = str(ROOT / "ingest" / "workflow_helper.py")

PLAYLIST_URL = args.get(
    "playlist", "https://www.youtube.com/@LearnEnglishWithTVSeries/videos"
)
SINGLE_VIDEO = args.get("video", "")
LIMIT = int(args.get("limit", 500))
BATCH_SIZE = max(1, min(int(args.get("batch_size", 5)), 8))

FLASHCARDS_SCHEMA = {
    "type": "object",
    "properties": {
        "cards": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "expression": {"type": "string"},
                    "category": {
                        "type": "string",
                        "enum": [
                            "phrasal_verb",
                            "idiom",
                            "slang",
                            "connected_speech",
                            "vocabulary",
                            "chunk",
                        ],
                    },
                    "meaning_en": {"type": "string"},
                    "meaning_pt": {"type": "string"},
                    "example_sentence": {"type": "string"},
                    "cloze_sentence": {"type": "string"},
                    "cloze_answer": {"type": "string"},
                    "pronunciation_note": {"type": "string"},
                    "clip_start_sec": {"type": "integer"},
                    "clip_end_sec": {"type": "integer"},
                    "explanation_start_sec": {"type": ["integer", "null"]},
                },
                "required": [
                    "expression",
                    "category",
                    "meaning_en",
                    "meaning_pt",
                    "example_sentence",
                    "cloze_sentence",
                    "cloze_answer",
                    "pronunciation_note",
                    "clip_start_sec",
                    "clip_end_sec",
                ],
            },
        }
    },
    "required": ["cards"],
}


def run_helper(cmd_args):
    proc = subprocess.run(
        [VENV_PYTHON, HELPER, *cmd_args],
        capture_output=True,
        text=True,
        check=True,
        cwd=str(ROOT),
    )
    return json.loads(proc.stdout.strip())


def build_prompt(video, transcript):
    return (
        "IMPORTANT: Do NOT call any tools except `finish`. You already have the complete transcript below.\n\n"
        "Você é um professor especialista em inglês real (estilo RealLife English / Learn English With TV Series) "
        "criando flashcards de alta retenção para brasileiros.\n\n"
        f"AULA: {video['title']}\n"
        f"FILME/SÉRIE: {video['movie_title']}\n"
        f"DURAÇÃO (seg): {video.get('duration_seconds', 0)}\n\n"
        "Abaixo está a transcrição completa com timestamps [MM:SS].\n"
        "Extraia entre 15 e 25 flashcards cobrindo EXATAMENTE os phrasal verbs, idioms, gírias (slang), "
        "word chunks, vocabulário avançado e dicas de connected speech / pronúncia ensinados nesta aula.\n\n"
        "REGRAS:\n"
        "- `cloze_sentence` deve ser igual a `example_sentence` trocando a expressão-alvo por `___`.\n"
        "- `cloze_answer` deve ser o trecho exato em inglês que preenche o `___`.\n"
        "- `meaning_pt` e `pronunciation_note` devem ser escritos em português do Brasil natural e prático.\n"
        "- `clip_start_sec` e `clip_end_sec` devem ser inteiros em segundos convertidos a partir dos [MM:SS] da transcrição (clip_end_sec cerca de 6 a 14s após clip_start_sec).\n"
        "- `explanation_start_sec`: segundo inteiro onde o professor explica a expressão (ou null).\n"
        "- Evite palavras triviais (hello, thank you) e foque em inglês natural/nativo.\n"
        "- Chame `finish` imediatamente com `{\"cards\": [...]}`.\n\n"
        f"TRANSCRIÇÃO:\n{transcript}"
    )


phase("Discover pending videos")
list_cmd = ["list-pending", "--playlist", PLAYLIST_URL, "--limit", str(LIMIT)]
if SINGLE_VIDEO:
    list_cmd.extend(["--video", SINGLE_VIDEO])

discovery = run_helper(list_cmd)
pending_videos = discovery["pending"]
log(
    f"Neon já possui {discovery['already_in_db']} decks "
    f"(+{discovery['synced_from_cache']} sincronizados do cache). "
    f"Pendentes neste lote: {len(pending_videos)}."
)

if not pending_videos:
    log("Nenhum vídeo pendente!")
else:
    total_ok = 0
    total_skipped = 0
    total_failed = 0
    total_cards = 0

    total_batches = (len(pending_videos) + BATCH_SIZE - 1) // BATCH_SIZE

    for b_idx in range(total_batches):
        batch = pending_videos[b_idx * BATCH_SIZE : (b_idx + 1) * BATCH_SIZE]
        phase(f"Batch {b_idx + 1}/{total_batches} ({len(batch)} videos)")

        # 1. Baixa legendas do lote atual (rápido e local)
        ready_items = []
        for video in batch:
            try:
                tr_res = run_helper(["fetch-transcript", f"--video-id={video['video_id']}"])
                if not tr_res.get("ok"):
                    total_skipped += 1
                    log(f"[SKIP] {video['movie_title']} ({video['video_id']}): sem legenda em inglês")
                    continue
                ready_items.append((video, tr_res["transcript"]))
            except Exception as exc:
                total_failed += 1
                log(f"[ERR transcript] {video['movie_title']} ({video['video_id']}): {exc}")

        if not ready_items:
            continue

        # 2. Gera flashcards em paralelo com Flash agents
        async def generate_one(item):
            video, transcript = item
            try:
                res = await agent(
                    build_prompt(video, transcript),
                    schema=FLASHCARDS_SCHEMA,
                    role=f"Cards: {video['movie_title'][:32]}",
                    type_name="research",
                    model="flash",
                )
                return {"ok": True, "video": video, "cards": res.get("cards", [])}
            except Exception as exc:
                return {"ok": False, "video": video, "error": str(exc)}

        results = await parallel(ready_items, generate_one)

        # 3. Valida, salva cache e grava no Neon Postgres
        quota_hit = False
        for r in results:
            video = r["video"]
            if not r["ok"]:
                total_failed += 1
                err_txt = str(r["error"])
                log(f"[ERR agent] {video['movie_title']} ({video['video_id']}): {err_txt}")
                if "429" in err_txt or "RESOURCE_EXHAUSTED" in err_txt or "quota" in err_txt.lower():
                    quota_hit = True
                continue

            cards = r["cards"]
            if len(cards) < 3:
                total_failed += 1
                log(f"[ERR cards] {video['movie_title']}: apenas {len(cards)} cards retornados")
                continue

            try:
                with tempfile.NamedTemporaryFile(
                    mode="w", suffix=".json", delete=False, encoding="utf-8"
                ) as tmp:
                    json.dump({"video": video, "cards": cards}, tmp, ensure_ascii=False)
                    tmp_path = tmp.name

                saved = run_helper(["save-cards", f"--payload-file={tmp_path}"])
                Path(tmp_path).unlink(missing_ok=True)
                total_ok += 1
                total_cards += int(saved["inserted"])
                log(
                    f"[OK] {saved['movie_title']} ({saved['video_id']}): "
                    f"{saved['inserted']} flashcards salvos no Neon"
                )
            except Exception as exc:
                total_failed += 1
                log(f"[ERR save] {video['movie_title']} ({video['video_id']}): {exc}")

        log(
            f"Progresso acumulado: {total_ok} decks OK ({total_cards} cards) | "
            f"{total_skipped} sem legenda | {total_failed} falhas"
        )
        if quota_hit:
            log("Cota temporária (HTTP 429) atingida — encerrando lote de forma limpa para retomar depois.")
            break

    log(
        f"FINALIZADO! Decks salvos: {total_ok} ({total_cards} flashcards) | "
        f"Sem legenda: {total_skipped} | Falhas: {total_failed}"
    )

