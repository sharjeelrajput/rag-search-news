
import { Collection, Db } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";

export type EmbeddingStatus =
  | "pending"
  | "processing"
  | "done"
  | "failed";

export interface News {
  _id: string;

  categories: string[];
  date: string;
  description: string;

  // Existing field - preserve crawler logic
  embedded: boolean;

  // New RAG processing field
  embedding: EmbeddingStatus;

  fetchedAt: Date;
  googleLink: string;
  guid: string;

  isTechnology: boolean;
  publishedAt: Date;

  source: string;
  sourceUrl: string;

  status: string;

  title: string;
  author: string;
  content: string;
  excerpt: string;

  image: string;
  url: string;

  wordCount: number;

  // RAG processing information
  embeddingProcessedAt?: Date;
  embeddingModel?: string;
  chunkCount?: number;
  embeddingError?: string;
}

async function getCollection(): Promise<Collection<News>> {
  const db: Db = await getMongoDb();
  console.log("DB conenction here .....................");
  return db.collection<News>("new_articles_data");
}

export const NewsModel = {

  // Fetch articles that need embedding
  async findPending(limit = 20): Promise<News[]> {
    console.log("GETTING DATA .........")
    const collection = await getCollection();

    return collection
      .find({
        status: { $ne: "failed" },
        embedding: { $nin: ["done", "failed"] }
      })
      .sort({ _id: 1 })
      .limit(limit)
      .toArray();
  },

  // Update article processing status
  async markProcessing(id: string) {
    const collection = await getCollection();

    return collection.updateOne(
      {
        _id: id,
        status: { $ne: "failed" },
        embedding: { $ne: "done" }
      },
      {
        $set: {
          embedding: "processing"
        }
      }
    );
  },

  // Mark article as successfully embedded
  async markDone(id: string, chunkCount: number) {
    const collection = await getCollection();

    return collection.updateOne(
      { _id: id },
      {
        $set: {
          embedding: "done",
          embeddingProcessedAt: new Date(),
          embeddingModel:
            process.env.OLLAMA_EMBEDDING_MODEL,
          chunkCount
        },
        $unset: {
          embeddingError: ""
        }
      }
    );
  },

  // Mark article as failed
  async markFailed(id: string, error: string) {
    const collection = await getCollection();

    return collection.updateOne(
      { _id: id },
      {
        $set: {
          embedding: "failed",
          embeddingError: error
        }
      }
    );
  }
};
