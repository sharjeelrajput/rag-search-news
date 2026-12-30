
import { ChatOllama } from "@langchain/ollama";

const routerModel = new ChatOllama({
  model: process.env.OLLAMA_MODEL || "gemma3:4b",
  baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
  temperature: 0,
});

export type QueryRoute = {
  action:
    | "new_search"
    | "followup_source"
    | "general_followup"
    | "clarification";

  searchQuery?: string;
  sourceNumbers?: number[];
  explanation?: string;
};

const ALLOWED_ACTIONS = [
  "new_search",
  "followup_source",
  "general_followup",
  "clarification",
] as const;

type AvailableSource = {
  sourceNumber?: number;
  citationId?: number;
  articleId?: string;
  title?: string;
  [key: string]: any;
};

// Get source numbers available in the conversation.
function getAvailableSourceNumbers(
  sources: AvailableSource[]
): number[] {
  return sources
    .map((source) =>
      Number(source.sourceNumber ?? source.citationId)
    )
    .filter(
      (number) =>
        Number.isInteger(number) && number > 0
    );
}

// Handle explicit source requests without relying on the LLM.
function detectExplicitSourceRequest(
  message: string,
  availableSources: AvailableSource[]
): QueryRoute | null {
  const normalized = message.toLowerCase().trim();

  const explicitSourceIntent =
    /\b(source|article|news)\b/.test(normalized) &&
    /\b(load|show|open|read|fetch|full|original|link|details|explain|summarize|tell me more|share|give me|compare)\b/.test(
      normalized
    );

  if (!explicitSourceIntent) {
    return null;
  }

  const sourceNumbers = getAvailableSourceNumbers(
    availableSources
  );

  // Match source 2, article 2, source number 2, etc.
  const matches = [
    ...normalized.matchAll(
      /\b(?:source|article)\s*(?:number\s*)?#?\s*(\d+)\b/g
    ),
  ];

  const requestedNumbers = [
    ...new Set(
      matches.map((match) => Number(match[1]))
    ),
  ];

  // Also support "first article", "second news", etc.
  const ordinalMap: Record<string, number> = {
    first: 1,
    second: 2,
    third: 3,
    fourth: 4,
    fifth: 5,
    sixth: 6,
    seventh: 7,
    eighth: 8,
    ninth: 9,
    tenth: 10,
  };

  for (const [ordinal, number] of Object.entries(
    ordinalMap
  )) {
    if (
      new RegExp(
        `\\b${ordinal}\\s+(?:source|article|news)\\b`
      ).test(normalized)
    ) {
      requestedNumbers.push(number);
    }
  }

  const uniqueNumbers = [...new Set(requestedNumbers)];

  if (!uniqueNumbers.length) {
    return null;
  }

  const unavailableNumbers = uniqueNumbers.filter(
    (number) => !sourceNumbers.includes(number)
  );

  if (unavailableNumbers.length) {
    return {
      action: "clarification",
      sourceNumbers: [],
      explanation:
        `Source ${unavailableNumbers.join(", ")} is not available in the current conversation. Please choose an available source.`,
    };
  }

  return {
    action: "followup_source",
    sourceNumbers: uniqueNumbers,
    searchQuery: "",
    explanation:
      `The user explicitly requested existing source ${uniqueNumbers.join(", ")}.`,
  };
}

export async function routeUserQuery({
  message,
  history,
  availableSources,
}: {
  message: string;
  history: string;
  availableSources: any[];
}): Promise<QueryRoute> {

  // 1. Handle explicit source requests first.
  const explicitRoute = detectExplicitSourceRequest(
    message,
    availableSources
  );

  if (explicitRoute) {
    console.log("Explicit source route:", explicitRoute);
    return explicitRoute;
  }

  // 2. Ask LLM to classify other messages.
  const prompt = `
You are a query router for a conversational news RAG assistant.

Classify ONLY the latest user message.

You MUST select exactly ONE action from this list:

- new_search
- followup_source
- general_followup
- clarification

ACTION DEFINITIONS:

1. new_search:
Use when the user requests new news or information
from the news database.

Examples:
- Find the latest OpenAI news.
- Search news about Google.
- What are the latest AI developments?
- Any news about the US?

2. followup_source:
Use when the user refers to an existing article
or previously returned source.

Examples:
- Tell me more about source 1.
- Share its original link.
- Explain the second article.
- Compare source 1 and source 2.
- Give me the full article.

3. general_followup:
Use for conversational follow-up questions that
depend on previous conversation but do not request
a specific article.

Examples:
- What does that mean?
- Explain this in simpler words.
- Why is this important?

4. clarification:
Use when the request is ambiguous or the required
source is unavailable.

IMPORTANT RULES:

- Return EXACTLY ONE action.
- Never combine actions.
- Never return multiple actions separated by a pipe.
- Do not return descriptions inside the action field.
- Consider conversation history.
- Only select sources present in AVAILABLE SOURCES.
- Never invent source numbers or article IDs.
- A request for new news must use new_search.
- An explicit reference to an existing article must use followup_source.

CONVERSATION HISTORY:
${history || "No previous conversation."}

AVAILABLE SOURCES:
${JSON.stringify(availableSources)}

LATEST USER MESSAGE:
${message}

Return ONLY valid JSON.

The action value must be exactly ONE of these strings:
"new_search"
"followup_source"
"general_followup"
"clarification"

Example response for a new search:
{
  "action": "new_search",
  "searchQuery": "latest OpenAI news",
  "sourceNumbers": [],
  "explanation": "The user requested new news."
}

Example response for a source follow-up:
{
  "action": "followup_source",
  "searchQuery": "",
  "sourceNumbers": [2],
  "explanation": "The user requested source 2."
}

Example response for a general follow-up:
{
  "action": "general_followup",
  "searchQuery": "",
  "sourceNumbers": [],
  "explanation": "The user asked a conversational follow-up."
}

Example response for clarification:
{
  "action": "clarification",
  "searchQuery": "",
  "sourceNumbers": [],
  "explanation": "The request needs clarification."
}
`;

  const response = await routerModel.invoke(prompt);

  const content = String(response.content);

  console.log("Router raw response:", content);

  // 3. Parse and validate model response.
  const route = parseRouterResponse(content);

  // 4. Verify source numbers against available sources.
  if (route.action === "followup_source") {
    const availableNumbers = getAvailableSourceNumbers(
      availableSources
    );

    const validNumbers = route.sourceNumbers.filter(
      (number) => availableNumbers.includes(number)
    );

    if (!validNumbers.length) {
      return {
        action: "clarification",
        sourceNumbers: [],
        explanation:
          "I couldn't identify an available article. Please specify which source you mean.",
      };
    }

    route.sourceNumbers = validNumbers;
  }

  console.log("Final router result:", route);

  return route;
}

function parseRouterResponse(
  content: string
): QueryRoute {

  // Remove Markdown JSON fences if returned by Gemma.
  const cleaned = content
    .replace(/```(?:json)?/gi, "")
    .trim();

  // Extract JSON object.
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);

  if (!jsonMatch) {
    throw new Error(
      `Router did not return valid JSON: ${content}`
    );
  }

  const parsed = JSON.parse(jsonMatch[0]);

  let action = String(parsed.action || "")
    .trim()
    .toLowerCase();

  // Handle accidental combined action output.
  if (action.includes("|")) {
    const actions = action
      .split("|")
      .map((item: string) => item.trim());

    if (actions.length === 1) {
      action = actions[0];
    } else {
      throw new Error(
        `Router returned multiple actions: ${action}`
      );
    }
  }

  if (
    !ALLOWED_ACTIONS.includes(
      action as (typeof ALLOWED_ACTIONS)[number]
    )
  ) {
    throw new Error(
      `Invalid router action: ${action}`
    );
  }

  const sourceNumbers = Array.isArray(
    parsed.sourceNumbers
  )
    ? parsed.sourceNumbers
        .map(Number)
        .filter(
          (number: number) =>
            Number.isInteger(number) && number > 0
        )
    : [];

  return {
    action: action as QueryRoute["action"],
    searchQuery:
      typeof parsed.searchQuery === "string"
        ? parsed.searchQuery.trim()
        : "",
    sourceNumbers: [...new Set(sourceNumbers)],
    explanation:
      typeof parsed.explanation === "string"
        ? parsed.explanation
        : "",
  };
}
