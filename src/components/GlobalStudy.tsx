"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { StudyCard } from "@/lib/queries";
import { getWatchedVideos } from "@/lib/study";
import { FlashcardSession } from "./FlashcardSession";

export function GlobalStudy({ includeAll, limit }: { includeAll: boolean; limit: number }) {
  const [data, setData] = useState<{ cards: StudyCard[]; meanings: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const deckIds = getWatchedVideos();
        if (deckIds.length === 0) {
          setData({ cards: [], meanings: [] });
          return;
        }
        const response = await fetch("/api/study", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deckIds, includeAll, limit }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Não foi possível carregar a revisão.");
        setData(await response.json());
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Não foi possível carregar a revisão.");
        }
      }
    }
    load();
    return () => controller.abort();
  }, [includeAll, limit]);

  if (error) return <p role="alert" className="text-rose-300">{error}</p>;
  if (!data) return <p className="text-slate-400">Carregando sua revisão...</p>;
  if (data.cards.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-slate-900/60 p-8 text-center">
        <h1 className="text-2xl font-bold text-white">Nenhum card para revisar</h1>
        <p className="mt-2 text-sm text-slate-400">A revisão inclui apenas vídeos que você assistiu por completo neste navegador. Escolha um filme ou tente o treino livre.</p>
        <div className="mt-6 flex justify-center gap-4 text-sm text-emerald-300">
          <Link href="/">Escolher filme</Link>
          {!includeAll && <Link href="/study?mode=all">Treino livre</Link>}
        </div>
      </div>
    );
  }
  return <FlashcardSession initialCards={data.cards} meanings={data.meanings} deckTitle={includeAll ? "Treino livre · Vídeos assistidos" : "Revisão diária · Vídeos assistidos"} />;
}
