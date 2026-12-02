import { GlobalStudy } from "@/components/GlobalStudy";

export const dynamic = "force-dynamic";

export default async function GlobalStudyPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; limit?: string }>;
}) {
  const params = await searchParams;
  const includeAll = params.mode === "all";
  const limit = Number(params.limit || "25");

  return (
    <GlobalStudy includeAll={includeAll} limit={Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 100) : 25} />
  );
}
