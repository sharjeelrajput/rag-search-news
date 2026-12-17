
import { QdrantClient } from "@qdrant/js-client-rest";
import { generateQueryEmbedding } from "@/lib/rag/embedding";

const qdrant = new QdrantClient({
  url: process.env.QDRANT_URL || "http://localhost:6335",
});

const COLLECTION_NAME =
  process.env.QDRANT_COLLECTION || "google_news_feed";

const DENSE_VECTOR_NAME = "dense";
const TEXT_INDEX_NAME = "text";

const TOP_K = Number(process.env.RAG_TOP_K || 5);
const CANDIDATE_LIMIT = 20;

export type RetrievedNews = {
  articleId: string;
  title: string;
  source: string;
  publishedAt?: string;
  url: string;
  text: string;
  section?: string;
  chunkIndex: number;
  score: number;
};

export async function retrieveNews(
  query: string
): Promise<RetrievedNews[]> {
  if (!query.trim()) {
    throw new Error("Search query cannot be empty.");
  }

  // 1. Generate query embedding.
  const queryVector = await generateQueryEmbedding(query);

  console.log(" --- Generate Query embedding ", queryVector);
  // 2. Run hybrid retrieval in Qdrant.
  const response = await qdrant.query(COLLECTION_NAME, {
    prefetch: [
      {
        query: queryVector,
        using: DENSE_VECTOR_NAME,
        limit: CANDIDATE_LIMIT,
      },
      {
        query: {
          text: query,
        },
        using: TEXT_INDEX_NAME,
        limit: CANDIDATE_LIMIT,
      },
    ],

    // 3. Combine dense and BM25 rankings.
    query: {
      fusion: "rrf",
    },

    limit: CANDIDATE_LIMIT,
    with_payload: true,
  });

  // 4. Convert Qdrant points into application objects.
  const candidates: RetrievedNews[] = response.points.map((point) => {
    const payload = (point.payload || {}) as Record<string, unknown>;

    return {
      articleId: String(payload.articleId || ""),
      title: String(payload.title || "Untitled article"),
      source: String(payload.source || "Unknown source"),
      publishedAt: payload.publishedAt
        ? String(payload.publishedAt)
        : undefined,
      url: String(payload.url || ""),
      text: String(payload.text || ""),
      section: payload.section
        ? String(payload.section)
        : undefined,
      chunkIndex: Number(payload.chunkIndex ?? 0),
      score: Number(point.score ?? 0),
    };
  });

  // 5. Remove invalid results.
  const validCandidates = candidates.filter(
    (item) => item.text.trim().length > 0
  );

  // 6. Deduplicate by article.
  // Since Qdrant results are already ranked by RRF,
  // the first chunk from each article is its best-ranked chunk.
  const uniqueArticles = new Map<string, RetrievedNews>();

  for (const item of validCandidates) {
    const key = item.articleId || item.url || item.title;

    if (!uniqueArticles.has(key)) {
      uniqueArticles.set(key, item);
    }
  }

  // 7. Return only the best articles.
  return Array.from(uniqueArticles.values()).slice(0, TOP_K);
}