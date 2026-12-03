"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, ExternalLink } from "lucide-react";
import type { StudyCard } from "@/lib/queries";
import { FlashcardSession } from "./FlashcardSession";

export function DeckStudy({
  cards,
  meanings,
  deckTitle,
  deckId,
  initialWatched,
}: {
  cards: StudyCard[];
  meanings: string[];
  deckTitle: string;
  deckId: string;
  initialWatched: boolean;
}) {
  const [watched, setWatched] = useState(initialWatched);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const markAsWatched = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/decks/${encodeURIComponent(deckId)}/watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ watched: true }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Não foi possível marcar o vídeo como assistido.");
      }
      setWatched(true);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível marcar o vídeo como assistido."
      );
    } finally {
      setSaving(false);
    }
  };

  if (watched) {
    return (
      <FlashcardSession
        initialCards={cards}
        meanings={meanings}
        deckTitle={deckTitle}
        deckId={deckId}
        backHref={`/decks/${deckId}`}
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={`/decks/${deckId}`}
          className="inline-flex items-center gap-1.5 text-sm text-slate-300 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Voltar ao filme</span>
        </Link>

        <a
          href={`https://www.youtube.com/watch?v=${deckId}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-emerald-300"
        >
          <span>Abrir no YouTube</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-white">{deckTitle}</h1>
        <p className="text-sm text-slate-300">
          Assista ao vídeo abaixo (ou no YouTube) e clique no botão para liberar o deck de palavras. Cada palavra estudada entra automaticamente no seu deck de revisão espaçada (FSRS) para memória de longo prazo.
        </p>
      </div>

      <div className="aspect-video overflow-hidden rounded-2xl border border-white/10 bg-black">
        <iframe
          src={`https://www.youtube.com/embed/${deckId}?rel=0`}
          title={deckTitle}
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-200"
        >
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={markAsWatched}
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>
            {saving
              ? "Liberando deck..."
              : "Marcar vídeo como assistido e liberar palavras"}
          </span>
        </button>
      </div>
    </div>
  );
}
