import type { Db } from "mongodb";

export async function up(db: Db) {
  const collection = db.collection("news");

  const result = await collection.updateMany(
    { author: { $exists: false } },
    { $set: { author: "" } }
  );

  console.log("Added author field:", result.modifiedCount);
}