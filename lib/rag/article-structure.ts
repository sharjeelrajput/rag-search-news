
export type ArticleBlock = {
  type: "heading" | "paragraph";
  level?: number;
  text: string;
};

export type ContextualBlock = {
  section?: string;
  text: string;
};

export type ContextualChunk = {
  section?: string;
  text: string;
};

const isNoiseLine = (line: string): boolean => {
  const value = line.trim();

  if (!value) return true;
  if (/^©\s*/.test(value)) return true;
  if (/^home\s*>/i.test(value)) return true;

  if (
    /^♦\s*(Receive daily updates|Download the UN News app)/i.test(value)
  ) {
    return true;
  }

  return false;
};

function removeKnownNoise(input: string): string {
  let text = input
    .replace(/♦\s*Receive daily updates[\s\S]*$/i, "")
    .replace(/♦\s*Download the UN News app[\s\S]*$/i, "");

  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const result: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (!line) {
      result.push("");
      continue;
    }

    // Remove image credit and its next non-empty caption line.
    if (/^©\s*/.test(line)) {
      let next = i + 1;

      while (next < lines.length && !lines[next].trim()) {
        next++;
      }

      if (next < lines.length) {
        i = next;
      }

      continue;
    }

    if (/^home\s*>/i.test(line)) continue;

    if (
      /^♦\s*(Receive daily updates|Download the UN News app)/i.test(line)
    ) {
      continue;
    }

    result.push(line);
  }

  return result.join("\n");
}

// Separate numbered headings from the surrounding article text.
function separateNumberedHeadings(text: string): string {
  return text.replace(
    /(?<!\d)(\d{1,2}\.\s+(?:[A-Z][a-z]+|for|in|and|of|the)(?:\s+(?:[A-Z][a-z]+|for|in|and|of|the)){1,5})(?=\s+[a-z])/g,
    "\n\n$1\n\n"
  );
}

// Separate a short question-style heading when attached to following text.
function separateQuestionHeadings(text: string): string {
  return text.replace(
    /(^|[.!?]\s)([A-Z][^.!?\n]{2,75}\?)(?=[A-Z“])/g,
    "$1\n\n$2\n\n"
  );
}

function separateInlineHeadings(text: string): string {
  return text
    // Heading followed immediately by the next sentence
    .replace(
      /(Running dry|Drop of promise|Floods and droughts|What happens next\?)(?=[A-Z“])/g,
      "\n\n$1\n\n"
    )
    // Heading preceded by the previous sentence
    .replace(
      /(?<=[.!?])\s+(Running dry|Drop of promise|Floods and droughts|What happens next\?)(?=[A-Z“])/g,
      "\n\n$1\n\n"
    );
}

const isHeading = (line: string): boolean => {
  const value = line.trim();

  if (
    /^\d{1,2}\.\s+(?:[A-Z][a-z]+|for|in|and|of|the)(?:\s+(?:[A-Z][a-z]+|for|in|and|of|the)){1,5}$/.test(value)
  ) {
    return true;
  }

  if (
    /^(Running dry|Drop of promise|Floods and droughts|What happens next\?)$/i.test(value)
  ) {
    return true;
  }

  return false;
};
export function extractArticleStructure(
  input: string
): ArticleBlock[] {
  if (!input?.trim()) return [];

  let normalizedInput = removeKnownNoise(input);

normalizedInput = separateInlineHeadings(normalizedInput);
normalizedInput = separateNumberedHeadings(normalizedInput);
normalizedInput = separateQuestionHeadings(normalizedInput);

  const lines = normalizedInput
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(line => line.trim())
    .filter(line => !isNoiseLine(line));

  const blocks: ArticleBlock[] = [];

  for (const line of lines) {
    if (!line) continue;

    if (isHeading(line)) {
      blocks.push({
        type: "heading",
        text: line,
        level: 2,
      });
    } else {
      blocks.push({
        type: "paragraph",
        text: line,
      });
    }
  }

  return blocks;
}

// Keep this function for normal structured article formatting.
export function formatArticleBlocks(
  blocks: ArticleBlock[]
): string {
  return blocks
    .map(block =>
      block.type === "heading"
        ? `\n\n${block.text}\n\n`
        : block.text
    )
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Attach the current section to each paragraph.
export function addSectionContext(
  blocks: ArticleBlock[]
): ContextualBlock[] {
  let currentSection: string | undefined;

  const result: ContextualBlock[] = [];

  for (const block of blocks) {
    if (block.type === "heading") {
      currentSection = block.text;
      continue;
    }

    const text = normalizeSentenceSpacing(block.text.trim());

    if (!text) continue;

    result.push({
      ...(currentSection ? { section: currentSection } : {}),
      text,
    });
  }

  return result;
}

function normalizeSentenceSpacing(text: string): string {
  return text.replace(/([.!?])(?=[A-Z“])/g, "$1 ");
}