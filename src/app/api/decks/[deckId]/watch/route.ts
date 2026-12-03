import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { decks, getDb, isDatabaseConfigured } from "@/db";

const WatchBodySchema = z.object({
  watched: z.boolean().optional().default(true),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ deckId: string }> }
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "DATABASE_URL não configurada" },
      { status: 503 }
    );
  }

  try {
    const { deckId } = await context.params;
    const rawBody = await request.json().catch(() => ({}));
    const parsed = WatchBodySchema.safeParse(rawBody);
    const watched = parsed.success ? parsed.data.watched : true;

    const db = getDb();
    const now = new Date();
    const [updated] = await db
      .update(decks)
      .set({
        watchedAt: watched ? now : null,
        updatedAt: now,
      })
      .where(eq(decks.id, deckId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Deck não encontrado" }, { status: 404 });
    }

    return NextResponse.json({ deck: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erro ao atualizar status do vídeo";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
