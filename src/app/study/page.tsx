import { FlashcardSession } from "@/components/FlashcardSession";
import { getStudyQueue } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function GlobalStudyPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; limit?: string }>;
}) {
  const params = await searchParams;
  const includeAll = params.mode === "all";
  const limit = Number(params.limit || "25");

  const cards = await getStudyQueue({
    includeAll,
    limit: Number.isFinite(limit) ? limit : 25,
  });

  return (
    <FlashcardSession
      initialCards={cards}
      deckTitle={includeAll ? "Treino Livre · Todos os Filmes" : "Revisão Diária · Todos os Filmes"}
      backHref="/"
    />
  );
}
