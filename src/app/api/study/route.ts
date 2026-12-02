import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getMeaningOptions, getStudyQueue } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const deckId = searchParams.get("deckId") || undefined;
  const mode = searchParams.get("mode") || "due";
  const limitParam = Number(searchParams.get("limit") || "25");

  const cards = await getStudyQueue({
    deckId,
    includeAll: mode === "all",
    limit: Number.isFinite(limitParam) ? limitParam : 25,
  });

  return NextResponse.json({ cards });
}

const GlobalStudySchema = z.object({
  deckIds: z.array(z.string().min(1).max(64)).max(5000),
  includeAll: z.boolean(),
  limit: z.number().int().min(1).max(100),
});

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = GlobalStudySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados de revisão inválidos." }, { status: 400 });
  }
  try {
    const [cards, meanings] = await Promise.all([
      getStudyQueue(parsed.data),
      getMeaningOptions(),
    ]);
    return NextResponse.json({ cards, meanings });
  } catch (error) {
    console.error("Erro ao carregar revisão:", error);
    return NextResponse.json({ error: "Não foi possível carregar a revisão." }, { status: 500 });
  }
}
