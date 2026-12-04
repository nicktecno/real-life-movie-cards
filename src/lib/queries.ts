import { and, asc, desc, eq, gt, gte, isNull, lte, sql } from "drizzle-orm";
import { decks, flashcards, getDb, isDatabaseConfigured, reviewLogs } from "@/db";
import type { Deck, Flashcard } from "@/db/schema";
import { getRatingPreviews, type RatingPreview } from "./fsrs";

export interface DeckSummary extends Deck {
  totalCards: number;
  studiedCards: number;
  knownCards: number;
  dueCards: number;
  masteredCards: number;
  newCards: number;
}

export interface StudyCard extends Flashcard {
  movieTitle: string;
  deckTitle: string;
  thumbnailUrl: string;
  previews: RatingPreview[];
}

export interface DashboardData {
  dbConfigured: boolean;
  dbError?: string;
  stats: {
    totalDecks: number;
    watchedDecks: number;
    totalCards: number;
    studiedCards: number;
    dueNow: number;
    masteredCards: number;
    reviewedToday: number;
    streakDays: number;
  };
  decks: DeckSummary[];
}

export async function getDashboardData(): Promise<DashboardData> {
  if (!isDatabaseConfigured()) {
    return {
      dbConfigured: false,
      stats: {
        totalDecks: 0,
        watchedDecks: 0,
        totalCards: 0,
        studiedCards: 0,
        dueNow: 0,
        masteredCards: 0,
        reviewedToday: 0,
        streakDays: 0,
      },
      decks: [],
    };
  }

  try {
    const db = getDb();
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const [deckRows, cardAggs, todayLogs, recentReviewDays] = await Promise.all([
      db.select().from(decks).orderBy(asc(decks.playlistOrder), desc(decks.createdAt)),
      db
        .select({
          deckId: flashcards.deckId,
          totalCards: sql<number>`count(*)::int`,
          studiedCards: sql<number>`count(*) filter (where ${flashcards.reps} > 0 and ${flashcards.knownAt} is null)::int`,
          knownCards: sql<number>`count(*) filter (where ${flashcards.knownAt} is not null)::int`,
          dueCards: sql<number>`count(*) filter (where ${flashcards.reps} > 0 and ${flashcards.knownAt} is null and ${flashcards.due} <= ${now})::int`,
          masteredCards: sql<number>`count(*) filter (where ${flashcards.knownAt} is not null or (${flashcards.state} = 2 and ${flashcards.scheduledDays} >= 7))::int`,
          newCards: sql<number>`count(*) filter (where ${flashcards.reps} = 0 and ${flashcards.knownAt} is null)::int`,
        })
        .from(flashcards)
        .groupBy(flashcards.deckId),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(reviewLogs)
        .where(gte(reviewLogs.reviewedAt, startOfToday)),
      db
        .select({
          day: sql<string>`to_char(date_trunc('day', ${reviewLogs.reviewedAt}), 'YYYY-MM-DD')`,
        })
        .from(reviewLogs)
        .groupBy(sql`date_trunc('day', ${reviewLogs.reviewedAt})`)
        .orderBy(desc(sql`date_trunc('day', ${reviewLogs.reviewedAt})`))
        .limit(60),
    ]);

    const aggByDeck = new Map(cardAggs.map((row) => [row.deckId, row]));

    const summaries: DeckSummary[] = deckRows.map((deck) => {
      const agg = aggByDeck.get(deck.id);
      return {
        ...deck,
        totalCards: agg?.totalCards ?? 0,
        studiedCards: agg?.studiedCards ?? 0,
        knownCards: agg?.knownCards ?? 0,
        dueCards: agg?.dueCards ?? 0,
        masteredCards: agg?.masteredCards ?? 0,
        newCards: agg?.newCards ?? 0,
      };
    });

    const watchedDecks = summaries.filter((d) => d.watchedAt !== null).length;
    const totalCards = summaries.reduce((acc, d) => acc + d.totalCards, 0);
    const studiedCards = summaries.reduce((acc, d) => acc + d.studiedCards, 0);
    const dueNow = summaries.reduce((acc, d) => acc + d.dueCards, 0);
    const masteredCards = summaries.reduce((acc, d) => acc + d.masteredCards, 0);
    const reviewedToday = todayLogs[0]?.count ?? 0;

    // Calculate consecutive daily review streak
    let streakDays = 0;
    const daySet = new Set(recentReviewDays.map((r) => r.day));
    const cursor = new Date(startOfToday);
    const formatYmd = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    if (!daySet.has(formatYmd(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (daySet.has(formatYmd(cursor))) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    return {
      dbConfigured: true,
      stats: {
        totalDecks: summaries.length,
        watchedDecks,
        totalCards,
        studiedCards,
        dueNow,
        masteredCards,
        reviewedToday,
        streakDays,
      },
      decks: summaries,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao conectar ao Neon Postgres";
    return {
      dbConfigured: true,
      dbError: message,
      stats: {
        totalDecks: 0,
        watchedDecks: 0,
        totalCards: 0,
        studiedCards: 0,
        dueNow: 0,
        masteredCards: 0,
        reviewedToday: 0,
        streakDays: 0,
      },
      decks: [],
    };
  }
}

export async function getDeckWithCards(deckId: string) {
  if (!isDatabaseConfigured()) return null;
  const db = getDb();

  const [deck] = await db.select().from(decks).where(eq(decks.id, deckId)).limit(1);
  if (!deck) return null;

  const cards = await db
    .select()
    .from(flashcards)
    .where(eq(flashcards.deckId, deckId))
    .orderBy(asc(flashcards.clipStartSec), asc(flashcards.id));

  const now = new Date();
  const knownCards = cards.filter((c) => c.knownAt !== null).length;
  const studiedCards = cards.filter((c) => c.reps > 0 && c.knownAt === null).length;
  const newCards = cards.filter((c) => c.reps === 0 && c.knownAt === null).length;
  const dueCards = cards.filter(
    (c) => c.reps > 0 && c.knownAt === null && new Date(c.due) <= now
  ).length;
  const masteredCards = cards.filter(
    (c) => c.knownAt !== null || (c.state === 2 && c.scheduledDays >= 7)
  ).length;

  return {
    deck,
    cards,
    stats: {
      totalCards: cards.length,
      studiedCards,
      knownCards,
      newCards,
      dueCards,
      masteredCards,
    },
  };
}

export async function getStudiedCardCount(): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const rows = await getDb()
    .select({ count: sql<number>`count(*)::int` })
    .from(flashcards)
    .where(and(gt(flashcards.reps, 0), isNull(flashcards.knownAt)));
  return rows[0]?.count ?? 0;
}

export async function getStudyQueue(options: {
  deckId?: string;
  onlyStudied?: boolean;
  includeAll?: boolean;
  limit?: number;
}): Promise<StudyCard[]> {
  if (!isDatabaseConfigured()) return [];
  const db = getDb();
  const now = new Date();
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100);

  // Palavras marcadas como "já sei" nunca entram em nenhuma fila de estudo
  const conditions = [isNull(flashcards.knownAt)];
  if (options.deckId) {
    conditions.push(eq(flashcards.deckId, options.deckId));
  }
  if (options.onlyStudied) {
    conditions.push(gt(flashcards.reps, 0));
  }
  if (!options.includeAll) {
    conditions.push(lte(flashcards.due, now));
  }

  const orderByCols = options.onlyStudied
    ? [asc(flashcards.due), asc(flashcards.id)]
    : [asc(flashcards.reps), asc(flashcards.clipStartSec), asc(flashcards.id)];

  const rows = await db
    .select({
      card: flashcards,
      movieTitle: decks.movieTitle,
      deckTitle: decks.title,
      thumbnailUrl: decks.thumbnailUrl,
    })
    .from(flashcards)
    .innerJoin(decks, eq(flashcards.deckId, decks.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(...orderByCols)
    .limit(limit);

  return rows.map(({ card, movieTitle, deckTitle, thumbnailUrl }) => ({
    ...card,
    movieTitle,
    deckTitle,
    thumbnailUrl,
    previews: getRatingPreviews(card, now),
  }));
}

export async function getMeaningOptions(): Promise<string[]> {
  if (!isDatabaseConfigured()) return [];
  const rows = await getDb()
    .selectDistinct({ meaning: flashcards.meaningPt })
    .from(flashcards)
    .limit(500);
  return rows.map((row) => row.meaning).filter((meaning) => meaning.trim().length > 0);
}
