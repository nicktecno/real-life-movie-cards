import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { flashcards, getDb, isDatabaseConfigured } from "@/db";

const KnownBodySchema = z.object({
  known: z.boolean().optional().default(true),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ cardId: string }> }
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "DATABASE_URL não configurada" }, { status: 503 });
  }

  const { cardId: rawId } = await context.params;
  const cardId = Number(rawId);
  if (!Number.isInteger(cardId) || cardId <= 0) {
    return NextResponse.json({ error: "Flashcard inválido" }, { status: 400 });
  }

  try {
    const rawBody = await request.json().catch(() => ({}));
    const parsed = KnownBodySchema.safeParse(rawBody);
    const known = parsed.success ? parsed.data.known : true;

    const [updated] = await getDb()
      .update(flashcards)
      .set({ knownAt: known ? new Date() : null })
      .where(eq(flashcards.id, cardId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Flashcard não encontrado" }, { status: 404 });
    }
    return NextResponse.json({ card: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao atualizar flashcard";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
