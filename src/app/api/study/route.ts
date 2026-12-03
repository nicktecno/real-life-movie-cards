import { NextRequest, NextResponse } from "next/server";
import { getStudyQueue } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const deckId = searchParams.get("deckId") || undefined;
  const mode = searchParams.get("mode") || "due";
  const limitParam = Number(searchParams.get("limit") || "25");

  const cards = await getStudyQueue({
    deckId,
    onlyStudied: !deckId,
    includeAll: mode === "all",
    limit: Number.isFinite(limitParam) ? limitParam : 25,
  });

  return NextResponse.json({ cards });
}
