import pLimit from "p-limit";
import type { Document } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { addDays, ALL_CATEGORIES, Category, FeedItem, fetchCategoryFeed } from "./googleNews";

import { extractArticle } from "./extract";

import { decodeGoogleNewsUrl } from "./decode";
import { techScore } from "./classify";

export interface NewsArticle extends Document {
  _id: string;
  guid: string;
  title: string;
  googleLink: string;
  url?: string; // real publisher URL
  source: string;
  sourceUrl?: string;
  publishedAt: Date;
  date: string; // YYYY-MM-DD bucket
  categories: Category[];
  isTechnology: boolean;
  description?: string;
  rss?: Record<string, unknown>;
  content?: string; // full article text
  excerpt?: string;
  author?: string;
  image?: string;
  wordCount?: number;
  status: "pending" | "done" | "failed";
  error?: string;
  embedded: boolean; // flip to true after chunks are upserted to Qdrant
  fetchedAt: Date;
}

/** All categories within a date window, de-duplicated; articles keep every matching category. */
export async function fetchDay(
  date: string,
  cats: Category[] = ALL_CATEGORIES,
  perCategory = 100,
  datefeed = addDays(date, 1)
) {
  const results = await Promise.allSettled(cats.map((c) => fetchCategoryFeed(c, date, datefeed)));
  const map = new Map<string, FeedItem>();

  results.forEach((r, i) => {
    if (r.status === "rejected") return console.error(cats[i], r.reason?.message);
    for (const item of r.value.slice(0, perCategory)) {
      const existing = map.get(item.id);
      if (existing) existing.categories.push(cats[i]);
      else map.set(item.id, item);
    }
  });
  return [...map.values()].sort((a, b) => +b.publishedAt - +a.publishedAt);
}

/** Insert new feed items, then (optionally) resolve URL + scrape full text. */
export async function storeAndEnrich(
  items: FeedItem[],
  opts: { date: string; full?: boolean; concurrency?: number },
  report?: (event: any) => void
): Promise<NewsArticle[]> {
  if (!items.length) return [];
  const { date, full = true, concurrency = 5 } = opts;
  const collection = (await getMongoDb()).collection<NewsArticle>("new_articles_data");

  const result = await collection.bulkWrite(
    items.map((item) => (
      {
        updateOne: {
          filter: { _id: item.id },
          update: {
            $setOnInsert: {
              guid: item.guid,
              title: item.title,
              googleLink: item.googleLink,
              source: item.source,
              sourceUrl: item.sourceUrl,
              publishedAt: item.publishedAt,
              date: Number.isNaN(item.publishedAt.getTime())
                ? date
                : item.publishedAt.toISOString().slice(0, 10),
              categories: item.categories,
              description: item.description,
              isTechnology: item.categories.includes("technology"),
              status: "pending",
              embedded: false,
              fetchedAt: new Date(),
            },
          },
          upsert: true,
        },
      }))
  );
  const insertedItems = items.filter(
    (_, index) => result.upsertedIds[index] !== undefined
  );
  const insertedIds = insertedItems.map((item) => item.id);
  const insertedItemsById = new Map(insertedItems.map((item) => [item.id, item]));

  for (const item of insertedItems) {
    console.info(`Saved news record to MongoDB: ${item.title} (${item.id})`);
  }

  if (!insertedIds.length) return [];

  if (full) {
    const pending = await collection.find({ _id: { $in: insertedIds }, status: "pending" }).toArray();
    const limit = pLimit(concurrency);

    await Promise.all(
      pending.map((doc) =>
        limit(async () => {
          try {
            report?.({
              title: `Scraping ${doc.title}`,
              step: "fetching",
              type: "info",
              message: "Fetching article content",
            });

            const url = await decodeGoogleNewsUrl(doc.googleLink);

            if (!url) throw new Error("decode_failed");
            const article = await extractArticle(url);
            if (article.wordCount < 80) throw new Error("too_short_or_paywalled");

            const isTechnology =
              doc.categories.includes("technology") ||
              techScore(`${doc.title} ${article.content}`) >= 3;

            await collection.updateOne(
              { _id: doc._id },
              { $set: { url, ...article, isTechnology, status: "done" } }
            );
          } catch (error) {
            const errorMessage =
              error instanceof Error ? error.message : String(error);
            console.log(
              "Failed to scrape article:",
              doc.googleLink,
              errorMessage
            );
            // report?.({
            //   title: `Failed to scrape ${doc.title}`,
            //   step: "fetching",
            //   type: "error",
            //   message: "Failed to fetch article content",
            // });
            const failureResult = await collection.updateOne(
              { _id: doc._id },
              {
                $setOnInsert: {
                  guid: doc.guid,
                  title: doc.title,
                  googleLink: doc.googleLink,
                  source: doc.source,
                  sourceUrl: doc.sourceUrl,
                  publishedAt: doc.publishedAt,
                  date: doc.date,
                  categories: doc.categories ?? [],
                  description: doc.description,
                  isTechnology: doc.isTechnology,
                  embedded: false,
                  fetchedAt: doc.fetchedAt ?? new Date(),
                },
                $set: {
                  status: "failed",
                  error: errorMessage,
                  rss: insertedItemsById.get(doc._id)?.rss,
                },
              },
              { upsert: true }
            );
            if (failureResult.modifiedCount > 0 || failureResult.upsertedCount > 0) {
              console.info(
                `Saved Google RSS fallback after scrape failure: ${doc.title} (${doc._id})`
              );
            }
          }
        })
      )
    );
  }

  const docs = await collection.find({ _id: { $in: insertedIds } }).toArray();
  const byId = new Map(docs.map((doc) => [doc._id, doc]));
  return insertedIds.map((id) => byId.get(id)).filter((doc): doc is NewsArticle => !!doc);
}