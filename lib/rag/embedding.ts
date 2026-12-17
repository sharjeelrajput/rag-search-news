
import { OllamaEmbeddings } from "@langchain/ollama";

const embeddings = new OllamaEmbeddings({
  model: process.env.OLLAMA_EMBEDDING_MODEL || "nomic-embed-text",
  baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
});

type ChunkText =
  | string
  | {
      section?: string | null;
      text: string;
    };

type Chunk = {
  id: string;
  text: ChunkText;
  metadata: {
    articleId: string;
    title: string;
    source: string;
    category: string[];
    publishedAt?: Date;
    url: string;
    chunkIndex: number;
    totalChunks: number;
  };
};

function getEmbeddingText(chunk: Chunk): string {
  if (typeof chunk.text === "string") {
    return chunk.text;
  }

  return chunk.text.section
    ? `Section: ${chunk.text.section}\n\n${chunk.text.text}`
    : chunk.text.text;
}

export async function generateChunkEmbeddings(chunks: Chunk[]) {
  if (!chunks.length) return [];

  const texts = chunks.map(getEmbeddingText);

  const vectors = await embeddings.embedDocuments(texts);

  return chunks.map((chunk, index) => ({
    ...chunk,
    embedding: vectors[index],
  }));
}


// Generate embedding for a user's search query.
export async function generateQueryEmbedding(
  query: string
): Promise<number[]> {
  if (!query.trim()) {
    throw new Error("Search query cannot be empty.");
  }

  return embeddings.embedQuery(query);
}
