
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
const MAX_HISTORY_CHARS = 5000;
const MAX_CHUNK_CHARS = 2500;

export interface NewsAnswerSource {
  citationId?: number;
  sourceNumber?: number;
  articleId?: string;
  title?: string;
  source?: string;
  publishedAt?: string;
  url?: string;
}

interface GenerateNewsAnswerParams {
  query: string;
  context?: string;
  history?: string;
  sources?: NewsAnswerSource[];
  search?: boolean;
}

function buildNewsContext(sources: RetrievedNews[]) {
  let context = "";
  const selectedSources: RetrievedNews[] = [];

  for (const source of sources) {
    const citationId = selectedSources.length + 1;

    const sourceContext = `
[SOURCE ${citationId}]
Title: ${source.title}
Publisher: ${source.source}
Published: ${source.publishedAt || "Unknown"}
URL: ${source.url}
Section: ${source.section || "General"}

Content:
${source.text.slice(0, MAX_CHUNK_CHARS)}
`;

    if (context.length + sourceContext.length > MAX_CONTEXT_CHARS) {
      break;
    }

    context += sourceContext;
    selectedSources.push(source);
  }

  return {
    context,
    selectedSources: selectedSources.map((source, index) => ({
      ...source,
      citationId: index + 1,
    })),
  };
}

export async function generateNewsAnswer({
  query,
  context = "",
  history = "",
  sources = [],
  search = false,
}: GenerateNewsAnswerParams) {

  let newsContext = context;
  let finalSources = sources;

  // New search: retrieve relevant news from Qdrant.
  if (search) {
    console.log("Starting Qdrant retrieval:", query);

    const retrievedNews = await retrieveNews(query);

    console.log("Retrieved news count:", retrievedNews.length);



    // console.log("First retrieved item:", {
    //   title: retrievedNews[0]?.title,
    //   source: retrievedNews[0]?.source,
    //   textLength: retrievedNews[0]?.text?.length,
    //   articleId: retrievedNews[0]?.articleId,
    //   url: retrievedNews[0]?.url,
    // });

    if (!retrievedNews.length) {
      return {
        answer:
          "I couldn't find relevant news articles in your news feed to answer this question.",
        sources: [],
      };
    }

    const result = buildNewsContext(retrievedNews);

    // console.log("Built context length:", result.context.length);
    // console.log("Selected sources count:", result.selectedSources.length);
    // console.log("Context preview:", result.context.substring(0, 1000));

    newsContext = result.context;
    finalSources = result.selectedSources.map((source) => ({
      citationId: source.citationId,
      articleId: source.articleId,
      title: source.title,
      source: source.source,
      publishedAt: source.publishedAt,
      url: source.url,
    }));
  }

  const limitedContext = newsContext.slice(0, MAX_CONTEXT_CHARS);
  const limitedHistory = history.slice(-MAX_HISTORY_CHARS);

  const systemPrompt = `
You are a conversational news research copilot.

Answer the user's latest question using the supplied news
context and conversation history.

NEWS CONTEXT:
${limitedContext || "No new article context was supplied."}

CONVERSATION HISTORY:
${limitedHistory || "No previous conversation available."}

RULES:

1. Use supplied NEWS CONTEXT as the primary source for
   factual news information.
2. Use conversation history to understand follow-up references.
3. Never invent facts, dates, statistics, events or URLs.
4. If context does not contain enough information, say so.
5. Explain information in simple, clear language.
6. Cite sources using their supplied source numbers.
7. Never create fake citations or URLs.
8. If sources disagree, explain the difference.
9. Do not treat previous assistant responses as verified facts.
10. If no article context is supplied, be transparent about it.
`;

  const response = await llm.invoke([
    ["system", systemPrompt],
    ["human", query],
  ]);

  //   console.log("CURRENT USER QUERY:", query);
  // console.log("HISTORY:", limitedHistory);
  // console.log("SYSTEM PROMPT:", systemPrompt);
  //   console.log("-----------------FINAL CONTEXT LENGTH:", limitedContext.length);
  // console.log("FINAL SOURCES COUNT:", finalSources.length);

  // console.log("FINAL PROMPT CONTEXT:");
  // console.log(limitedContext);

  const answer =
    typeof response.content === "string"
      ? response.content
      : JSON.stringify(response.content);

  return {
    answer,
    sources: finalSources,
  };
}
