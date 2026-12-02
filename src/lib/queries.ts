import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { decks, flashcards, getDb, isDatabaseConfigured, reviewLogs } from "@/db";
import type { Deck, Flashcard } from "@/db/schema";
import { getRatingPreviews, type RatingPreview } from "./fsrs";

export interface DeckSummary extends Deck {
  totalCards: number;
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
    totalCards: number;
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
        totalCards: 0,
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
          dueCards: sql<number>`count(*) filter (where ${flashcards.due} <= ${now})::int`,
          masteredCards: sql<number>`count(*) filter (where ${flashcards.state} = 2 and ${flashcards.scheduledDays} >= 7)::int`,
          newCards: sql<number>`count(*) filter (where ${flashcards.state} = 0)::int`,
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
        dueCards: agg?.dueCards ?? 0,
        masteredCards: agg?.masteredCards ?? 0,
        newCards: agg?.newCards ?? 0,
      };
    });

    const totalCards = summaries.reduce((acc, d) => acc + d.totalCards, 0);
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
        totalCards,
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
        totalCards: 0,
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
  const dueCards = cards.filter((c) => new Date(c.due) <= now).length;
  const masteredCards = cards.filter((c) => c.state === 2 && c.scheduledDays >= 7).length;

  return {
    deck,
    cards,
    stats: {
      totalCards: cards.length,
      dueCards,
      masteredCards,
    },
  };
}

export async function getStudyQueue(options: {
  deckId?: string;
  deckIds?: string[];
  includeAll?: boolean;
  limit?: number;
}): Promise<StudyCard[]> {
  if (!isDatabaseConfigured()) return [];
  if (options.deckIds && options.deckIds.length === 0) return [];
  const db = getDb();
  const now = new Date();
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100);

  const conditions = [];
  if (options.deckId) {
    conditions.push(eq(flashcards.deckId, options.deckId));
  }
  if (options.deckIds) {
    conditions.push(inArray(flashcards.deckId, options.deckIds));
  }
  if (!options.includeAll) {
    conditions.push(lte(flashcards.due, now));
  }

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
    .orderBy(asc(flashcards.due), asc(flashcards.clipStartSec), asc(flashcards.id))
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
