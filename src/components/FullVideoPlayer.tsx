"use client";

import { useEffect, useId, useRef, useState } from "react";
import { addPlaybackSample, isVideoWatched, type WatchedRange } from "@/lib/study";
import { loadYouTubeIframeApi, type YTPlayer } from "./YouTubeClipPlayer";

export function FullVideoPlayer({ videoId, onComplete }: { videoId: string; onComplete: () => void }) {
  const id = `yt-full-${useId().replace(/:/g, "")}`;
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [finished, setFinished] = useState(false);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;

  useEffect(() => {
    let cancelled = false;
    let player: YTPlayer | null = null;
    let ranges: WatchedRange[] = [];
    let last: { position: number; time: number } | null = null;
    let playing = false;
    let ready = false;

    const sample = (target: YTPlayer) => {
      const position = target.getCurrentTime();
      const now = performance.now();
      const duration = target.getDuration();
      if (last && playing) {
        const elapsed = (now - last.time) / 1000;
        ranges = addPlaybackSample(ranges, last.position, position, elapsed, target.getPlaybackRate());
      }
      last = { position, time: now };
      if (duration > 0) {
        const covered = ranges.reduce((sum, [start, end]) => sum + end - start, 0);
        setProgress(Math.min(100, Math.floor(covered / duration * 100)));
      }
    };

    const timeout = window.setTimeout(() => {
      if (!ready && !cancelled) setError("Não foi possível carregar o player do YouTube. Verifique sua conexão e recarregue a página.");
    }, 15000);

    loadYouTubeIframeApi().then(() => {
      if (cancelled || !window.YT?.Player) return;
      player = new window.YT.Player(id, {
        videoId,
        playerVars: { rel: 0, playsinline: 1 },
        events: {
          onReady: () => {
            ready = true;
            window.clearTimeout(timeout);
            setError(null);
          },
          onError: () => {
            setError("Este vídeo não pode ser reproduzido aqui. Escolha outro vídeo para estudar.");
          },
          onStateChange: ({ data, target }) => {
            if (data === 1) {
              setError(null);
              playing = true;
              last = { position: target.getCurrentTime(), time: performance.now() };
            } else {
              if (playing) sample(target);
              playing = false;
              last = null;
              if (data === 0) {
                if (isVideoWatched(ranges, target.getDuration())) {
                  setFinished(true);
                  completeRef.current();
                } else {
                  setError("O vídeo chegou ao fim, mas ainda há trechos não assistidos. Volte e assista aos trechos que faltam.");
                }
              }
            }
          },
        },
      });
    });

    const interval = window.setInterval(() => {
      if (player && playing) sample(player);
    }, 500);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      window.clearInterval(interval);
      player?.destroy();
    };
  }, [id, videoId]);

  return (
    <div className="space-y-3">
      <div className="aspect-video overflow-hidden rounded-2xl bg-black">
        <div id={id} className="h-full w-full" />
      </div>
      <p className="text-sm text-slate-400">Assistido nesta sessão: {progress}%. Avançar o vídeo não conta como trecho assistido.</p>
      {error && <p role="alert" className="text-sm text-amber-300">{error}</p>}
      {finished && <button type="button" onClick={onComplete} className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950">Continuar para os cards</button>}
    </div>
  );
}
