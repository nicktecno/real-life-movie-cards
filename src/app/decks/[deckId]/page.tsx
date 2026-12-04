import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock, ExternalLink, Mic, Play, Sparkles } from "lucide-react";
import { KnownToggle } from "@/components/KnownToggle";
import { WatchDeckButton } from "@/components/WatchDeckButton";
import { formatTimecode, getCategoryMeta } from "@/lib/categories";
import { getDeckWithCards } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function DeckDetailPage({
  params,
}: {
  params: Promise<{ deckId: string }>;
}) {
  const { deckId } = await params;
  const data = await getDeckWithCards(deckId);
  if (!data) notFound();

  const { deck, cards, stats } = data;
  const now = new Date();
  const isWatched = Boolean(deck.watchedAt);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Todos os filmes</span>
        </Link>

        <a
          href={`https://www.youtube.com/watch?v=${deck.id}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-emerald-300"
        >
          <span>Abrir aula no YouTube</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* Deck Header */}
      <section className="overflow-hidden rounded-3xl border border-white/10 bg-slate-900/70">
        <div className="grid grid-cols-1 gap-6 p-5 md:grid-cols-[280px_1fr] md:items-center sm:p-6">
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-black aspect-video">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={deck.thumbnailUrl}
              alt={deck.movieTitle}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                {deck.channelName}
              </p>
              <h1 className="mt-1 text-2xl font-extrabold text-white sm:text-3xl">
                {deck.movieTitle}
              </h1>
              <p className="mt-1 text-sm text-slate-400">{deck.title}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 font-semibold text-slate-200">
                {stats.totalCards} flashcards
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 font-semibold text-indigo-300">
                <Sparkles className="h-3.5 w-3.5" />
                {stats.studiedCards} estudadas
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-semibold text-emerald-300">
                <Clock className="h-3.5 w-3.5" />
                {stats.dueCards} para revisar
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 font-semibold text-teal-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {stats.masteredCards} dominados
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {isWatched ? (
                <>
                  <Link
                    href={`/decks/${deck.id}/study`}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-md shadow-emerald-500/20 transition hover:bg-emerald-400"
                  >
                    <Play className="h-4 w-4" />
                    <span>
                      {stats.newCards > 0
                        ? `Estudar palavras (${stats.newCards} novas)`
                        : stats.dueCards > 0
                          ? `Revisar (${stats.dueCards})`
                          : "Estudar palavras"}
                    </span>
                  </Link>

                  <Link
                    href={`/decks/${deck.id}/study?mode=all`}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/10"
                  >
                    <span>Praticar todas ({stats.totalCards})</span>
                  </Link>

                  <WatchDeckButton deckId={deck.id} initialWatched={true} />
                </>
              ) : (
                <>
                  <WatchDeckButton deckId={deck.id} initialWatched={false} />
                  <Link
                    href={`/decks/${deck.id}/study`}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/10"
                  >
                    <Play className="h-4 w-4" />
                    <span>Assistir aula</span>
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Vocabulary Vault List */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-white">
          Vocabulário desta aula ({cards.length})
        </h2>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {cards.map((card) => {
            const cat = getCategoryMeta(card.category);
            const isDue = new Date(card.due) <= now;
            const isKnown = card.knownAt !== null;
            const isMastered = card.state === 2 && card.scheduledDays >= 7;

            return (
              <article
                key={card.id}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-slate-900/60 p-4 space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cat.badgeClass}`}
                    >
                      {cat.label}
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono text-slate-400">
                        {formatTimecode(card.clipStartSec)}–{formatTimecode(card.clipEndSec)}
                      </span>
                      {isKnown ? (
                        <span className="font-semibold text-teal-400">Já sei</span>
                      ) : isMastered ? (
                        <span className="font-semibold text-teal-400">Dominado</span>
                      ) : card.reps > 0 && isDue ? (
                        <span className="font-semibold text-emerald-400">Revisar hoje</span>
                      ) : card.reps > 0 ? (
                        <span className="font-semibold text-indigo-300">Na memória</span>
                      ) : (
                        <span className="text-slate-400">Nova</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-lg font-bold text-emerald-300">{card.expression}</h3>
                    <p className="text-sm font-medium text-white">{card.meaningPt}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{card.meaningEn}</p>
                  </div>

                  <p className="rounded-xl bg-slate-950/60 p-3 text-xs italic text-slate-300">
                    &ldquo;{card.exampleSentence}&rdquo;
                  </p>

                  {card.pronunciationNote && (
                    <div className="flex items-start gap-2 text-xs text-teal-200/90">
                      <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                      <span>{card.pronunciationNote}</span>
                    </div>
                  )}

                  <KnownToggle cardId={card.id} initialKnown={isKnown} />
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
