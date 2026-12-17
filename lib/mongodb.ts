import { MongoClient } from "mongodb";
import "dotenv/config";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const globalForMongo = globalThis as typeof globalThis & {
  mongoClientPromise?: Promise<MongoClient>;
};

export async function getMongoDb() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not configured");
  }

  const clientPromise =
    globalForMongo.mongoClientPromise ??
    (globalForMongo.mongoClientPromise = new MongoClient(uri).connect());

  try {
    const client = await clientPromise;
    await client.connect();
    return client.db();
  } catch (error) {
    if (globalForMongo.mongoClientPromise === clientPromise) {
      delete globalForMongo.mongoClientPromise;
    }
    throw error;
  }
}
