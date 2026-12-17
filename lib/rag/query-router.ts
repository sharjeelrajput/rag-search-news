
import { ChatOllama } from "@langchain/ollama";

const routerModel = new ChatOllama({
  model: process.env.OLLAMA_MODEL || "gemma3:4b",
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

export async function routeUserQuery({
  message,
  history,
  availableSources,
}: {
  message: string;
  history: string;
  availableSources: any[];
}): Promise<QueryRoute> {

  const prompt = `
You are a query router for a conversational news RAG assistant.

Your task is to understand the user's latest message
using the available conversation history and decide
which action the application should perform.

AVAILABLE ACTIONS:

1. new_search:
Use when the user asks to find new news or information
that requires searching the news database.

Examples:
- Find the latest OpenAI news.
- Search news about Google.
- What are the latest AI developments?

2. followup_source:
Use when the user asks about an article or source
already returned in the conversation.

Examples:
- Tell me more about source 1.
- What are its main features?
- Share its original link.
- Explain the second article.
- Compare source 1 and source 2.
- Give me the full article.

3. general_followup:
Use when the user asks a conversational question
that can be answered using previous conversation
without retrieving a specific article.

4. clarification:
Use when the user's intention or source reference
cannot be determined confidently from the history
and available sources.

RULES:

- Always consider conversation history.
- Resolve references such as it, its, that article,
  source 1, the first news, and previous results.
- Never invent an article ID or source number.
- Only select sources that exist in AVAILABLE SOURCES.
- If the user explicitly requests new news,
  choose new_search.
- If the user refers to an existing article,
  choose followup_source.
- If the user asks a general conversational follow-up,
  choose general_followup.
- If the reference is ambiguous or unavailable,
  choose clarification.
- Do not perform a new search when the user clearly
  refers to an existing article.

CONVERSATION HISTORY:
${history}

AVAILABLE SOURCES:
${JSON.stringify(availableSources)}

LATEST USER MESSAGE:
${message}

Return ONLY valid JSON in this format:

{
  "action": "new_search | followup_source | general_followup | clarification",
  "searchQuery": "",
  "sourceNumbers": [],
  "explanation": ""
}
`;

  const response = await routerModel.invoke(prompt);

  const content = String(response.content);

  return JSON.parse(content) as QueryRoute;
}
