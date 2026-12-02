import assert from "node:assert/strict";
import test from "node:test";
import { addPlaybackSample, addWatchedRange, getChoiceOptions, isVideoWatched } from "../src/lib/study.ts";

test("requires the complete video and merges watched segments without mutating input", () => {
  const initial = [[0, 30]];
  const withGap = addWatchedRange(initial, 60, 100);
  assert.deepEqual(initial, [[0, 30]]);
  assert.equal(isVideoWatched(withGap, 100), false);
  const completed = addWatchedRange(withGap, 30, 60);
  assert.equal(isVideoWatched(completed, 100), true);
  assert.equal(isVideoWatched([[10, 100]], 100), false);
  assert.equal(isVideoWatched([[0, 100]], 0), false);
});

test("playing counts towards completion but forward and backward seeks do not", () => {
  let ranges = addPlaybackSample([], 0, 1, 1, 1);
  ranges = addPlaybackSample(ranges, 1, 50, 1, 1);
  ranges = addPlaybackSample(ranges, 50, 51, 1, 1);
  ranges = addPlaybackSample(ranges, 51, 5, 1, 1);
  assert.deepEqual(ranges, [[0, 1], [50, 51]]);
  assert.equal(isVideoWatched(ranges, 51), false);
  ranges = addPlaybackSample(ranges, 1, 50, 49, 1);
  assert.equal(isVideoWatched(ranges, 51), true);
});

test("choices contain the correct answer and distinct non-empty distractors", () => {
  const choices = getChoiceOptions("Olá", [" Olá ", "olá", "", "Adeus", "Sim", "Não", "Talvez"], () => 0.5);
  assert.equal(choices.length, 4);
  assert.equal(choices.filter((choice) => choice === "Olá").length, 1);
  assert.equal(new Set(choices.map((choice) => choice.toLocaleLowerCase("pt-BR"))).size, 4);
  assert.deepEqual(getChoiceOptions("", ["Sim"]), []);
  assert.deepEqual(getChoiceOptions("Sim", ["SIM", ""]), ["Sim"]);
});
