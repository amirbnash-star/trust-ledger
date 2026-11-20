/* A fake Claude for local development without an API key and for end-to-end tests (MOCK_EXTERNAL=1).
 * Answers depend on the run number in the prompt, so runs differ the way real independent runs do. */
import type { AskOptions, ClaudeCaller } from '../claude/client';

const MARTINEAU = {
  title: 'Vitamin D supplementation to prevent acute respiratory tract infections: systematic review and meta-analysis of individual participant data',
  authors: 'Martineau AR et al.', year: 2017, venue: 'BMJ', type: 'systematic-review', stance: 'supports',
};
const MADE_UP = { title: 'Quantum resonance of cholecalciferol in alveolar tissue', authors: 'Nobody X et al.', year: 2019, venue: 'Journal of Imaginary Medicine', type: 'peer-reviewed', stance: 'supports' };
const NHS = { title: 'Vitamin D', authors: 'NHS', year: 2020, venue: 'nhs.uk', type: 'government', stance: 'supports' };

function runAnswer(i: number) {
  const claims = [
    { text: 'Supplementation slightly reduces the risk of acute respiratory infections.', sources: [MARTINEAU] },
    { text: 'The benefit is largest in people who start out deficient.', sources: i % 2 ? [MARTINEAU] : [] },
  ];
  if (i % 3 === 0) claims.push({ text: 'Vitamin D prevents COVID-19.', sources: [MADE_UP] });
  else claims.push({ text: 'UK advice is 10 micrograms a day in autumn and winter.', sources: [NHS] });
  if (i === 2) claims.push({ text: 'Large monthly doses do not help.', sources: [] });
  return { answer: `Mock answer from run ${i}. Vitamin D gives a small benefit, mainly for people who are deficient.`, claims };
}

function judgeAnswer(prompt: string) {
  const ids = [...prompt.matchAll(/^(r\d+c\d+): (.*)$/gm)].map((m) => ({ id: m[1]!, text: m[2]! }));
  const groups = new Map<string, string[]>();
  for (const c of ids) groups.set(c.text, [...(groups.get(c.text) ?? []), c.id]);
  const clusters = [...groups.entries()].map(([statement, members], n) => ({ id: 'k' + (n + 1), statement, members, conflictsWith: [] as string[] }));
  const covid = clusters.find((c) => /COVID/.test(c.statement));
  const uk = clusters.find((c) => /UK advice/.test(c.statement));
  if (covid && uk) { covid.conflictsWith.push(uk.id); uk.conflictsWith.push(covid.id); }
  return { summary: 'Mock summary: most runs agree on a small benefit.', clusters };
}

export function createMockClaude(): ClaudeCaller {
  const usage = { calls: 0, inputTokens: 0, outputTokens: 0 };
  return {
    usage,
    async ask<T>(o: AskOptions<T>) {
      usage.calls++;
      usage.inputTokens += Math.ceil(o.prompt.length / 4);
      await new Promise((r) => setTimeout(r, 150));
      const run = o.prompt.match(/^You are run (\d+) of/);
      const json = run ? runAnswer(Number(run[1])) : o.label === 'judge' ? judgeAnswer(o.prompt) : {};
      usage.outputTokens += Math.ceil(JSON.stringify(json).length / 4);
      return { value: o.parse(json), model: 'mock-claude' };
    },
  };
}
