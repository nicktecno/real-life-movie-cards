"""Gerador de Flashcards via Chat Web do Gemini usando Playwright.

Baseado no fluxo de automação do navegador (Playwright com perfil persistente):
1. Abre uma aba limpa em https://gemini.google.com/app na sessão logada do usuário.
2. Envia a transcrição com timestamps da aula do YouTube pedindo JSON estruturado
   com os flashcards no estilo RealLife English (phrasal verbs, idioms, slang,
   connected speech, exemplo do filme, cloze e timestamps).
3. Aguarda a resposta terminar de streamar e estabilizar.
4. Extrai, valida e normaliza o JSON de flashcards.
"""

from __future__ import annotations

import json
import logging
import platform
import re
import time
from typing import Any

from playwright.sync_api import Page

from config import GEMINI_AUTHUSER_EMAIL

logger = logging.getLogger(__name__)

GEMINI_BASE_URL = "https://gemini.google.com/app"
IS_MAC = platform.system() == "Darwin"

VALID_CATEGORIES = {
    "phrasal_verb",
    "idiom",
    "slang",
    "connected_speech",
    "vocabulary",
    "chunk",
}


def build_flashcards_prompt(video_title: str, movie_title: str, transcript: str) -> str:
    """Monta o prompt pedindo flashcards no estilo RealLife English em JSON estrito."""
    return (
        "Você é um professor especialista em inglês real (estilo RealLife English / Learn English With TV Series) "
        "criando flashcards de alta retenção para brasileiros.\n\n"
        f"AULA: {video_title}\n"
        f"FILME: {movie_title}\n\n"
        "Abaixo está a transcrição da aula com timestamps no formato [MM:SS]. "
        "Extraia entre 15 e 25 flashcards cobrindo EXATAMENTE as expressões, phrasal verbs, idioms, gírias (slang), "
        "word chunks e dicas de connected speech / pronúncia que o professor ensina nesta aula.\n\n"
        "REGRAS OBRIGATÓRIAS:\n"
        "1. Responda APENAS com um array JSON válido dentro de um bloco ```json ... ``` (sem texto antes ou depois).\n"
        "2. Cada objeto do array deve ter EXATAMENTE estas chaves:\n"
        '   - "expression": string (a expressão/phrasal verb/chunk em inglês, ex: "pull your punches")\n'
        '   - "category": uma destas opções exatas: "phrasal_verb" | "idiom" | "slang" | "connected_speech" | "vocabulary" | "chunk"\n'
        '   - "meaning_en": string (definição clara e natural em inglês)\n'
        '   - "meaning_pt": string (tradução/explicação natural em português do Brasil)\n'
        '   - "example_sentence": string (frase real do filme ou exemplo falado na aula contendo a expressão)\n'
        '   - "cloze_sentence": string (a MESMA frase de example_sentence substituindo a expressão-alvo por "___")\n'
        '   - "cloze_answer": string (a parte exata em inglês que preenche o "___" em cloze_sentence)\n'
        '   - "pronunciation_note": string (dica curta em PT-BR sobre connected speech, redução, ritmo ou pronúncia falada na aula; se não houver, dê uma dica prática de pronúncia nativa)\n'
        '   - "clip_start_sec": inteiro (segundo inicial exato no vídeo baseado nos [MM:SS] onde a cena/frase aparece; converta MM:SS para segundos inteiros)\n'
        '   - "clip_end_sec": inteiro (segundo final do trecho, geralmente 6 a 14 segundos depois de clip_start_sec)\n'
        '   - "explanation_start_sec": inteiro ou null (segundo em que o professor começa a explicar essa expressão, baseado nos [MM:SS])\n'
        "3. Não invente timestamps fora da duração da transcrição.\n"
        "4. Evite palavras triviais (ex: 'hello', 'thank you') — foque no que torna o inglês nativo e natural.\n\n"
        "TRANSCRIÇÃO COM TIMESTAMPS:\n"
        f"{transcript}"
    )


def _extract_json_array_text(raw_text: str) -> str:
    """Extrai o trecho JSON (array) mesmo que venha envolto em markdown ou comentários."""
    txt = raw_text.strip()

    # 1. Bloco ```json ... ```
    fenced = re.search(r"```(?:json)?\s*(\[.*?\])\s*```", txt, re.DOTALL | re.IGNORECASE)
    if fenced:
        return fenced.group(1).strip()

    # 2. Primeiro '[' até último ']'
    start = txt.find("[")
    end = txt.rfind("]")
    if start != -1 and end != -1 and end > start:
        return txt[start : end + 1].strip()

    return txt


def _to_int_seconds(value: Any, default: int | None = 0) -> int | None:
    if value is None or value == "":
        return default
    if isinstance(value, (int, float)):
        return max(0, int(value))
    s = str(value).strip()
    # Aceita formato "MM:SS" ou "HH:MM:SS" se o modelo mandar string
    if ":" in s:
        parts = [p for p in s.split(":") if p.isdigit()]
        if len(parts) == 2:
            return int(parts[0]) * 60 + int(parts[1])
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
    digits = re.search(r"\d+", s)
    return int(digits.group(0)) if digits else default


def parse_and_validate_flashcards(
    raw_response: str, max_duration_sec: int = 0
) -> list[dict[str, Any]]:
    """Faz parse e saneamento da resposta JSON do Gemini em flashcards prontos para o Neon."""
    json_str = _extract_json_array_text(raw_response)

    # Remove vírgulas sobrando antes de } ou ] (comum em respostas longas de LLM)
    json_str = re.sub(r",\s*([}\]])", r"\1", json_str)
    parsed = json.loads(json_str)

    if not isinstance(parsed, list):
        raise ValueError("Resposta do Gemini não é um array JSON.")

    seen_exprs: set[str] = set()
    cleaned_cards: list[dict[str, Any]] = []

    for item in parsed:
        if not isinstance(item, dict):
            continue

        expression = str(item.get("expression") or "").strip()
        meaning_en = str(item.get("meaning_en") or "").strip()
        meaning_pt = str(item.get("meaning_pt") or "").strip()
        example = str(item.get("example_sentence") or "").strip()

        if not expression or not (meaning_pt or meaning_en):
            continue

        norm_key = re.sub(r"\s+", " ", expression.lower())
        if norm_key in seen_exprs:
            continue
        seen_exprs.add(norm_key)

        category = str(item.get("category") or "vocabulary").strip().lower()
        if category not in VALID_CATEGORIES:
            category = "vocabulary"

        if not example:
            example = expression

        cloze_answer = str(item.get("cloze_answer") or expression).strip() or expression
        cloze_sentence = str(item.get("cloze_sentence") or "").strip()

        # Garante que cloze_sentence tenha "___"
        if "___" not in cloze_sentence:
            replaced = re.sub(
                re.escape(cloze_answer),
                "___",
                example,
                count=1,
                flags=re.IGNORECASE,
            )
            if "___" in replaced:
                cloze_sentence = replaced
            else:
                replaced_expr = re.sub(
                    re.escape(expression),
                    "___",
                    example,
                    count=1,
                    flags=re.IGNORECASE,
                )
                cloze_sentence = (
                    replaced_expr if "___" in replaced_expr else f"{example} (___)"
                )

        clip_start = _to_int_seconds(item.get("clip_start_sec"), default=0) or 0
        clip_end = _to_int_seconds(item.get("clip_end_sec"), default=clip_start + 10) or (
            clip_start + 10
        )
        expl_start = _to_int_seconds(item.get("explanation_start_sec"), default=None)

        if max_duration_sec > 0:
            clip_start = min(clip_start, max(0, max_duration_sec - 5))
            clip_end = min(clip_end, max_duration_sec)
            if expl_start is not None:
                expl_start = min(expl_start, max(0, max_duration_sec - 5))

        if clip_end < clip_start + 4:
            clip_end = clip_start + 10
        elif clip_end - clip_start > 30:
            clip_end = clip_start + 18

        cleaned_cards.append(
            {
                "expression": expression,
                "category": category,
                "meaning_en": meaning_en or meaning_pt,
                "meaning_pt": meaning_pt or meaning_en,
                "example_sentence": example,
                "cloze_sentence": cloze_sentence,
                "cloze_answer": cloze_answer,
                "pronunciation_note": str(item.get("pronunciation_note") or "").strip(),
                "clip_start_sec": clip_start,
                "clip_end_sec": clip_end,
                "explanation_start_sec": expl_start,
            }
        )

    return cleaned_cards


class GeminiBrowserClient:
    """Interage com o chat do Gemini (gemini.google.com/app) na sessão autenticada do navegador."""

    def __init__(self, page: Page) -> None:
        self.page = page

    def generate_flashcards(
        self,
        video_title: str,
        movie_title: str,
        transcript: str,
        duration_seconds: int = 0,
        timeout_seg: int = 240,
        max_retries: int = 2,
    ) -> list[dict[str, Any]]:
        prompt = build_flashcards_prompt(video_title, movie_title, transcript)

        last_err: Exception | None = None
        for attempt in range(1, max_retries + 1):
            logger.info(
                "Gemini Web: gerando flashcards para '%s' (tentativa %d/%d, prompt=%d chars)...",
                movie_title,
                attempt,
                max_retries,
                len(prompt),
            )
            try:
                if not self._abrir_gemini_chat_limpo():
                    raise RuntimeError(
                        "Não foi possível abrir o campo de texto do Gemini. "
                        "Verifique se a sessão está logada rodando `python3 ingest/login_gemini.py`."
                    )

                texto_anterior = self._extrair_ultimo_texto_modelo()
                respostas_anterior = self._contar_respostas_modelo()

                if not self._inserir_e_enviar_prompt(prompt):
                    raise RuntimeError("Falha ao inserir ou enviar o prompt no chat do Gemini.")

                resposta = self._esperar_resposta(
                    timeout_seg=timeout_seg,
                    texto_anterior=texto_anterior,
                    respostas_anterior=respostas_anterior,
                )
                if not resposta:
                    raise RuntimeError("Gemini não retornou resposta dentro do tempo limite.")

                cards = parse_and_validate_flashcards(
                    resposta, max_duration_sec=duration_seconds
                )
                if len(cards) < 3:
                    raise ValueError(
                        f"Poucos flashcards válidos extraídos ({len(cards)}). Resposta inicial: {resposta[:200]}"
                    )

                logger.info(
                    "Gemini Web: %d flashcards extraídos com sucesso para '%s'!",
                    len(cards),
                    movie_title,
                )
                return cards

            except Exception as exc:
                last_err = exc
                logger.warning(
                    "Gemini Web: tentativa %d/%d falhou para '%s': %s",
                    attempt,
                    max_retries,
                    movie_title,
                    exc,
                )
                time.sleep(3.0)

        raise RuntimeError(
            f"Falha ao gerar flashcards para '{movie_title}' após {max_retries} tentativas: {last_err}"
        )

    def _montar_url_alvo(self) -> str:
        url = GEMINI_BASE_URL
        if GEMINI_AUTHUSER_EMAIL and "authuser=" not in url:
            sep = "&" if "?" in url else "?"
            url = f"{url}{sep}authuser={GEMINI_AUTHUSER_EMAIL}"
        return url

    def _abrir_gemini_chat_limpo(self) -> bool:
        url_alvo = self._montar_url_alvo()
        try:
            self.page.bring_to_front()
        except Exception:
            pass

        current_url = self.page.url or ""
        if "gemini.google.com" not in current_url or "/app/" in current_url:
            logger.info("Gemini Web: abrindo chat limpo em %s", url_alvo)
            self.page.goto(url_alvo, wait_until="domcontentloaded", timeout=45000)
            time.sleep(2.5)
        else:
            self._garantir_chat_limpo(url_alvo)

        for _ in range(15):
            if "accounts.google.com" in (self.page.url or ""):
                logger.error("Sessão Google expirada! Rode `python3 ingest/login_gemini.py`.")
                return False
            if self._encontrar_caixa_texto() is not None:
                return True
            time.sleep(1.0)

        self.page.reload(wait_until="domcontentloaded", timeout=35000)
        time.sleep(2.5)
        return self._encontrar_caixa_texto() is not None

    def _garantir_chat_limpo(self, url_alvo: str) -> None:
        if self._contar_respostas_modelo() == 0:
            return
        clicked = self.page.evaluate(
            """() => {
                const selectors = [
                    'button[aria-label*="Novo chat" i]',
                    'button[aria-label*="New chat" i]',
                    'a[aria-label*="Novo chat" i]',
                    'a[aria-label*="New chat" i]',
                    '[data-test-id*="new-chat" i]',
                    'a[href="/app"]'
                ];
                for (const sel of selectors) {
                    const el = document.querySelector(sel);
                    if (el && (el.offsetWidth > 0 || el.offsetHeight > 0)) {
                        el.click();
                        return true;
                    }
                }
                return false;
            }"""
        )
        if clicked:
            time.sleep(1.5)
            if self._contar_respostas_modelo() == 0:
                return

        self.page.goto(url_alvo, wait_until="domcontentloaded", timeout=35000)
        time.sleep(2.5)

    def _encontrar_caixa_texto(self) -> Any | None:
        seletores = [
            'rich-textarea div[contenteditable="true"]',
            "div.ql-editor",
            'div[contenteditable="true"][role="textbox"]',
            'div[contenteditable="true"]',
            'textarea[aria-label*="prompt"]',
            'textarea[aria-label*="Gemini"]',
            "textarea",
        ]
        for sel in seletores:
            try:
                loc = self.page.locator(sel).first
                if loc.count() > 0 and loc.is_visible():
                    return loc
            except Exception:
                continue
        return None

    def _inserir_e_enviar_prompt(self, texto: str) -> bool:
        caixa = self._encontrar_caixa_texto()
        if not caixa:
            return False

        caixa.scroll_into_view_if_needed()
        caixa.click()
        time.sleep(0.3)

        cmd_key = "Meta" if IS_MAC else "Control"
        self.page.keyboard.press(f"{cmd_key}+A")
        time.sleep(0.1)
        self.page.keyboard.press("Backspace")
        time.sleep(0.2)

        inserido = False

        # Método 1: Paste event (mais rápido e confiável para transcrições grandes)
        try:
            self.page.evaluate(
                """(val) => {
                    const el = document.querySelector('rich-textarea div[contenteditable="true"], div.ql-editor, div[contenteditable="true"]');
                    if (el) {
                        el.focus();
                        const dt = new DataTransfer();
                        dt.setData('text/plain', val);
                        const ev = new ClipboardEvent('paste', {
                            clipboardData: dt,
                            bubbles: true,
                            cancelable: true,
                            composed: true
                        });
                        el.dispatchEvent(ev);
                        el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
                    }
                }""",
                texto,
            )
            time.sleep(0.8)
            if len((caixa.inner_text() or "").strip()) > 100:
                inserido = True
        except Exception as exc:
            logger.debug("Gemini Web: paste event falhou: %s", exc)

        # Método 2: locator.fill nativo
        if not inserido:
            try:
                caixa.fill(texto)
                time.sleep(0.8)
                if len((caixa.inner_text() or "").strip()) > 100:
                    inserido = True
            except Exception as exc:
                logger.debug("Gemini Web: locator.fill falhou: %s", exc)

        if not inserido:
            logger.error("Gemini Web: não foi possível inserir o texto na caixa.")
            return False

        time.sleep(0.6)

        btn_send = self._encontrar_botao_enviar()
        if btn_send:
            try:
                btn_send.click(timeout=5000)
                time.sleep(1.5)
                return True
            except Exception as exc:
                logger.debug("Gemini Web: clique no botão enviar falhou: %s", exc)

        caixa.focus()
        self.page.keyboard.press("Enter")
        time.sleep(1.5)
        return True

    def _encontrar_botao_enviar(self) -> Any | None:
        seletores = [
            "button.send-button",
            'button[aria-label*="Enviar mensagem"]',
            'button[aria-label*="Enviar"]',
            'button[aria-label*="Send message"]',
            'button[aria-label*="Send prompt"]',
            'button[aria-label*="Send"]',
            'button[data-test-id="send-button"]',
            "div.send-button-container button",
        ]
        for sel in seletores:
            try:
                loc = self.page.locator(sel)
                for i in range(loc.count()):
                    btn = loc.nth(i)
                    if btn.is_visible() and btn.get_attribute("aria-disabled") != "true":
                        return btn
            except Exception:
                continue
        return None

    def _contar_respostas_modelo(self) -> int:
        try:
            return int(
                self.page.evaluate(
                    """() => {
                        const selectors = [
                            'model-response',
                            '[data-test-id="model-response"]',
                            '.model-response',
                            'div.response-container',
                            'div[data-message-author-role="model"]',
                            'message-content.model-response-text'
                        ];
                        for (const sel of selectors) {
                            const found = document.querySelectorAll(sel);
                            if (found.length > 0) return found.length;
                        }
                        return 0;
                    }"""
                )
            )
        except Exception:
            return 0

    def _extrair_ultimo_texto_modelo(self) -> str:
        try:
            texto = self.page.evaluate(
                """() => {
                    const selectors = [
                        'model-response',
                        '[data-test-id="model-response"]',
                        '.model-response',
                        'div.response-container',
                        'div[data-message-author-role="model"]'
                    ];
                    const nodes = [...document.querySelectorAll(selectors.join(', '))].filter(el => {
                        return !el.closest('user-query, .user-query, [data-message-author-role="user"]');
                    });
                    if (nodes.length === 0) return '';
                    const last = nodes[nodes.length - 1];

                    // Se houver bloco <code> de JSON dentro da última resposta, prioriza-o para evitar ruído da UI
                    const codeBlocks = [...last.querySelectorAll('pre code, code-block code')];
                    for (const cb of codeBlocks) {
                        const t = (cb.innerText || cb.textContent || '').trim();
                        if (t.startsWith('[') && t.includes('"expression"')) {
                            return t;
                        }
                    }

                    const textNode = last.querySelector(
                        '.model-response-text, message-content, markdown-renderer, div.markdown'
                    );
                    return ((textNode || last).innerText || (textNode || last).textContent || '').trim();
                }"""
            )
            return (texto or "").strip()
        except Exception:
            return ""

    def _esperar_resposta(
        self,
        timeout_seg: int = 240,
        texto_anterior: str = "",
        respostas_anterior: int = 0,
    ) -> str:
        inicio = time.time()
        ultimo_log = time.time()
        resposta_estavel = ""
        estavel_contagem = 0
        geracao_iniciada = False

        time.sleep(3.0)

        while (time.time() - inicio) < timeout_seg:
            gerando = bool(
                self.page.evaluate(
                    """() => {
                        function visible(el) {
                            if (!el) return false;
                            const s = window.getComputedStyle(el);
                            return s.display !== 'none' && s.visibility !== 'hidden' && (el.offsetWidth > 0 || el.offsetHeight > 0);
                        }
                        const stop = document.querySelector(
                            'button[aria-label*="Interromper" i], button[aria-label*="Stop" i], button[aria-label*="Parar" i]'
                        );
                        if (visible(stop)) return true;
                        for (const sp of document.querySelectorAll('.streaming, .loading-indicator, mat-progress-spinner')) {
                            if (visible(sp)) return true;
                        }
                        return false;
                    }"""
                )
            )
            if gerando:
                geracao_iniciada = True

            respostas_atual = self._contar_respostas_modelo()
            texto_atual = self._extrair_ultimo_texto_modelo()

            if (time.time() - ultimo_log) >= 15:
                ultimo_log = time.time()
                logger.info(
                    "Gemini Web: aguardando resposta... (gerando=%s, chars=%d)",
                    gerando,
                    len(texto_atual),
                )

            tem_nova = respostas_atual > respostas_anterior or (
                bool(texto_atual) and texto_atual != texto_anterior
            )

            if not tem_nova and not gerando and not geracao_iniciada and (time.time() - inicio) >= 20:
                logger.warning("Gemini Web: nenhuma resposta detectada após 20s.")
                break

            if tem_nova and len(texto_atual) >= 40:
                copiar_visivel = bool(
                    self.page.evaluate(
                        """() => {
                            const responses = document.querySelectorAll(
                                'model-response, [data-test-id="model-response"], .model-response, div.response-container'
                            );
                            if (responses.length === 0) return false;
                            const last = responses[responses.length - 1];
                            const btn = last.querySelector(
                                'button[aria-label*="Copiar" i], button[aria-label*="Copy" i], button[data-test-id="copy-button"]'
                            );
                            return !!(btn && (btn.offsetWidth > 0 || btn.offsetHeight > 0));
                        }"""
                    )
                )

                if texto_atual == resposta_estavel:
                    estavel_contagem += 1
                    if (not gerando and (copiar_visivel or estavel_contagem >= 3)) or estavel_contagem >= 5:
                        return texto_atual
                else:
                    estavel_contagem = 0
                resposta_estavel = texto_atual

            time.sleep(1.5)

        if resposta_estavel and resposta_estavel != texto_anterior:
            return resposta_estavel
        return ""
