"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";

export function WatchDeckButton({
  deckId,
  initialWatched,
}: {
  deckId: string;
  initialWatched: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  if (initialWatched) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300">
        <CheckCircle2 className="h-4 w-4" />
        <span>Vídeo assistido</span>
      </span>
    );
  }

  const handleMarkWatched = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/decks/${encodeURIComponent(deckId)}/watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ watched: true }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Não foi possível marcar como assistido.");
      }
      router.push(`/decks/${deckId}/study`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não foi possível marcar como assistido."
      );
      setSaving(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={handleMarkWatched}
        disabled={saving}
        className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-md shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-50"
      >
        <CheckCircle2 className="h-4 w-4" />
        <span>
          {saving
            ? "Liberando..."
            : "Marcar vídeo como assistido e liberar palavras"}
        </span>
      </button>
      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
}
