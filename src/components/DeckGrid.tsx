"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle2, Clock, Play, Search } from "lucide-react";
import type { DeckSummary } from "@/lib/queries";

interface DeckGridProps {
  decks: DeckSummary[];
}

type FilterType = "todo" | "studied" | "due" | "mastered" | "all";

// Filme estudado = vídeo assistido e todas as palavras já estudadas (ou marcadas como "já sei")
function isStudied(deck: DeckSummary): boolean {
  return deck.watchedAt !== null && deck.totalCards > 0 && deck.newCards === 0;
}

export function DeckGrid({ decks }: DeckGridProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterType>("todo");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return decks.filter((deck) => {
      if (filter === "todo" && isStudied(deck)) return false;
      if (filter === "studied" && !isStudied(deck)) return false;
      if (filter === "due" && deck.dueCards === 0) return false;
      if (filter === "mastered" && !(deck.totalCards > 0 && deck.masteredCards === deck.totalCards)) {
        return false;
      }
      if (!q) return true;
      return (
        deck.movieTitle.toLowerCase().includes(q) ||
        deck.title.toLowerCase().includes(q)
      );
    });
  }, [decks, filter, query]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar filme (ex: Spider-Man, Avengers, Titanic)..."
            className="w-full rounded-xl border border-white/10 bg-slate-900/80 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
          />
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-white/10 bg-slate-900/80 p-1 text-xs">
          {(
            [
              { id: "todo", label: `A estudar (${decks.filter((d) => !isStudied(d)).length})` },
              { id: "studied", label: `Estudados (${decks.filter(isStudied).length})` },
              {
                id: "due",
                label: `Com revisão (${decks.filter((d) => d.dueCards > 0).length})`,
              },
              {
                id: "mastered",
                label: `Dominados (${decks.filter((d) => d.totalCards > 0 && d.masteredCards === d.totalCards).length})`,
              },
              { id: "all", label: `Todos (${decks.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                filter === tab.id
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-10 text-center text-sm text-slate-400">
          Nenhum filme encontrado com esse filtro.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((deck) => {
            const masteryPct =
              deck.totalCards > 0
                ? Math.round((deck.masteredCards / deck.totalCards) * 100)
                : 0;
            const isWatched = deck.watchedAt !== null;

            const primaryLabel = !isWatched
              ? "Assistir vídeo"
              : deck.newCards > 0
                ? `Estudar (${deck.newCards} novas)`
                : deck.dueCards > 0
                  ? `Revisar (${deck.dueCards})`
                  : "Praticar";

            return (
              <div
                key={deck.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 transition hover:border-emerald-500/40 hover:bg-slate-900"
              >
                <Link href={`/decks/${deck.id}`} className="relative block aspect-video overflow-hidden bg-slate-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={deck.thumbnailUrl}
                    alt={deck.movieTitle}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />

                  <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
                    {deck.dueCards > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 shadow">
                        <Clock className="h-3 w-3" />
                        {deck.dueCards} p/ revisar
                      </span>
                    ) : isWatched ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur">
                        <CheckCircle2 className="h-3 w-3" />
                        {isStudied(deck) ? "Estudado" : "Assistido"}
                      </span>
                    ) : null}
                  </div>

                  <div className="absolute bottom-2.5 left-3 right-3">
                    <h3 className="line-clamp-1 text-base font-bold text-white">
                      {deck.movieTitle}
                    </h3>
                    <p className="line-clamp-1 text-xs text-slate-300/80">{deck.title}</p>
                  </div>
                </Link>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>{deck.studiedCards}/{deck.totalCards} estudadas</span>
                      <span className="font-medium text-emerald-300">{masteryPct}% dominado</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${masteryPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <Link
                      href={`/decks/${deck.id}/study`}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                        isWatched
                          ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                          : "border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                      }`}
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>{primaryLabel}</span>
                    </Link>
                    <Link
                      href={`/decks/${deck.id}`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Cards</span>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
