# RealLife Movie Cards

App em **Next.js (App Router) + Neon Postgres + Vercel** com flashcards no estilo **RealLife English** gerados a partir da playlist **Learn English with Movies** (`Learn English With TV Series`) usando o seu próprio **chat web do Gemini via Python + Playwright** (sem precisar de `GEMINI_API_KEY`).

## O que o app faz

- **Clipes no timestamp exato:** player oficial do YouTube embutido tocando somente o trecho da cena (`start` → `end`), com botão de repetir (`R`), velocidade `0.75x / 1x`, salto para a explicação do professor e pronúncia isolada (Web Speech API).
- **Liberação por vídeo assistido + Memória de Longo Prazo (FSRS):** cada aula possui um botão **"Marcar vídeo como assistido e liberar palavras"** salvo no **Neon Postgres**. Cada palavra estudada (múltipla escolha) entra automaticamente no deck global de repetição espaçada (`ts-fsrs`) — acertos avançam o intervalo (`Bom`), erros reaparecem na sessão e agendam reforço (`Errei`).
- **Ingestor retomável com cache local:** cada filme gerado é salvo primeiro em `ingest/.cache/cards/<videoId>.json` e depois gravado no Neon. Se parar no meio, continua exatamente de onde parou.

---

## 1. Configurar o banco Neon Postgres

1. Copie o arquivo de ambiente:
   ```bash
   cp .env.example .env
   ```
2. Preencha `DATABASE_URL` com a string de conexão do seu banco **Neon Postgres**.
3. Crie as tabelas no Neon:
   ```bash
   npm install
   npm run db:push
   ```

---

## 2. Configurar o ingestor Python (Playwright + Gemini Web)

Crie um ambiente virtual dentro de `ingest/` e instale as dependências:

```bash
python3 -m venv ingest/.venv
source ingest/.venv/bin/activate
pip install -r ingest/requirements.txt
playwright install chromium
```

### Fazer login uma única vez no chat do Gemini

```bash
python ingest/login_gemini.py
```

Uma janela do navegador será aberta em `https://gemini.google.com/app`. Faça login na sua conta Google normalmente — a sessão persistente ficará salva em `ingest/gemini_browser_profile/`.

*(Opcional: se quiser reaproveitar o perfil já logado de outro projeto, basta definir `GEMINI_BROWSER_PROFILE=/caminho/do/perfil` no `.env`.)*

### Importar os filmes da playlist

```bash
# Testar primeiro com os 3 primeiros filmes da playlist "Learn English with Movies"
python ingest/run_ingest.py --limit 3

# Importar toda a playlist (145 filmes — pula automaticamente o que já foi importado)
python ingest/run_ingest.py

# Importar um vídeo avulso (ex: Spider-Man: No Way Home)
python ingest/run_ingest.py --video https://www.youtube.com/watch?v=sHHX4lCbTRs

# Importar outra playlist (ex: Learn English With Disney Movies)
python ingest/run_ingest.py --playlist "https://www.youtube.com/playlist?list=PLlpAWCqcstzpkZomfDM5P2gwO4dgP0o_5"

# Se quiser testar a geração antes de configurar o Neon (salva só no cache local):
python ingest/run_ingest.py --limit 1 --dry-run

# Depois, subir todo o cache local para o Neon sem reabrir o Gemini:
python ingest/run_ingest.py --sync-cache
```

---

## 3. Rodar localmente & publicar na Vercel

```bash
npm run dev
```

Para publicar na **Vercel**:
1. Suba o repositório para o GitHub, importe-o na Vercel e configure `main` como branch de produção.
2. Em **Settings → Environment Variables**, adicione `DATABASE_URL` para Production com a URL do Neon. Nunca publique a URL no repositório.
3. Crie um deployment da branch `main`. Depois de alterar variáveis de ambiente, faça um novo deployment para aplicá-las.
4. O app na Vercel lê os flashcards e salva as revisões no Neon; a ingestão de novos filmes continua rodando localmente via `ingest/run_ingest.py`.
