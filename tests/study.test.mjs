import assert from "node:assert/strict";
import test from "node:test";
import { getChoiceOptions } from "../src/lib/study.ts";

test("choices contain the correct answer and distinct non-empty distractors", () => {
  const choices = getChoiceOptions("Olá", [" Olá ", "olá", "", "Adeus", "Sim", "Não", "Talvez"], () => 0.5);
  assert.equal(choices.length, 4);
  assert.equal(choices.filter((choice) => choice === "Olá").length, 1);
  assert.equal(new Set(choices.map((choice) => choice.toLocaleLowerCase("pt-BR"))).size, 4);
  assert.deepEqual(getChoiceOptions("", ["Sim"]), []);
  assert.deepEqual(getChoiceOptions("Sim", ["SIM", ""]), ["Sim"]);
});
