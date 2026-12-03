import { notFound } from "next/navigation";
import { DeckStudy } from "@/components/DeckStudy";
import { getDeckWithCards, getMeaningOptions, getStudyQueue } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function DeckStudyPage({
  params,
  searchParams,
}: {
  params: Promise<{ deckId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const { deckId } = await params;
  const query = await searchParams;
  const includeAll = query.mode === "all";

  const deckData = await getDeckWithCards(deckId);
  if (!deckData) notFound();

  const [cards, meanings] = await Promise.all([
    getStudyQueue({
      deckId,
      includeAll,
      limit: 50,
    }),
    getMeaningOptions(),
  ]);

  return (
    <DeckStudy
      cards={cards}
      meanings={meanings}
      deckTitle={deckData.deck.movieTitle}
      deckId={deckId}
      initialWatched={Boolean(deckData.deck.watchedAt)}
    />
  );
}
