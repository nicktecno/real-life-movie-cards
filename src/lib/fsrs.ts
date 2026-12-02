import {
  type Card,
  type Grade,
  Rating,
  State,
  fsrs,
  generatorParameters,
} from "ts-fsrs";
import type { Flashcard } from "@/db/schema";

const scheduler = fsrs(
  generatorParameters({
    enable_fuzz: true,
    maximum_interval: 365,
  })
);

export type ReviewRating = 1 | 2 | 3 | 4;

export interface RatingPreview {
  rating: ReviewRating;
  label: string;
  intervalLabel: string;
  nextDue: string;
}

export function dbCardToFsrsCard(row: Flashcard): Card {
  return {
    due: row.due instanceof Date ? row.due : new Date(row.due),
    stability: row.stability ?? 0,
    difficulty: row.difficulty ?? 0,
    elapsed_days: row.elapsedDays ?? 0,
    scheduled_days: row.scheduledDays ?? 0,
    learning_steps: 0,
    reps: row.reps ?? 0,
    lapses: row.lapses ?? 0,
    state: (row.state ?? State.New) as State,
    last_review: row.lastReview
      ? row.lastReview instanceof Date
        ? row.lastReview
        : new Date(row.lastReview)
      : undefined,
  };
}

export function formatIntervalPt(from: Date, to: Date): string {
  const diffMs = Math.max(0, to.getTime() - from.getTime());
  const mins = Math.round(diffMs / 60_000);
  if (mins < 1) return "< 1 min";
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} m`;
  const years = (days / 365).toFixed(1).replace(/\.0$/, "");
  return `${years} a`;
}

export function getRatingPreviews(row: Flashcard, now = new Date()): RatingPreview[] {
  const card = dbCardToFsrsCard(row);
  const outcomes = scheduler.repeat(card, now);

  const items: Array<{ rating: ReviewRating; grade: Grade; label: string }> = [
    { rating: 1, grade: Rating.Again, label: "Errei" },
    { rating: 2, grade: Rating.Hard, label: "Difícil" },
    { rating: 3, grade: Rating.Good, label: "Bom" },
    { rating: 4, grade: Rating.Easy, label: "Fácil" },
  ];

  return items.map(({ rating, grade, label }) => {
    const nextCard = outcomes[grade].card;
    return {
      rating,
      label,
      intervalLabel: formatIntervalPt(now, nextCard.due),
      nextDue: nextCard.due.toISOString(),
    };
  });
}

export function scheduleNextReview(row: Flashcard, rating: ReviewRating, now = new Date()) {
  const card = dbCardToFsrsCard(row);
  const gradeMap: Record<ReviewRating, Grade> = {
    1: Rating.Again,
    2: Rating.Hard,
    3: Rating.Good,
    4: Rating.Easy,
  };
  const result = scheduler.next(card, now, gradeMap[rating]);
  const next = result.card;

  return {
    due: next.due,
    stability: next.stability,
    difficulty: next.difficulty,
    elapsedDays: next.elapsed_days,
    scheduledDays: next.scheduled_days,
    reps: next.reps,
    lapses: next.lapses,
    state: Number(next.state),
    lastReview: next.last_review ?? now,
  };
}
