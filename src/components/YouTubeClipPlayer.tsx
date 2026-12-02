"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { GraduationCap, Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import { formatTimecode } from "@/lib/categories";

declare global {
  interface Window {
    YT?: {
      Player: new (
        elementId: string,
        config: {
          videoId: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (event: { target: YTPlayer }) => void;
            onStateChange?: (event: { data: number; target: YTPlayer }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayer;
      PlayerState?: {
        PLAYING: number;
        PAUSED: number;
        ENDED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YTPlayer {
  loadVideoById: (opts: { videoId: string; startSeconds: number; endSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds: number; endSeconds?: number }) => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlaybackRate: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

let ytApiPromise: Promise<void> | null = null;

export function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

interface YouTubeClipPlayerProps {
  videoId: string;
  startSec: number;
  endSec: number;
  explanationStartSec?: number | null;
  expressionToSpeak?: string;
  replayTrigger?: number;
}

export function YouTubeClipPlayer({
  videoId,
  startSec,
  endSec,
  explanationStartSec,
  expressionToSpeak,
  replayTrigger = 0,
}: YouTubeClipPlayerProps) {
  const uniqueId = useId().replace(/:/g, "");
  const containerId = `yt-player-${uniqueId}`;
  const playerRef = useRef<YTPlayer | null>(null);
  const stopAtRef = useRef<number>(Math.max(endSec, startSec + 4));
  const [ready, setReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [slowMode, setSlowMode] = useState(false);
  const [activeSegment, setActiveSegment] = useState<"clip" | "explanation">("clip");

  const safeEnd = Math.max(endSec, startSec + 4);

  useEffect(() => {
    stopAtRef.current = safeEnd;
  }, [safeEnd]);

  useEffect(() => {
    let cancelled = false;

    loadYouTubeIframeApi().then(() => {
      if (cancelled || !window.YT?.Player) return;
      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
      }

      playerRef.current = new window.YT.Player(containerId, {
        videoId,
        playerVars: {
          start: Math.max(0, Math.floor(startSec)),
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          cc_load_policy: 0,
        },
        events: {
          onReady: (event) => {
            if (cancelled) return;
            setReady(true);
            event.target.cueVideoById({
              videoId,
              startSeconds: Math.max(0, startSec),
            });
          },
          onStateChange: (event) => {
            const playingState = window.YT?.PlayerState?.PLAYING ?? 1;
            setIsPlaying(event.data === playingState);
          },
        },
      });
    });

    return () => {
      cancelled = true;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore destroy race
        }
        playerRef.current = null;
      }
    };
    // Recreate cleanly when videoId changes; timestamp changes are handled by effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, containerId]);

  // Cue new segment when moving to a new card from the same video
  useEffect(() => {
    if (!ready || !playerRef.current) return;
    stopAtRef.current = safeEnd;
    setActiveSegment("clip");
    try {
      playerRef.current.cueVideoById({
        videoId,
        startSeconds: Math.max(0, startSec),
      });
      setIsPlaying(false);
    } catch {
      // ignore if player is mid-init
    }
  }, [videoId, startSec, safeEnd, ready]);

  // Auto-pause when clip reaches end timestamp
  useEffect(() => {
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      try {
        const current = player.getCurrentTime();
        if (current >= stopAtRef.current) {
          player.pauseVideo();
          setIsPlaying(false);
        }
      } catch {
        // ignore transient player errors
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [isPlaying]);

  const playClip = useCallback(() => {
    const player = playerRef.current;
    if (!player || !ready) return;
    stopAtRef.current = safeEnd;
    setActiveSegment("clip");
    player.setPlaybackRate(slowMode ? 0.75 : 1);
    player.seekTo(Math.max(0, startSec), true);
    player.playVideo();
  }, [ready, safeEnd, slowMode, startSec]);

  const togglePlayPause = useCallback(() => {
    const player = playerRef.current;
    if (!player || !ready) return;
    if (isPlaying) {
      player.pauseVideo();
    } else {
      const cur = player.getCurrentTime?.() ?? 0;
      if (cur < startSec - 1 || cur >= stopAtRef.current) {
        playClip();
      } else {
        player.setPlaybackRate(slowMode ? 0.75 : 1);
        player.playVideo();
      }
    }
  }, [isPlaying, playClip, ready, slowMode, startSec]);

  const playExplanation = useCallback(() => {
    const player = playerRef.current;
    if (!player || !ready || explanationStartSec == null) return;
    stopAtRef.current = explanationStartSec + 35;
    setActiveSegment("explanation");
    player.setPlaybackRate(slowMode ? 0.75 : 1);
    player.seekTo(Math.max(0, explanationStartSec), true);
    player.playVideo();
  }, [explanationStartSec, ready, slowMode]);

  const toggleSpeed = useCallback(() => {
    setSlowMode((prev) => {
      const next = !prev;
      try {
        playerRef.current?.setPlaybackRate(next ? 0.75 : 1);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const speakExpression = useCallback(() => {
    if (!expressionToSpeak || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(expressionToSpeak);
    utterance.lang = "en-US";
    utterance.rate = slowMode ? 0.78 : 0.95;
    window.speechSynthesis.speak(utterance);
  }, [expressionToSpeak, slowMode]);

  useEffect(() => {
    if (replayTrigger > 0) {
      playClip();
    }
  }, [replayTrigger, playClip]);

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950/90">
      <div className="relative aspect-video w-full bg-black">
        <div id={containerId} className="h-full w-full" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-slate-900/70 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={togglePlayPause}
            disabled={!ready}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? "Pausar" : "Tocar cena"}</span>
          </button>

          <button
            type="button"
            onClick={playClip}
            disabled={!ready}
            title="Atalho: R"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>
              Repetir ({formatTimecode(startSec)}–{formatTimecode(safeEnd)})
            </span>
          </button>

          <button
            type="button"
            onClick={toggleSpeed}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              slowMode
                ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            {slowMode ? "0.75x Lento" : "1.0x Normal"}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {explanationStartSec != null && (
            <button
              type="button"
              onClick={playExplanation}
              disabled={!ready}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                activeSegment === "explanation"
                  ? "border-indigo-400/50 bg-indigo-500/20 text-indigo-200"
                  : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              <span>Explicação ({formatTimecode(explanationStartSec)})</span>
            </button>
          )}

          {expressionToSpeak && (
            <button
              type="button"
              onClick={speakExpression}
              title="Ouvir pronúncia isolada (TTS)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
            >
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Pronúncia</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
