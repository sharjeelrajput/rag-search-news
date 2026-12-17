import { getMongoDb } from "@/lib/mongodb";

import { up as addEmbeddingField } from "./001-add-embedding-field";


const migrations = [
  {
    id: "001-add-embedding-field",
    up: addEmbeddingField,
  }
];

async function runMigrations() {
  const db = await getMongoDb();

  try {
    const history = db.collection("_migrations");

    for (const migration of migrations) {
      // Check whether migration already ran
      const alreadyExecuted = await history.findOne({
        _id: migration.id,
      });

      if (alreadyExecuted) {
        console.log(`Skipping: ${migration.id}`);
        continue;
      }

      console.log(`Running: ${migration.id}`);

      // Execute migration
      await migration.up(db);

      // Record successful execution
      await history.insertOne({
        _id: migration.id,
        appliedAt: new Date(),
      });

      console.log(`Completed: ${migration.id}`);
    }

    console.log("All migrations completed!");
  } finally {
    await db.client.close();
  }
}

runMigrations().catch((error) => {
  console.error("Migration failed:", error);
  process.exitCode = 1;
});