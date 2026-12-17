
import { ChatOllama } from "@langchain/ollama";
import {
  retrieveNews,
  type RetrievedNews,
} from "@/lib/rag/retriever";

const llm = new ChatOllama({
  model: process.env.OLLAMA_MODEL || "gemma3:4b",
  baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
  temperature: 0.2,
});

const MAX_CONTEXT_CHARS = 12000;
const MAX_CHUNK_CHARS = 2500;

function buildContext(sources: RetrievedNews[]) {
  let context = "";

  const selectedSources = [];

  for (const [index, source] of sources.entries()) {
    const text = source.text.slice(0, MAX_CHUNK_CHARS);

    const sourceContext = `
[SOURCE ${index + 1}]
Title: ${source.title}
Publisher: ${source.source}
Published: ${source.publishedAt || "Unknown"}
URL: ${source.url}
Section: ${source.section || "General"}

Content:
${text}
`;

    if (
      context.length + sourceContext.length >
      MAX_CONTEXT_CHARS
    ) {
      break;
    }

    context += sourceContext;
    selectedSources.push({
      ...source,
      citationId: index + 1,
    });
  }

  return {
    context,
    selectedSources,
  };
}

export async function generateNewsAnswer(query: string) {
  // 1. Retrieve relevant news.

//   console.log("QUERY is ", query);
  const retrievedNews = await retrieveNews(query);

  if (!retrievedNews.length) {
    return {
      answer:
        "I couldn't find relevant news articles in your news feed to answer this question.",
      sources: [],
    };
  }

//   console.log(" retrieveNews " ,retrieveNews);

  // 2. Build a limited context for the LLM.
  const { context, selectedSources } = buildContext(retrievedNews);

  // 3. Ask the LLM to answer using only retrieved context.
  const systemPrompt = `
You are a news research copilot.

Your job is to answer user questions using the supplied news articles.

RULES:
1. Use only the provided news context.
2. Do not invent facts, dates, statistics, or events.
3. If the context does not contain enough information, clearly say so.
4. Explain the information in simple, clear language.
5. When making a factual claim, cite its source name using [Source Name], [Source link], etc.
6. Use only citation numbers present in the supplied context.
7. Do not create fake URLs or sources.
8. If sources disagree, explain the difference.
9. Distinguish reported facts from your own summary.

NEWS CONTEXT:
${context}
`;

  const response = await llm.invoke([
    ["system", systemPrompt],
    ["human", query],
  ]);

  const answer =
    typeof response.content === "string"
      ? response.content
      : JSON.stringify(response.content);

  // 4. Return answer and the actual sources used.
  return {
    answer,
    sources: selectedSources.map((source) => ({
      citationId: source.citationId,
      title: source.title,
      source: source.source,
      publishedAt: source.publishedAt,
      url: source.url,
    })),
  };
}