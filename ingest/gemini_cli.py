"""Gerador de Flashcards via Gemini CLI oficial (@google/gemini-cli).

Usa a autenticação OAuth oficial da conta Google no CLI `gemini` (sem precisar
de GEMINI_API_KEY e sem abrir navegador controlado por Playwright).
"""

from __future__ import annotations

import logging
import os
import shutil
import subprocess
import time
from pathlib import Path
from typing import Any

from gemini_browser import build_flashcards_prompt, parse_and_validate_flashcards

logger = logging.getLogger(__name__)


def resolve_gemini_bin() -> str:
    """Encontra o binário `gemini` no PATH ou em instalações nvm/Homebrew."""
    found = shutil.which("gemini")
    if found:
        return found

    candidates: list[Path] = [
        Path("/opt/homebrew/bin/gemini"),
        Path("/usr/local/bin/gemini"),
    ]
    nvm_versions = Path.home() / ".nvm" / "versions" / "node"
    if nvm_versions.exists():
        for version_dir in sorted(nvm_versions.iterdir(), reverse=True):
            candidates.append(version_dir / "bin" / "gemini")

    for cand in candidates:
        if cand.exists() and os.access(cand, os.X_OK):
            return str(cand)

    raise RuntimeError(
        "Binário `gemini` não encontrado. Instale com: npm install -g @google/gemini-cli"
    )


class GeminiCliClient:
    """Chama o CLI oficial `gemini` em modo não-interativo (stdin -> stdout)."""

    def __init__(self, model: str = "") -> None:
        self.gemini_bin = resolve_gemini_bin()
        self.model = model.strip()
        # Garante que o diretório do node/gemini esteja no PATH do subprocesso
        bin_dir = str(Path(self.gemini_bin).parent)
        self._env = os.environ.copy()
        self._env["PATH"] = f"{bin_dir}:{self._env.get('PATH', '')}"

    def generate_flashcards(
        self,
        video_title: str,
        movie_title: str,
        transcript: str,
        duration_seconds: int = 0,
        timeout_seg: int = 180,
        max_retries: int = 3,
    ) -> list[dict[str, Any]]:
        prompt = build_flashcards_prompt(video_title, movie_title, transcript)

        cmd = [
            self.gemini_bin,
            "-p",
            "Responda estritamente seguindo as instruções recebidas via entrada padrão.",
            "--output-format",
            "text",
            "--skip-trust",
        ]
        if self.model:
            cmd.extend(["-m", self.model])

        last_err: Exception | None = None
        for attempt in range(1, max_retries + 1):
            logger.info(
                "Gemini CLI: gerando flashcards para '%s' (tentativa %d/%d, prompt=%d chars)...",
                movie_title,
                attempt,
                max_retries,
                len(prompt),
            )
            try:
                proc = subprocess.run(
                    cmd,
                    input=prompt,
                    capture_output=True,
                    text=True,
                    timeout=timeout_seg,
                    env=self._env,
                )

                stdout = (proc.stdout or "").strip()
                stderr = (proc.stderr or "").strip()

                if proc.returncode != 0:
                    low_err = (stderr + "\n" + stdout).lower()
                    if any(
                        tok in low_err
                        for tok in ("429", "quota", "rate limit", "resource_exhausted")
                    ):
                        wait = 30 * attempt
                        logger.warning(
                            "Gemini CLI: limite temporário atingido — aguardando %ds...",
                            wait,
                        )
                        time.sleep(wait)
                        last_err = RuntimeError(f"Rate limit/quota: {stderr[:300]}")
                        continue
                    raise RuntimeError(
                        f"gemini CLI retornou código {proc.returncode}: {stderr[:400] or stdout[:400]}"
                    )

                if not stdout:
                    raise RuntimeError(f"gemini CLI retornou saída vazia. stderr: {stderr[:300]}")

                cards = parse_and_validate_flashcards(
                    stdout, max_duration_sec=duration_seconds
                )
                if len(cards) < 3:
                    raise ValueError(
                        f"Poucos flashcards válidos extraídos ({len(cards)}). Início: {stdout[:220]}"
                    )

                logger.info(
                    "Gemini CLI: %d flashcards extraídos com sucesso para '%s'!",
                    len(cards),
                    movie_title,
                )
                return cards

            except Exception as exc:
                last_err = exc
                logger.warning(
                    "Gemini CLI: tentativa %d/%d falhou para '%s': %s",
                    attempt,
                    max_retries,
                    movie_title,
                    exc,
                )
                time.sleep(4.0 * attempt)

        raise RuntimeError(
            f"Falha ao gerar flashcards via Gemini CLI para '{movie_title}' após {max_retries} tentativas: {last_err}"
        )
