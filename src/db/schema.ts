import {
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const CARD_CATEGORIES = [
  "phrasal_verb",
  "idiom",
  "slang",
  "connected_speech",
  "vocabulary",
  "chunk",
] as const;

export type CardCategory = (typeof CARD_CATEGORIES)[number];

export const decks = pgTable("decks", {
  id: text("id").primaryKey(), // YouTube videoId (ex: sHHX4lCbTRs)
  playlistId: text("playlist_id").notNull(),
  playlistOrder: integer("playlist_order").notNull().default(0),
  title: text("title").notNull(),
  movieTitle: text("movie_title").notNull(),
  channelName: text("channel_name").notNull().default("Learn English With TV Series"),
  thumbnailUrl: text("thumbnail_url").notNull(),
  durationSeconds: integer("duration_seconds").notNull().default(0),
  watchedAt: timestamp("watched_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const flashcards = pgTable(
  "flashcards",
  {
    id: serial("id").primaryKey(),
    deckId: text("deck_id")
      .notNull()
      .references(() => decks.id, { onDelete: "cascade" }),
    expression: text("expression").notNull(),
    category: text("category").notNull().default("vocabulary"),
    meaningEn: text("meaning_en").notNull(),
    meaningPt: text("meaning_pt").notNull(),
    exampleSentence: text("example_sentence").notNull(),
    clozeSentence: text("cloze_sentence").notNull(),
    clozeAnswer: text("cloze_answer").notNull(),
    pronunciationNote: text("pronunciation_note").notNull().default(""),
    clipStartSec: integer("clip_start_sec").notNull().default(0),
    clipEndSec: integer("clip_end_sec").notNull().default(10),
    explanationStartSec: integer("explanation_start_sec"),
    // FSRS Spaced Repetition fields
    due: timestamp("due", { withTimezone: true }).defaultNow().notNull(),
    stability: real("stability").notNull().default(0),
    difficulty: real("difficulty").notNull().default(0),
    elapsedDays: integer("elapsed_days").notNull().default(0),
    scheduledDays: integer("scheduled_days").notNull().default(0),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    state: integer("state").notNull().default(0), // 0=New, 1=Learning, 2=Review, 3=Relearning
    lastReview: timestamp("last_review", { withTimezone: true }),
    // Quando preenchido, a palavra é considerada "já sei" e sai de todas as revisões
    knownAt: timestamp("known_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("flashcards_deck_id_idx").on(table.deckId),
    index("flashcards_due_idx").on(table.due),
  ]
);

export const reviewLogs = pgTable(
  "review_logs",
  {
    id: serial("id").primaryKey(),
    cardId: integer("card_id")
      .notNull()
      .references(() => flashcards.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(), // 1=Again, 2=Hard, 3=Good, 4=Easy
    mode: text("mode").notNull().default("flip"), // flip | spelling
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("review_logs_reviewed_at_idx").on(table.reviewedAt)]
);

export type Deck = typeof decks.$inferSelect;
export type NewDeck = typeof decks.$inferInsert;
export type Flashcard = typeof flashcards.$inferSelect;
export type NewFlashcard = typeof flashcards.$inferInsert;
export type ReviewLog = typeof reviewLogs.$inferSelect;
