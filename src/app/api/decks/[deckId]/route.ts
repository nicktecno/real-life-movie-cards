import { NextResponse } from "next/server";
import { getDeckWithCards } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ deckId: string }> }
) {
  const { deckId } = await context.params;
  const result = await getDeckWithCards(deckId);
  if (!result) {
    return NextResponse.json({ error: "Deck não encontrado" }, { status: 404 });
  }
  return NextResponse.json(result);
}
