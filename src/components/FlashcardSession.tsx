"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  HelpCircle,
  Keyboard,
  Layers,
  Mic,
  RefreshCw,
  Sparkles,
  Volume2,
  XCircle,
} from "lucide-react";
import { getCategoryMeta, normalizeAnswer } from "@/lib/categories";
import type { ReviewRating } from "@/lib/fsrs";
import type { StudyCard } from "@/lib/queries";
import { YouTubeClipPlayer } from "./YouTubeClipPlayer";

interface FlashcardSessionProps {
  initialCards: StudyCard[];
  deckTitle?: string;
  deckId?: string;
  backHref?: string;
}

type StudyMode = "flip" | "spelling";

export function FlashcardSession({
  initialCards,
  deckTitle,
  deckId,
  backHref = "/",
}: FlashcardSessionProps) {
  const [queue, setQueue] = useState<StudyCard[]>(initialCards);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [studyMode, setStudyMode] = useState<StudyMode>("flip");
  const [typedAnswer, setTypedAnswer] = useState("");
  const [spellingResult, setSpellingResult] = useState<"idle" | "correct" | "wrong">("idle");
  const [hintLevel, setHintLevel] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [replayTrigger, setReplayTrigger] = useState(0);
  const [stats, setStats] = useState({ reviewed: 0, correct: 0, again: 0 });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const currentCard = queue[currentIndex] ?? null;
  const totalInQueue = queue.length;
  const isFinished = !currentCard;

  const resetCardUi = useCallback(() => {
    setRevealed(false);
    setTypedAnswer("");
    setSpellingResult("idle");
    setHintLevel(0);
    setErrorMsg(null);
  }, []);

  useEffect(() => {
    if (studyMode === "spelling" && !revealed) {
      inputRef.current?.focus();
    }
  }, [studyMode, revealed, currentIndex]);

  const hintText = useMemo(() => {
    if (!currentCard || hintLevel === 0) return "";
    const answer = currentCard.clozeAnswer || currentCard.expression;
    const words = answer.split(" ");
    return words
      .map((w) => {
        const show = Math.min(w.length, hintLevel);
        return w.slice(0, show) + "•".repeat(Math.max(0, w.length - show));
      })
      .join(" ");
  }, [currentCard, hintLevel]);

  const checkSpelling = useCallback(() => {
    if (!currentCard) return;
    const expected = normalizeAnswer(currentCard.clozeAnswer || currentCard.expression);
    const altExpected = normalizeAnswer(currentCard.expression);
    const actual = normalizeAnswer(typedAnswer);
    if (!actual) return;

    const isMatch = actual === expected || actual === altExpected;
    setSpellingResult(isMatch ? "correct" : "wrong");
    setRevealed(true);
  }, [currentCard, typedAnswer]);

  const speakExpression = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
  }, []);

  const handleRate = useCallback(
    async (rating: ReviewRating) => {
      if (!currentCard || submitting) return;
      setSubmitting(true);
      setErrorMsg(null);

      try {
        const res = await fetch("/api/review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cardId: currentCard.id,
            rating,
            mode: studyMode,
          }),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Não foi possível salvar a revisão.");
        }

        const data = await res.json();

        setStats((prev) => ({
          reviewed: prev.reviewed + 1,
          correct: prev.correct + (rating >= 3 ? 1 : 0),
          again: prev.again + (rating === 1 ? 1 : 0),
        }));

        // If user rated "Again", re-insert card at end of current session queue
        if (rating === 1) {
          const requeued: StudyCard = {
            ...currentCard,
            ...(data.card ?? {}),
            previews: data.previews ?? currentCard.previews,
          };
          setQueue((prev) => [...prev, requeued]);
        }

        setCurrentIndex((prev) => prev + 1);
        resetCardUi();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Erro ao salvar revisão");
      } finally {
        setSubmitting(false);
      }
    },
    [currentCard, resetCardUi, studyMode, submitting]
  );

  // Keyboard shortcuts (Space, 1-4, R)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if (isTyping || isFinished) return;

      if (e.code === "Space") {
        e.preventDefault();
        if (!revealed) setRevealed(true);
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        setReplayTrigger((n) => n + 1);
      } else if (revealed && !submitting) {
        if (e.key === "1") handleRate(1);
        if (e.key === "2") handleRate(2);
        if (e.key === "3") handleRate(3);
        if (e.key === "4") handleRate(4);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRate, isFinished, revealed, submitting]);

  if (initialCards.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-slate-900/60 p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
          <CheckCircle2 className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold text-white">Tudo revisado por hoje!</h1>
        <p className="mt-2 text-sm text-slate-400">
          Você não tem flashcards pendentes agora. Pode praticar todos os cards mesmo assim ou voltar aos filmes.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={deckId ? `/decks/${deckId}/study?mode=all` : "/study?mode=all"}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <RefreshCw className="h-4 w-4" />
            Praticar todos os cards
          </Link>
          <Link
            href={backHref}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Link>
        </div>
      </div>
    );
  }

  if (isFinished) {
    const accuracy =
      stats.reviewed > 0 ? Math.round((stats.correct / stats.reviewed) * 100) : 100;

    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-emerald-500/20 bg-slate-900/70 p-8 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400">
          <Sparkles className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-bold text-white">Sessão concluída!</h1>
        <p className="mt-2 text-sm text-slate-400">
          Seu progresso foi salvo no Neon com repetição espaçada FSRS.
        </p>

        <div className="mt-6 grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
            <div className="text-2xl font-bold text-white">{stats.reviewed}</div>
            <div className="text-xs text-slate-400">Revisões</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
            <div className="text-2xl font-bold text-emerald-400">{accuracy}%</div>
            <div className="text-xs text-slate-400">Bom / Fácil</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
            <div className="text-2xl font-bold text-amber-400">{stats.again}</div>
            <div className="text-xs text-slate-400">Reforçados</div>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={backHref}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Layers className="h-4 w-4" />
            Voltar para os filmes
          </Link>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/10"
          >
            <RefreshCw className="h-4 w-4" />
            Carregar mais cards
          </button>
        </div>
      </div>
    );
  }

  const category = getCategoryMeta(currentCard.category);
  const progressPct = Math.min(100, Math.round((currentIndex / totalInQueue) * 100));

  const ratingStyles: Record<ReviewRating, string> = {
    1: "border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200",
    2: "border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200",
    3: "border-emerald-500/30 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200",
    4: "border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-200",
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href={backHref}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <p className="text-xs font-medium text-emerald-400">
              {deckTitle || currentCard.movieTitle}
            </p>
            <p className="text-xs text-slate-400">
              Card {currentIndex + 1} de {totalInQueue}
            </p>
          </div>
        </div>

        {/* Mode Switcher: Flip vs Spelling */}
        <div className="inline-flex rounded-xl border border-white/10 bg-slate-900/90 p-1">
          <button
            type="button"
            onClick={() => setStudyMode("flip")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              studyMode === "flip"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Clássico
          </button>
          <button
            type="button"
            onClick={() => setStudyMode("spelling")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              studyMode === "spelling"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            Escrita (Cloze)
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Flashcard Surface */}
      <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-4 shadow-2xl sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${category.badgeClass}`}
          >
            {category.label}
          </span>
          <span className="text-xs text-slate-400">{currentCard.movieTitle}</span>
        </div>

        {/* Embedded YouTube Scene Clip */}
        <YouTubeClipPlayer
          videoId={currentCard.deckId}
          startSec={currentCard.clipStartSec}
          endSec={currentCard.clipEndSec}
          explanationStartSec={currentCard.explanationStartSec}
          expressionToSpeak={revealed ? currentCard.expression : undefined}
          replayTrigger={replayTrigger}
        />

        {/* Prompt / Cloze Context */}
        <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/70 p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            {studyMode === "spelling"
              ? "Ouça a cena e complete a expressão"
              : "Qual é a expressão usada nesta cena?"}
          </p>

          <p className="mt-2.5 text-lg font-medium leading-relaxed text-white sm:text-xl">
            {(currentCard.clozeSentence || currentCard.exampleSentence)
              .split("___")
              .map((part, idx, arr) => (
                <span key={idx}>
                  {part}
                  {idx < arr.length - 1 && (
                    <span className="mx-1 inline-block rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 font-bold text-emerald-300">
                      {revealed ? currentCard.clozeAnswer || currentCard.expression : "______"}
                    </span>
                  )}
                </span>
              ))}
          </p>

          {!revealed && currentCard.meaningPt && studyMode === "spelling" && (
            <p className="mt-3 text-xs text-slate-400">
              Sentido: <span className="text-slate-200">{currentCard.meaningPt}</span>
            </p>
          )}

          {/* Spelling Mode Input */}
          {studyMode === "spelling" && !revealed && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                checkSpelling();
              }}
              className="mt-4 space-y-3"
            >
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  ref={inputRef}
                  type="text"
                  value={typedAnswer}
                  onChange={(e) => setTypedAnswer(e.target.value)}
                  placeholder="Digite a expressão em inglês..."
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="flex-1 rounded-xl border border-white/15 bg-slate-900 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
                >
                  Verificar
                </button>
              </div>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setHintLevel((h) => h + 1)}
                  className="inline-flex items-center gap-1.5 text-slate-400 transition hover:text-emerald-300"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span>Pedir dica</span>
                </button>
                {hintText && (
                  <span className="font-mono tracking-wider text-amber-300">{hintText}</span>
                )}
              </div>
            </form>
          )}
        </div>

        {/* Reveal Button OR Back of Card */}
        {!revealed ? (
          <div className="mt-5">
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
            >
              <Eye className="h-4 w-4" />
              <span>Mostrar resposta</span>
              <kbd className="ml-1 hidden rounded bg-slate-950/20 px-1.5 py-0.5 text-[11px] font-semibold sm:inline">
                Espaço
              </kbd>
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Spelling feedback banner */}
            {studyMode === "spelling" && spellingResult !== "idle" && (
              <div
                className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm ${
                  spellingResult === "correct"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                }`}
              >
                {spellingResult === "correct" ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
                )}
                <div>
                  {spellingResult === "correct" ? (
                    <span className="font-semibold">Perfeito! Você acertou a escrita.</span>
                  ) : (
                    <span>
                      Você escreveu <strong className="line-through opacity-80">{typedAnswer}</strong>{" "}
                      — correto: <strong className="text-white">{currentCard.clozeAnswer || currentCard.expression}</strong>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Answer Details */}
            <div className="rounded-2xl border border-emerald-500/20 bg-slate-950/80 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-emerald-300">
                    {currentCard.expression}
                  </h2>
                  <p className="mt-1 text-base font-medium text-white">{currentCard.meaningPt}</p>
                  <p className="mt-1 text-sm text-slate-400">{currentCard.meaningEn}</p>
                </div>

                <button
                  type="button"
                  onClick={() => speakExpression(currentCard.expression)}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 transition hover:bg-emerald-500/20"
                  title="Ouvir expressão"
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              </div>

              <div className="border-t border-white/10 pt-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Frase no filme
                </p>
                <p className="mt-1 text-sm italic text-slate-200">
                  &ldquo;{currentCard.exampleSentence}&rdquo;
                </p>
              </div>

              {currentCard.pronunciationNote && (
                <div className="flex items-start gap-2.5 rounded-xl border border-teal-500/25 bg-teal-500/10 p-3.5">
                  <Mic className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-teal-300">
                      Pronúncia &amp; Connected Speech
                    </p>
                    <p className="mt-0.5 text-sm text-teal-100/90">
                      {currentCard.pronunciationNote}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            {/* 4 FSRS Rating Buttons */}
            <div>
              <p className="mb-2 text-center text-xs text-slate-400">
                Quão bem você lembrou dessa expressão?
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {currentCard.previews.map((item) => (
                  <button
                    key={item.rating}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRate(item.rating)}
                    className={`flex flex-col items-center justify-center rounded-2xl border px-3 py-3 transition disabled:opacity-50 ${ratingStyles[item.rating]}`}
                  >
                    <span className="text-sm font-bold">{item.label}</span>
                    <span className="mt-0.5 text-xs opacity-80">{item.intervalLabel}</span>
                    <kbd className="mt-1 hidden rounded bg-black/25 px-1.5 py-0.5 text-[10px] opacity-70 sm:inline">
                      {item.rating}
                    </kbd>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
