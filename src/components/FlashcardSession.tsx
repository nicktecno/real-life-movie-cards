"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCheck, CheckCircle2, RefreshCw, Sparkles } from "lucide-react";
import { getCategoryMeta } from "@/lib/categories";
import type { StudyCard } from "@/lib/queries";
import { getChoiceOptions } from "@/lib/study";
import { YouTubeClipPlayer } from "./YouTubeClipPlayer";

interface FlashcardSessionProps {
  initialCards: StudyCard[];
  meanings: string[];
  deckTitle?: string;
  deckId?: string;
  backHref?: string;
  isGlobalReview?: boolean;
}

export function FlashcardSession({
  initialCards,
  meanings,
  deckTitle,
  deckId,
  backHref = "/",
  isGlobalReview = false,
}: FlashcardSessionProps) {
  const [queue, setQueue] = useState(initialCards);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [options, setOptions] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stats, setStats] = useState({ reviewed: 0, correct: 0, again: 0, known: 0 });
  const [error, setError] = useState<string | null>(null);
  const currentCard = queue[currentIndex] ?? null;

  useEffect(() => {
    if (currentCard) {
      setOptions(getChoiceOptions(currentCard.meaningPt, [...meanings, ...initialCards.map((card) => card.meaningPt)]));
    }
  }, [currentCard, currentIndex, initialCards, meanings]);

  const continueSession = useCallback(async () => {
    if (!currentCard || selected === null || submitting) return;
    const correct = selected === currentCard.meaningPt.trim();
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: currentCard.id, rating: correct ? 3 : 1, mode: "choice" }),
      });
      if (!response.ok) {
        throw new Error("Não foi possível salvar a revisão. Tente novamente.");
      }
      const data = await response.json();
      if (!data.card || !Array.isArray(data.previews)) {
        throw new Error("A resposta da revisão é inválida. Recarregue a página antes de continuar.");
      }
      setStats((prev) => ({
        ...prev,
        reviewed: prev.reviewed + 1,
        correct: prev.correct + (correct ? 1 : 0),
        again: prev.again + (correct ? 0 : 1),
      }));
      if (!correct) {
        setQueue((prev) => [...prev, { ...currentCard, ...data.card, previews: data.previews }]);
      }
      setSelected(null);
      setOptions([]);
      setCurrentIndex((prev) => prev + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar revisão.");
    } finally {
      setSubmitting(false);
    }
  }, [currentCard, selected, submitting]);

  const markKnown = useCallback(async () => {
    if (!currentCard || submitting) return;
    const cardId = currentCard.id;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/cards/${cardId}/known`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ known: true }),
      });
      if (!response.ok) {
        throw new Error("Não foi possível marcar a palavra como já sabida. Tente novamente.");
      }
      setStats((prev) => ({ ...prev, known: prev.known + 1 }));
      // Remove esta palavra da fila (inclusive cópias de reforço ainda não exibidas)
      setQueue((prev) => prev.filter((card, index) => index < currentIndex || card.id !== cardId));
      setSelected(null);
      setOptions([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao marcar palavra.");
    } finally {
      setSubmitting(false);
    }
  }, [currentCard, currentIndex, submitting]);

  if (initialCards.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-slate-900/60 p-8 text-center space-y-4">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
        <h1 className="text-2xl font-bold text-white">
          {isGlobalReview
            ? "Tudo revisado por hoje!"
            : "Todas as palavras deste vídeo já foram estudadas!"}
        </h1>
        <p className="text-sm text-slate-400">
          Cada palavra estudada já entrou no seu deck de revisão de longo prazo (FSRS).
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2 text-sm">
          {!isGlobalReview && (
            <Link
              href="/study"
              className="rounded-xl bg-emerald-500 px-4 py-2 font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Ir para revisão espaçada
            </Link>
          )}
          <Link
            href={deckId ? `/decks/${deckId}/study?mode=all` : "/study?mode=all"}
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 font-medium text-emerald-300 transition hover:bg-white/10"
          >
            Praticar todas novamente
          </Link>
          <Link
            href={backHref}
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 font-medium text-slate-200 transition hover:bg-white/10"
          >
            Voltar
          </Link>
        </div>
      </div>
    );
  }

  if (!currentCard) {
    const accuracy = stats.reviewed ? Math.round((stats.correct / stats.reviewed) * 100) : 0;
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-emerald-500/20 bg-slate-900/70 p-8 text-center">
        <Sparkles className="mx-auto mb-4 h-10 w-10 text-emerald-400" />
        <h1 className="text-2xl font-bold text-white">Sessão concluída!</h1>
        <p className="mt-2 text-sm text-slate-400">
          Seu progresso foi salvo na memória de longo prazo com repetição espaçada FSRS.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["Revisões", stats.reviewed], ["Acertos", `${accuracy}%`], ["Reforçados", stats.again], ["Já sabia", stats.known]].map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
              <div className="text-2xl font-bold text-white">{value}</div>
              <div className="text-xs text-slate-400">{label}</div>
            </div>
          ))}
        </div>
        <div className="mt-7 flex justify-center gap-4 text-sm text-emerald-300">
          <Link href={backHref}>Voltar aos filmes</Link>
          <button type="button" onClick={() => window.location.reload()} className="inline-flex items-center gap-1"><RefreshCw className="h-4 w-4" /> Carregar mais cards</button>
        </div>
      </div>
    );
  }

  const category = getCategoryMeta(currentCard.category);
  const correctAnswer = currentCard.meaningPt.trim();
  const progress = Math.round(currentIndex / queue.length * 100);
  const goodInterval = currentCard.previews.find((p) => p.rating === 3)?.intervalLabel;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center gap-3">
        <Link href={backHref} aria-label="Voltar" className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300"><ArrowLeft className="h-5 w-5" /></Link>
        <div>
          <p className="text-xs font-medium text-emerald-400">{deckTitle || currentCard.movieTitle}</p>
          <p className="text-xs text-slate-400">Card {currentIndex + 1} de {queue.length}</p>
        </div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${progress}%` }} />
      </div>
      <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${category.badgeClass}`}>{category.label}</span>
          <span className="text-xs text-slate-400">{currentCard.movieTitle}</span>
        </div>
        <YouTubeClipPlayer
          videoId={currentCard.deckId}
          startSec={currentCard.clipStartSec}
          endSec={currentCard.clipEndSec}
          explanationStartSec={currentCard.explanationStartSec}
          expressionToSpeak={currentCard.expression}
        />
        <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/70 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Qual é o significado desta expressão?</p>
          <h1 className="mt-2 text-2xl font-bold text-emerald-300">{currentCard.expression}</h1>
          <p className="mt-2 text-sm italic text-slate-300">&ldquo;{currentCard.exampleSentence}&rdquo;</p>
        </div>
        <div className="mt-4 grid gap-2" role="group" aria-label="Escolha o significado">
          {options.map((option) => {
            const isCorrect = selected !== null && option === correctAnswer;
            const isWrong = selected === option && !isCorrect;
            return (
              <button
                key={option}
                type="button"
                disabled={selected !== null || options.length < 2}
                onClick={() => setSelected(option)}
                className={`rounded-xl border px-4 py-3 text-left text-sm transition ${isCorrect ? "border-emerald-400 bg-emerald-500/20 text-emerald-100" : isWrong ? "border-rose-400 bg-rose-500/20 text-rose-100" : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"}`}
              >
                {option}
              </button>
            );
          })}
        </div>
        {error && selected === null && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={markKnown}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" />
            <span>Muito fácil — já sei, não repetir mais</span>
          </button>
          <span className="text-[11px] text-slate-500">A palavra sai da memória de longo prazo. Você pode reativar na página do filme.</span>
        </div>
        {options.length === 1 && <p role="alert" className="mt-3 text-sm text-amber-300">Não há significados diferentes suficientes para montar esta pergunta.</p>}
        {options.length === 0 && <p role="alert" className="mt-3 text-sm text-amber-300">Não foi possível montar as alternativas deste card.</p>}
        {selected !== null && (
          <div className="mt-4 space-y-3">
            <p role="status" className={`text-sm font-semibold ${selected === correctAnswer ? "text-emerald-300" : "text-rose-300"}`}>
              {selected === correctAnswer ? "Correto!" : `Não foi dessa vez. Resposta: ${correctAnswer}`}
            </p>
            <p className="text-sm text-slate-300">{currentCard.meaningEn}</p>
            {currentCard.pronunciationNote && <p className="text-sm text-teal-200">{currentCard.pronunciationNote}</p>}
            <p className="text-xs text-slate-400">
              {selected === correctAnswer
                ? `Salvo na memória de longo prazo (FSRS)${goodInterval ? ` · próxima revisão em ${goodInterval}` : ""}.`
                : "Marcado para reforço (FSRS) · esta palavra voltará ainda nesta sessão e entra na revisão espaçada."}
            </p>
            {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
            <button type="button" onClick={continueSession} disabled={submitting} className="w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">
              {submitting ? "Salvando..." : "Continuar"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
