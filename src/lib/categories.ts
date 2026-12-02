export interface CategoryMeta {
  label: string;
  badgeClass: string;
}

export const CATEGORY_META: Record<string, CategoryMeta> = {
  phrasal_verb: {
    label: "Phrasal Verb",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
  idiom: {
    label: "Idiom / Expressão",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  connected_speech: {
    label: "Connected Speech",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  slang: {
    label: "Gíria / Slang",
    badgeClass: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30",
  },
  chunk: {
    label: "Word Chunk",
    badgeClass: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  },
  vocabulary: {
    label: "Vocabulário",
    badgeClass: "bg-slate-500/20 text-slate-200 border-slate-500/30",
  },
};

export function getCategoryMeta(category: string): CategoryMeta {
  return CATEGORY_META[category] ?? CATEGORY_META.vocabulary;
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’'`]/g, "'")
    .replace(/[^a-z0-9'\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
