
import { createHash } from "crypto";
import { QdrantClient } from "@qdrant/js-client-rest";

const qdrant = new QdrantClient({
  url: process.env.QDRANT_URL || "http://localhost:6335",
});

const COLLECTION_NAME =
  process.env.QDRANT_COLLECTION || "google_news_feed";

const DENSE_VECTOR_NAME = "dense";
const TEXT_FIELD_NAME = "text";

const DENSE_SEARCH_LIMIT = 50;

type ChunkText =
  | string
  | {
      section?: string | null;
      text: string;
    };

type EmbeddedChunk = {
  id: string;
  text: ChunkText;
  metadata: {
    articleId: string;
    title: string;
    source: string;
    category: string[];
    publishedAt?: Date | string | null;
    url: string;
    chunkIndex: number;
    totalChunks: number;
  };
  embedding: number[];
};

// Convert the existing chunk ID into a deterministic UUID.
function createPointId(id: string): string {
  const hex = createHash("sha256")
    .update(id)
    .digest("hex")
    .slice(0, 32)
    .split("");

  hex[12] = "5";
  hex[16] = "a";

  const value = hex.join("");

  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20),
  ].join("-");
}

function getChunkContent(text: ChunkText): {
  content: string;
  section?: string;
} {
  if (typeof text === "string") {
    return { content: text };
  }

  return {
    content: text.text,
    ...(text.section ? { section: text.section } : {}),
  };
}

/**
 * Ensure the collection has:
 * 1. A named dense vector.
 * 2. A BM25-enabled text index on the text payload.
 */
async function ensureCollection(vectorSize: number) {
  const exists = await qdrant.collectionExists(COLLECTION_NAME);

  if (!exists.exists) {
    await qdrant.createCollection(COLLECTION_NAME, {
      vectors: {
        [DENSE_VECTOR_NAME]: {
          size: vectorSize,
          distance: "Cosine",
        },
      },
    });

    console.log(`Created Qdrant collection: ${COLLECTION_NAME}`);
  } else {
    const collection = await qdrant.getCollection(COLLECTION_NAME);

    const vectors = collection.config.params.vectors as Record<
      string,
      { size?: number }
    >;

    const denseConfig = vectors?.[DENSE_VECTOR_NAME];

    if (!denseConfig) {
      throw new Error(
        `Collection "${COLLECTION_NAME}" does not have a named "${DENSE_VECTOR_NAME}" vector. ` +
          `Your existing collection needs to be migrated or recreated with a named dense vector.`
      );
    }

    if (denseConfig.size !== vectorSize) {
      throw new Error(
        `Dense vector dimension mismatch. ` +
          `Collection: ${denseConfig.size}, embedding: ${vectorSize}.`
      );
    }
  }

  // Enable BM25 scoring on the text payload field.
  await qdrant.createPayloadIndex(COLLECTION_NAME, {
    field_name: TEXT_FIELD_NAME,
    field_schema: {
      type: "text",
      scoring: true,
    },
    wait: true,
  });
}

/**
 * Save chunks with their dense embeddings and text payload.
 *
 * BM25 uses the indexed text payload. No separate sparse
 * embedding generation is required.
 */
export async function saveChunksToQdrant(
  chunks: EmbeddedChunk[]
) {
  if (!chunks.length) {
    return {
      saved: 0,
      collection: COLLECTION_NAME,
    };
  }

  const vectorSize = chunks[0].embedding.length;

  if (!vectorSize) {
    throw new Error("Embedding vector is empty.");
  }

  for (const chunk of chunks) {
    if (
      chunk.embedding.length !== vectorSize ||
      !chunk.embedding.every(Number.isFinite)
    ) {
      throw new Error(`Invalid embedding for chunk: ${chunk.id}`);
    }

    const { content } = getChunkContent(chunk.text);

    if (!content.trim()) {
      throw new Error(`Empty text for chunk: ${chunk.id}`);
    }
  }

  await ensureCollection(vectorSize);

  const points = chunks.map((chunk) => {
    const { content, section } = getChunkContent(chunk.text);
    const metadata = chunk.metadata;

    const publishedAt = metadata.publishedAt
      ? new Date(metadata.publishedAt).toISOString()
      : undefined;

    return {
      id: createPointId(chunk.id),

      // Named dense vector.
      vector: {
        [DENSE_VECTOR_NAME]: chunk.embedding,
      },

      payload: {
        chunkId: chunk.id,
        articleId: metadata.articleId,
        title: metadata.title,
        source: metadata.source,
        category: metadata.category,
        ...(publishedAt ? { publishedAt } : {}),
        url: metadata.url,
        ...(section ? { section } : {}),
        text: content,
        chunkIndex: metadata.chunkIndex,
        totalChunks: metadata.totalChunks,
      },
    };
  });

  const batchSize = 100;

  for (let i = 0; i < points.length; i += batchSize) {
    const batch = points.slice(i, i + batchSize);

    await qdrant.upsert(COLLECTION_NAME, {
      wait: true,
      points: batch,
    });

    console.log(
      `Saved ${Math.min(i + batchSize, points.length)} / ${points.length}`
    );
  }

  return {
    saved: points.length,
    collection: COLLECTION_NAME,
    vectorSize,
  };
}

/**
 * Hybrid search:
 * - Dense search: semantic similarity.
 * - BM25 search: keyword relevance.
 * - RRF: combines both rankings.
 *
 * Pass the query embedding generated by your existing
 * Ollama embedding function.
 */
export async function hybridSearch(
  queryText: string,
  queryEmbedding: number[],
  limit = 10
) {
  if (!queryText.trim()) {
    throw new Error("Search query cannot be empty.");
  }

  if (!queryEmbedding.length) {
    throw new Error("Query embedding is empty.");
  }

  if (!queryEmbedding.every(Number.isFinite)) {
    throw new Error("Query embedding contains invalid values.");
  }

  const collection = await qdrant.getCollection(COLLECTION_NAME);

  const vectors = collection.config.params.vectors as Record<
    string,
    { size?: number }
  >;

  const denseConfig = vectors?.[DENSE_VECTOR_NAME];

  if (!denseConfig || denseConfig.size !== queryEmbedding.length) {
    throw new Error(
      `Query embedding dimension mismatch. ` +
        `Collection: ${denseConfig?.size ?? "missing"}, ` +
        `query: ${queryEmbedding.length}.`
    );
  }

  const result = await qdrant.query(COLLECTION_NAME, {
    prefetch: [
      {
        // Semantic search using Ollama embedding.
        query: queryEmbedding,
        using: DENSE_VECTOR_NAME,
        limit: DENSE_SEARCH_LIMIT,
      },
      {
        // Lexical search using Qdrant BM25 text index.
        query: {
          text: queryText,
        },
        using: TEXT_FIELD_NAME,
        limit: DENSE_SEARCH_LIMIT,
      },
    ],

    // Combine both result rankings.
    query: {
      fusion: "rrf",
    },

    limit,
    with_payload: true,
  });

  return result.points;
}

/**
 * Check whether an article has at least one stored chunk.
 */
export async function articleExistsInQdrant(
  articleId: string
) {
  const result = await qdrant.scroll(COLLECTION_NAME, {
    filter: {
      must: [
        {
          key: "articleId",
          match: {
            value: articleId,
          },
        },
      ],
    },
    limit: 1,
    with_payload: false,
    with_vector: false,
  });

  return result.points.length > 0;
}
