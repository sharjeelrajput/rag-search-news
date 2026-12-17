
import "dotenv/config";
import dotenv from "dotenv";
import { split } from "sentence-splitter";
import type { ContextualBlock } from "./article-structure";

dotenv.config({ path: ".env.local" });

const CHUNK_SIZE = process.env.CHUNK_SIZE
  ? Number.parseInt(process.env.CHUNK_SIZE)
  : 500;

const CHUNK_OVERLAP = process.env.CHUNK_OVERLAP
  ? Number.parseInt(process.env.CHUNK_OVERLAP)
  : 100;

const MIN_CHUNK_SIZE = process.env.MIN_CHUNK_SIZE
  ? Number.parseInt(process.env.MIN_CHUNK_SIZE)
  : 150;

export type ContextualChunk = {
  section: string | null;
  text: string;
};

export function splitIntoSentences(text: string): string[] {
  return split(text)
    .filter(item => item.type === "Sentence")
    .map(item => item.raw.trim())
    .filter(Boolean);
}

function splitOversizedSentence(sentence: string): string[] {
  const parts: string[] = [];
  let current = "";

  for (const word of sentence.split(/\s+/).filter(Boolean)) {
    if (word.length > CHUNK_SIZE) {
      if (current) parts.push(current);
      current = "";

      for (let i = 0; i < word.length; i += CHUNK_SIZE) {
        parts.push(word.slice(i, i + CHUNK_SIZE));
      }

      continue;
    }

    const candidate = current ? `${current} ${word}` : word;

    if (candidate.length <= CHUNK_SIZE) {
      current = candidate;
    } else {
      parts.push(current);
      current = word;
    }
  }

  if (current) parts.push(current);

  return parts;
}

export function splitIntoChunks(text: string): string[] {
  if (!text.trim()) return [];

  const sentences = splitIntoSentences(text).flatMap(
    splitOversizedSentence
  );

  const chunks: string[] = [];
  let currentChunk = "";

  for (const sentence of sentences) {
    const candidate = currentChunk
      ? `${currentChunk} ${sentence}`
      : sentence;

    if (candidate.length <= CHUNK_SIZE) {
      currentChunk = candidate;
      continue;
    }

    if (currentChunk) {
      chunks.push(currentChunk);
    }

    const words = currentChunk.split(/\s+/);
    let overlap = "";

    for (let i = words.length - 1; i >= 0; i--) {
      const candidateOverlap = [words[i], overlap]
        .filter(Boolean)
        .join(" ");

      if (candidateOverlap.length > CHUNK_OVERLAP) break;

      overlap = candidateOverlap;
    }

    const overlappingChunk = overlap
      ? `${overlap} ${sentence}`
      : sentence;

    currentChunk =
      overlappingChunk.length <= CHUNK_SIZE
        ? overlappingChunk
        : sentence;
  }

  if (currentChunk) {
    chunks.push(currentChunk);
  }

  if (
    chunks.length > 1 &&
    chunks[chunks.length - 1].length < MIN_CHUNK_SIZE
  ) {
    const lastChunk = chunks.pop()!;
    const mergedChunk = `${chunks[chunks.length - 1]} ${lastChunk}`;

    if (mergedChunk.length <= CHUNK_SIZE) {
      chunks[chunks.length - 1] = mergedChunk;
    } else {
      chunks.push(lastChunk);
    }
  }

  return chunks;
}

// Split each section independently so overlap never crosses sections.
export function splitContextualBlocks(
  blocks: ContextualBlock[]
): ContextualChunk[] {
  const groupedBlocks: ContextualBlock[] = [];

  for (const block of blocks) {
    const text = block.text.trim();

    if (!text) continue;

    const previous = groupedBlocks[groupedBlocks.length - 1];

    if (previous && previous.section === block.section) {
      previous.text += "\n\n" + text;
    } else {
      groupedBlocks.push({
        ...(block.section ? { section: block.section } : {}),
        text,
      });
    }
  }

  const result: ContextualChunk[] = [];

  for (const block of groupedBlocks) {
    const chunks = splitIntoChunks(block.text);

    for (const chunk of chunks) {
      result.push({
        section: block.section ?? null,
        text: chunk,
      });
    }
  }

  return result;
}
