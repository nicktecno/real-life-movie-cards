import Link from "next/link";
import { CheckCircle2, Sparkles } from "lucide-react";
import { FlashcardSession } from "@/components/FlashcardSession";
import { getMeaningOptions, getStudiedCardCount, getStudyQueue } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function GlobalStudyPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; limit?: string }>;
}) {
  const params = await searchParams;
  const includeAll = params.mode === "all";
  const parsedLimit = Number(params.limit || "25");
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(Math.floor(parsedLimit), 1), 100)
    : 25;

  const [cards, meanings, studiedCount] = await Promise.all([
    getStudyQueue({ onlyStudied: true, includeAll, limit }),
    getMeaningOptions(),
    getStudiedCardCount(),
  ]);

  if (cards.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-slate-900/60 p-8 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
          {studiedCount === 0 ? (
            <Sparkles className="h-6 w-6" />
          ) : (
            <CheckCircle2 className="h-6 w-6" />
          )}
        </div>

        <h1 className="text-2xl font-bold text-white">
          {studiedCount === 0
            ? "Seu deck de memória de longo prazo está vazio"
            : "Revisão de longo prazo em dia!"}
        </h1>

        <p className="text-sm text-slate-400">
          {studiedCount === 0
            ? "Escolha um vídeo, marque como assistido e estude suas palavras. Cada palavra estudada entra automaticamente aqui com repetição espaçada (FSRS)."
            : `Você já tem ${studiedCount} palavra(s) na sua memória de longo prazo, todas agendadas para os próximos dias.`}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {studiedCount > 0 && !includeAll && (
            <Link
              href="/study?mode=all"
              className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Praticar palavras estudadas ({studiedCount})
            </Link>
          )}
          <Link
            href="/"
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/10"
          >
            {studiedCount === 0 ? "Escolher um filme" : "Voltar aos filmes"}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <FlashcardSession
      initialCards={cards}
      meanings={meanings}
      deckTitle={
        includeAll
          ? "Treino livre · Memória de longo prazo"
          : "Revisão espaçada · Memória de longo prazo"
      }
      backHref="/"
      isGlobalReview
    />
  );
}
