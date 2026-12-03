import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Database,
  Film,
  Flame,
  Sparkles,
  Terminal,
} from "lucide-react";
import { DeckGrid } from "@/components/DeckGrid";
import { getDashboardData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const data = await getDashboardData();
  const { stats, decks, dbConfigured, dbError } = data;

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-emerald-500/20 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/40 p-6 sm:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl space-y-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Repetição Espaçada FSRS · Learn English with Movies</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Seu cofre de vocabulário com cenas reais de filmes
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Marque cada vídeo como assistido para liberar suas palavras. Toda expressão estudada entra automaticamente no seu deck de memória de longo prazo com revisão espaçada (FSRS).
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:flex-row md:flex-col">
            <Link
              href="/study"
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400"
            >
              <Sparkles className="h-4 w-4" />
              <span>
                Revisar memória de longo prazo
                {stats.dueNow > 0 ? ` (${stats.dueNow} hoje)` : ""}
              </span>
            </Link>
            {stats.studiedCards > 0 && stats.dueNow === 0 && (
              <Link
                href="/study?mode=all"
                className="inline-flex items-center justify-center rounded-2xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
              >
                Treinar palavras estudadas ({stats.studiedCards})
              </Link>
            )}
          </div>
        </div>

        {/* Metrics Row */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Clock className="h-4 w-4 text-emerald-400" />
              <span>Para revisar hoje</span>
            </div>
            <p className="mt-1.5 text-2xl font-bold text-white">
              {stats.dueNow}
              <span className="ml-1 text-xs font-normal text-slate-400">
                / {stats.studiedCards} na memória
              </span>
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Flame className="h-4 w-4 text-amber-400" />
              <span>Revisados hoje</span>
            </div>
            <p className="mt-1.5 text-2xl font-bold text-white">
              {stats.reviewedToday}
              {stats.streakDays > 0 && (
                <span className="ml-2 text-xs font-semibold text-amber-300">
                  · {stats.streakDays}d streak
                </span>
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <CheckCircle2 className="h-4 w-4 text-teal-400" />
              <span>Dominados</span>
            </div>
            <p className="mt-1.5 text-2xl font-bold text-white">
              {stats.masteredCards}
              <span className="ml-1 text-xs font-normal text-slate-400">
                / {stats.studiedCards > 0 ? stats.studiedCards : stats.totalCards}
              </span>
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Film className="h-4 w-4 text-indigo-400" />
              <span>Vídeos assistidos</span>
            </div>
            <p className="mt-1.5 text-2xl font-bold text-white">
              {stats.watchedDecks}
              <span className="ml-1 text-xs font-normal text-slate-400">
                / {stats.totalDecks}
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Setup / Empty State Guides */}
      {!dbConfigured ? (
        <section className="rounded-3xl border border-amber-500/30 bg-amber-500/5 p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-amber-300">
            <Database className="h-5 w-5" />
            <h2 className="text-base font-bold">Configure seu banco Neon Postgres</h2>
          </div>
          <p className="text-sm text-slate-300">
            Copie <code className="rounded bg-white/10 px-1.5 py-0.5">.env.example</code> para{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5">.env</code>, cole sua{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5">DATABASE_URL</code> do Neon e crie as tabelas:
          </p>
          <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-950 p-4 text-xs text-emerald-300">
{`cp .env.example .env
# Cole DATABASE_URL do Neon no .env
npm run db:push`}
          </pre>
        </section>
      ) : dbError ? (
        <section className="rounded-3xl border border-rose-500/30 bg-rose-500/5 p-6 space-y-2">
          <h2 className="text-base font-bold text-rose-300">Erro ao consultar o Neon Postgres</h2>
          <p className="text-sm text-slate-300">{dbError}</p>
          <p className="text-xs text-slate-400">
            Se as tabelas ainda não foram criadas, rode{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5">npm run db:push</code>.
          </p>
        </section>
      ) : decks.length === 0 ? (
        <section className="rounded-3xl border border-white/10 bg-slate-900/60 p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2.5 text-emerald-300">
            <Terminal className="h-5 w-5" />
            <h2 className="text-lg font-bold text-white">
              Banco conectado! Agora importe a playlist de filmes
            </h2>
          </div>
          <p className="text-sm text-slate-300">
            Use o script Python em <code className="rounded bg-white/10 px-1.5 py-0.5">ingest/</code> para importar as aulas do canal <strong>Learn English With TV Series</strong> direto para o Neon:
          </p>
          <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-950 p-4 text-xs text-emerald-300 leading-relaxed">
{`# Importar vídeos para o Neon
python3 ingest/run_ingest.py --limit 3`}
          </pre>
        </section>
      ) : (
        <DeckGrid decks={decks} />
      )}
    </div>
  );
}
