"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { StudyCard } from "@/lib/queries";
import { getWatchedVideos, saveWatchedVideo } from "@/lib/study";
import { FlashcardSession } from "./FlashcardSession";
import { FullVideoPlayer } from "./FullVideoPlayer";

export function DeckStudy({ cards, meanings, deckTitle, deckId }: {
  cards: StudyCard[];
  meanings: string[];
  deckTitle: string;
  deckId: string;
}) {
  const [watched, setWatched] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      setWatched(getWatchedVideos().includes(deckId));
    } catch {
      setError("Não foi possível ler o histórico de vídeos neste navegador. Verifique o armazenamento local.");
    }
  }, [deckId]);

  const complete = () => {
    try {
      saveWatchedVideo(deckId);
      setWatched(true);
    } catch {
      setError("Não foi possível salvar o vídeo assistido. Verifique o armazenamento local e tente novamente.");
    }
  };

  if (watched === true) {
    return <FlashcardSession initialCards={cards} meanings={meanings} deckTitle={deckTitle} deckId={deckId} backHref={`/decks/${deckId}`} />;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href={`/decks/${deckId}`} className="text-sm text-slate-300 hover:text-white">← Voltar ao filme</Link>
      <h1 className="text-2xl font-bold text-white">{deckTitle}</h1>
      {error && <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">{error}</p>}
      {watched === false && (
        <>
          <p className="text-sm text-slate-300">Assista à aula completa para liberar os flashcards. A conclusão fica salva neste navegador; ao recarregar a página antes de terminar, você precisará começar novamente.</p>
          <FullVideoPlayer videoId={deckId} onComplete={complete} />
        </>
      )}
      {watched === null && !error && <p className="text-sm text-slate-400">Carregando seu progresso...</p>}
    </div>
  );
}
