const WATCHED_KEY = "reallife-watched-videos";

export function getWatchedVideos(): string[] {
  const stored = localStorage.getItem(WATCHED_KEY);
  if (!stored) return [];
  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed) || !parsed.every((id) => typeof id === "string")) {
    throw new Error("O histórico de vídeos assistidos está inválido.");
  }
  return parsed;
}

export function saveWatchedVideo(videoId: string): void {
  const watched = getWatchedVideos();
  if (!watched.includes(videoId)) {
    localStorage.setItem(WATCHED_KEY, JSON.stringify([...watched, videoId]));
  }
}

export type WatchedRange = [number, number];

export function addWatchedRange(ranges: WatchedRange[], start: number, end: number): WatchedRange[] {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return ranges;
  const sorted: WatchedRange[] = [...ranges.map(([a, b]): WatchedRange => [a, b]), [start, end]];
  sorted.sort((a, b) => a[0] - b[0]);
  const merged: WatchedRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1] + 1.5) {
      last[1] = Math.max(last[1], range[1]);
    } else {
      merged.push([...range]);
    }
  }
  return merged;
}

export function addPlaybackSample(
  ranges: WatchedRange[],
  previous: number,
  current: number,
  elapsedSeconds: number,
  playbackRate: number,
): WatchedRange[] {
  const delta = current - previous;
  if (!Number.isFinite(elapsedSeconds) || !Number.isFinite(playbackRate) ||
      elapsedSeconds < 0 || playbackRate <= 0 ||
      delta <= 0 || delta > elapsedSeconds * Math.max(playbackRate, 1) + 1) {
    return ranges;
  }
  return addWatchedRange(ranges, previous, current);
}

export function isVideoWatched(ranges: WatchedRange[], duration: number): boolean {
  return Number.isFinite(duration) && duration > 0 &&
    ranges.length === 1 && ranges[0][0] <= 1.5 && ranges[0][1] >= duration - 2;
}

export function getChoiceOptions(answer: string, pool: string[], random = Math.random): string[] {
  const correct = answer.trim();
  if (!correct) return [];
  const seen = new Set([correct.toLocaleLowerCase("pt-BR")]);
  const candidates: string[] = [];
  for (const value of pool) {
    const option = value.trim();
    const key = option.toLocaleLowerCase("pt-BR");
    if (option && !seen.has(key)) {
      seen.add(key);
      candidates.push(option);
    }
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const options = [correct, ...candidates.slice(0, 3)];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
}
