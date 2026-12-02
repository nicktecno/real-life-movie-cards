import { notFound } from "next/navigation";
import { FlashcardSession } from "@/components/FlashcardSession";
import { getDeckWithCards, getStudyQueue } from "@/lib/queries";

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

  let cards = await getStudyQueue({
    deckId,
    includeAll,
    limit: 50,
  });

  // If user clicked "Praticar" on a deck with 0 due cards and no explicit mode, fall back cleanly
  if (cards.length === 0 && !includeAll && deckData.cards.length > 0 && deckData.stats.dueCards === 0) {
    cards = await getStudyQueue({
      deckId,
      includeAll: true,
      limit: 50,
    });
  }

  return (
    <FlashcardSession
      initialCards={cards}
      deckTitle={deckData.deck.movieTitle}
      deckId={deckId}
      backHref={`/decks/${deckId}`}
    />
  );
}
