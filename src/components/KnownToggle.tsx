"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, Undo2 } from "lucide-react";

export function KnownToggle({
  cardId,
  initialKnown,
}: {
  cardId: number;
  initialKnown: boolean;
}) {
  const [known, setKnown] = useState(initialKnown);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const toggle = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/cards/${cardId}/known`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ known: !known }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Não foi possível atualizar a palavra.");
      }
      setKnown(!known);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível atualizar a palavra.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={toggle}
        disabled={saving}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
          known
            ? "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
        }`}
      >
        {known ? <Undo2 className="h-3.5 w-3.5" /> : <CheckCheck className="h-3.5 w-3.5" />}
        <span>{known ? "Voltar a estudar" : "Já sei, não repetir"}</span>
      </button>
      {error && (
        <p role="alert" className="text-[11px] text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
}
