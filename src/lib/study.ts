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
