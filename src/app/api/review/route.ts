import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { flashcards, getDb, isDatabaseConfigured, reviewLogs } from "@/db";
import { getRatingPreviews, scheduleNextReview, type ReviewRating } from "@/lib/fsrs";

const ReviewBodySchema = z.object({
  cardId: z.number().int().positive(),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  mode: z.enum(["flip", "spelling", "choice"]).optional().default("flip"),
});

export async function POST(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "DATABASE_URL não configurada" },
      { status: 503 }
    );
  }

  try {
    const json = await request.json();
    const parsed = ReviewBodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados inválidos", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { cardId, rating, mode } = parsed.data;
    const db = getDb();

    const [existing] = await db
      .select()
      .from(flashcards)
      .where(eq(flashcards.id, cardId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Flashcard não encontrado" }, { status: 404 });
    }

    const now = new Date();
    const nextState = scheduleNextReview(existing, rating as ReviewRating, now);

    const [updated] = await db
      .update(flashcards)
      .set(nextState)
      .where(eq(flashcards.id, cardId))
      .returning();

    await db.insert(reviewLogs).values({
      cardId,
      rating,
      mode,
      reviewedAt: now,
    });

    return NextResponse.json({
      card: updated,
      previews: getRatingPreviews(updated, now),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao salvar revisão";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
