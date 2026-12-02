"""Login interativo único no Gemini Web (perfil persistente do Playwright).

Abre uma janela visível do navegador apontando para https://gemini.google.com/app.
Você faz login normalmente na sua conta Google e, assim que a caixa de chat do Gemini
aparecer, o perfil fica salvo em `ingest/gemini_browser_profile` para o script de ingestão.
"""

from __future__ import annotations

import logging
import sys
import time

from playwright.sync_api import sync_playwright

from config import GEMINI_AUTHUSER_EMAIL, GEMINI_BROWSER_PROFILE

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger(__name__)


def is_gemini_ready(page) -> bool:
    try:
        url = (page.url or "").lower()
        if "gemini.google.com" not in url or "accounts.google.com" in url:
            return False
        for sel in (
            'rich-textarea div[contenteditable="true"]',
            "div.ql-editor",
            'div[contenteditable="true"][role="textbox"]',
        ):
            loc = page.locator(sel).first
            if loc.count() > 0 and loc.is_visible():
                return True
    except Exception:
        pass
    return False


def main(timeout_sec: int = 600) -> int:
    GEMINI_BROWSER_PROFILE.mkdir(parents=True, exist_ok=True)
    target_url = "https://gemini.google.com/app"
    if GEMINI_AUTHUSER_EMAIL:
        target_url = f"{target_url}?authuser={GEMINI_AUTHUSER_EMAIL}"

    print("=" * 68)
    print("  LOGIN NO GEMINI WEB (PERFIL PERSISTENTE)")
    print(f"  Perfil: {GEMINI_BROWSER_PROFILE}")
    print("=" * 68)
    print("\n1. Uma janela do navegador vai abrir no Gemini.")
    print("2. Faça login na sua conta Google normalmente (incluindo 2FA, se pedir).")
    print("3. Assim que a tela do chat do Gemini carregar, a sessão será salva automaticamente!\n")

    with sync_playwright() as p:
        launch_opts = dict(
            user_data_dir=str(GEMINI_BROWSER_PROFILE),
            headless=False,
            locale="pt-BR",
            viewport={"width": 1280, "height": 850},
        )
        try:
            context = p.chromium.launch_persistent_context(channel="chrome", **launch_opts)
        except Exception:
            context = p.chromium.launch_persistent_context(**launch_opts)
        page = context.pages[0] if context.pages else context.new_page()
        page.goto(target_url, wait_until="domcontentloaded")

        start = time.time()
        logged_in = False
        while (time.time() - start) < timeout_sec:
            if is_gemini_ready(page):
                logged_in = True
                logger.info("Chat do Gemini detectado e pronto! Aguardando 3s para gravar cookies...")
                time.sleep(3.0)
                break
            time.sleep(1.5)

        context.close()

    if logged_in:
        print("\nSessão salva com sucesso! Agora rode: python3 ingest/run_ingest.py --limit 3\n")
        return 0

    print("\nTempo esgotado antes de detectar o chat do Gemini. Tente novamente.\n")
    return 1


if __name__ == "__main__":
    sys.exit(main())
