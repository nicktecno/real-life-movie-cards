"""Extração de playlists e legendas com timestamps do YouTube via yt-dlp."""

from __future__ import annotations

import json
import logging
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from config import TRANSCRIPTS_CACHE_DIR

logger = logging.getLogger(__name__)


@dataclass
class PlaylistVideo:
    video_id: str
    playlist_id: str
    playlist_order: int
    title: str
    movie_title: str
    channel_name: str
    thumbnail_url: str
    duration_seconds: int


def _resolve_yt_dlp() -> str:
    found = shutil.which("yt-dlp")
    if found:
        return found
    for candidate in ("/opt/homebrew/bin/yt-dlp", "/usr/local/bin/yt-dlp"):
        if Path(candidate).exists():
            return candidate
    raise RuntimeError(
        "yt-dlp não encontrado no PATH. Instale com `brew install yt-dlp` ou `pip install yt-dlp`."
    )


def extract_movie_title(video_title: str) -> str:
    """Extrai um nome limpo do filme a partir dos títulos típicos do canal Learn English With TV Series."""
    cleaned = video_title.strip()

    # Ex: Learn English With Movies | "Notting Hill" with Julia Roberts
    quoted = re.search(r'"([^"]{2,60})"', cleaned)
    if quoted:
        return quoted.group(1).strip()

    # Remove prefixos comuns do canal
    patterns = [
        r"^Learn\s+English\s+(?:With|Through)\s+(?:Movies|TV\s+Series|Disney\s+Movies)?\s*[:|\-—]*\s*",
        r"^English\s+Lessons?\s+with\s+",
        r"^Test\s+Your\s+English\s+with\s+",
    ]
    for pat in patterns:
        cleaned = re.sub(pat, "", cleaned, flags=re.IGNORECASE).strip()

    # Remove sufixos redundantes tipo "| RealLife English"
    cleaned = re.sub(r"\s*[\|\-—]\s*RealLife\s+English.*$", "", cleaned, flags=re.IGNORECASE).strip()
    cleaned = cleaned.strip("|-—: ")
    return cleaned or video_title.strip()


def extract_playlist_id(playlist_url: str) -> str:
    match = re.search(r"[?&]list=([A-Za-z0-9_-]+)", playlist_url)
    if match:
        return match.group(1)
    chan = re.search(r"/@([A-Za-z0-9_.-]+)", playlist_url)
    if chan:
        return f"channel-{chan.group(1)}"
    return "custom"


def extract_video_id(video_url_or_id: str) -> str:
    val = video_url_or_id.strip()
    if re.fullmatch(r"[A-Za-z0-9_-]{11}", val):
        return val
    match = re.search(r"(?:v=|youtu\.be/|shorts/)([A-Za-z0-9_-]{11})", val)
    if match:
        return match.group(1)
    raise ValueError(f"Não foi possível extrair o videoId de: {video_url_or_id}")


def fetch_playlist_videos(playlist_url: str, max_items: int = 0) -> list[PlaylistVideo]:
    """Lista vídeos públicos/disponíveis de uma playlist ou aba /videos de canal no YouTube."""
    yt_dlp = _resolve_yt_dlp()
    playlist_id = extract_playlist_id(playlist_url)

    logger.info("Listando vídeos de: %s (max_items=%s)", playlist_url, max_items or "todos")
    cmd = [
        yt_dlp,
        "--flat-playlist",
        "--dump-single-json",
        "--no-warnings",
    ]
    if max_items > 0:
        cmd.extend(["--playlist-end", str(max_items)])
    cmd.append(playlist_url)

    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(proc.stdout)
    entries: list[dict[str, Any]] = data.get("entries") or []

    videos: list[PlaylistVideo] = []
    for idx, entry in enumerate(entries, start=1):
        if not entry:
            continue
        vid = (entry.get("id") or "").strip()
        title = (entry.get("title") or "").strip()

        # Ignora vídeos privados, deletados ou indisponíveis
        if not vid or not title or title in ("[Deleted video]", "[Private video]", "NA"):
            logger.debug("Pulando item indisponível na posição %d (%s)", idx, vid)
            continue

        thumbs = entry.get("thumbnails") or []
        thumbnail_url = (
            thumbs[-1].get("url")
            if thumbs and isinstance(thumbs[-1], dict) and thumbs[-1].get("url")
            else f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"
        )
        duration = int(entry.get("duration") or 0)
        channel = (
            entry.get("channel")
            or entry.get("uploader")
            or data.get("channel")
            or "Learn English With TV Series"
        )

        videos.append(
            PlaylistVideo(
                video_id=vid,
                playlist_id=playlist_id,
                playlist_order=idx,
                title=title,
                movie_title=extract_movie_title(title),
                channel_name=str(channel),
                thumbnail_url=str(thumbnail_url),
                duration_seconds=duration,
            )
        )

    logger.info("Encontrados %d vídeos disponíveis na playlist.", len(videos))
    return videos


def fetch_single_video_metadata(video_url_or_id: str) -> PlaylistVideo:
    """Busca metadados de um único vídeo do YouTube."""
    yt_dlp = _resolve_yt_dlp()
    vid = extract_video_id(video_url_or_id)
    url = f"https://www.youtube.com/watch?v={vid}"

    proc = subprocess.run(
        [yt_dlp, "--dump-single-json", "--skip-download", "--no-warnings", url],
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(proc.stdout)
    title = (data.get("title") or vid).strip()
    return PlaylistVideo(
        video_id=vid,
        playlist_id="single",
        playlist_order=0,
        title=title,
        movie_title=extract_movie_title(title),
        channel_name=str(data.get("channel") or data.get("uploader") or "Learn English With TV Series"),
        thumbnail_url=str(data.get("thumbnail") or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"),
        duration_seconds=int(data.get("duration") or 0),
    )


def format_timestamp(seconds: float) -> str:
    total = max(0, int(seconds))
    m, s = divmod(total, 60)
    return f"{m:02d}:{s:02d}"


def parse_json3_transcript(json3_data: dict[str, Any]) -> list[tuple[int, str]]:
    """Converte legenda json3 do YouTube em lista de (segundos, texto)."""
    segments: list[tuple[int, str]] = []
    last_text = ""

    for event in json3_data.get("events", []):
        segs = event.get("segs")
        if not segs:
            continue
        raw = "".join(str(s.get("utf8", "")) for s in segs)
        text = re.sub(r"\s+", " ", raw).strip()
        if not text or text == last_text:
            continue
        start_sec = int(event.get("tStartMs", 0)) // 1000
        segments.append((start_sec, text))
        last_text = text

    return segments


def parse_vtt_transcript(vtt_text: str) -> list[tuple[int, str]]:
    """Fallback para legendas no formato WebVTT."""
    segments: list[tuple[int, str]] = []
    blocks = re.split(r"\n\s*\n", vtt_text)
    last_text = ""
    ts_re = re.compile(r"(?:(\d+):)?(\d{2}):(\d{2})\.\d+\s*-->")

    for block in blocks:
        lines = [line.strip() for line in block.splitlines() if line.strip()]
        if not lines:
            continue
        ts_match = None
        text_lines: list[str] = []
        for line in lines:
            m = ts_re.search(line)
            if m and ts_match is None:
                ts_match = m
                continue
            if ts_match is not None:
                clean = re.sub(r"<[^>]+>", "", line).strip()
                if clean:
                    text_lines.append(clean)
        if not ts_match or not text_lines:
            continue
        h = int(ts_match.group(1) or 0)
        m_val = int(ts_match.group(2))
        s_val = int(ts_match.group(3))
        sec = h * 3600 + m_val * 60 + s_val
        joined = re.sub(r"\s+", " ", " ".join(text_lines)).strip()
        if joined and joined != last_text:
            segments.append((sec, joined))
            last_text = joined

    return segments


def condense_transcript(
    segments: list[tuple[int, str]], max_chars: int = 26000
) -> str:
    """Agrupa falas próximas em blocos com [MM:SS] e limita tamanho se o vídeo for muito longo."""
    if not segments:
        return ""

    lines: list[str] = []
    bucket_start = segments[0][0]
    bucket_texts: list[str] = []

    for sec, text in segments:
        if bucket_texts and (sec - bucket_start >= 12 or sum(len(t) for t in bucket_texts) > 220):
            lines.append(f"[{format_timestamp(bucket_start)}] {' '.join(bucket_texts)}")
            bucket_start = sec
            bucket_texts = [text]
        else:
            bucket_texts.append(text)

    if bucket_texts:
        lines.append(f"[{format_timestamp(bucket_start)}] {' '.join(bucket_texts)}")

    full = "\n".join(lines)
    if len(full) <= max_chars:
        return full

    # Se exceder, mantém início + meio + fim proporcionalmente
    logger.warning(
        "Transcrição muito longa (%d chars) — truncando de forma limpa para %d chars.",
        len(full),
        max_chars,
    )
    return full[:max_chars] + "\n...[transcrição truncada]"


def fetch_video_transcript(video_id: str, force_refresh: bool = False) -> str:
    """Baixa (com cache local) a legenda em inglês com timestamps de um vídeo."""
    cache_file = TRANSCRIPTS_CACHE_DIR / f"{video_id}.txt"
    if cache_file.exists() and not force_refresh:
        cached = cache_file.read_text(encoding="utf-8").strip()
        if cached:
            return cached

    yt_dlp = _resolve_yt_dlp()
    url = f"https://www.youtube.com/watch?v={video_id}"

    with tempfile.TemporaryDirectory(prefix="rl_sub_") as tmp_dir:
        out_tpl = str(Path(tmp_dir) / "%(id)s")
        subprocess.run(
            [
                yt_dlp,
                "--skip-download",
                "--write-sub",
                "--write-auto-sub",
                "--sub-lang",
                "en-orig,en,en-US,en-GB",
                "--sub-format",
                "json3/vtt",
                "--no-warnings",
                "-o",
                out_tpl,
                url,
            ],
            capture_output=True,
            text=True,
            check=False,
        )

        tmp_path = Path(tmp_dir)
        json3_files = sorted(tmp_path.glob(f"{video_id}*.json3"))
        vtt_files = sorted(tmp_path.glob(f"{video_id}*.vtt"))

        segments: list[tuple[int, str]] = []
        # Prefere en-orig ou legenda manual em vez de auto-traduzida
        preferred_json3 = sorted(
            json3_files,
            key=lambda p: (0 if "en-orig" in p.name else (1 if ".en." in p.name else 2)),
        )
        if preferred_json3:
            data = json.loads(preferred_json3[0].read_text(encoding="utf-8"))
            segments = parse_json3_transcript(data)
        elif vtt_files:
            segments = parse_vtt_transcript(vtt_files[0].read_text(encoding="utf-8"))

    transcript = condense_transcript(segments)
    if transcript:
        cache_file.write_text(transcript, encoding="utf-8")
    return transcript
