// Cheap heuristic. Category from the query is the main signal; this is a second opinion.
// Upgrade later: zero-shot LLM call or embedding similarity against category centroids in Qdrant.
const TECH_TERMS = [
  /\bAI\b/, /artificial intelligence/i, /machine learning/i, /\bLLM\b/, /chatbot/i,
  /software/i, /startup/i, /cyber/i, /semiconductor|chip(s|maker)?\b/i, /\bGPU\b/,
  /smartphone|iphone|android/i, /\bcloud\b/i, /robot/i, /open[- ]source/i, /quantum/i,
  /blockchain|crypto/i, /\bapp\b|\bapps\b/i, /data ?center/i, /nvidia|openai|google|microsoft|apple|meta\b/i,
];

export function techScore(text: string): number {
  return TECH_TERMS.reduce((n, re) => n + (re.test(text) ? 1 : 0), 0);
}