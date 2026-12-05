import pLimit from "p-limit";
import type { Document } from "mongodb";
import { getMongoDb } from "@/lib/mongodb";
import { ALL_CATEGORIES, Category, FeedItem, fetchCategoryFeed } from "./googleNews";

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

/** All categories for one day, de-duplicated; an article keeps every category it appeared under. */
export async function fetchDay(date: string, cats: Category[] = ALL_CATEGORIES, perCategory = 100) {
  const results = await Promise.allSettled(cats.map((c) => fetchCategoryFeed(c, date)));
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

/** Upsert feed items, then (optionally) resolve URL + scrape full text for pending ones. */
export async function storeAndEnrich(
  items: FeedItem[],
  opts: { date: string; full?: boolean; concurrency?: number },
  report?: (event: any) => void
): Promise<NewsArticle[]> {
  if (!items.length) return [];
  const { date, full = true, concurrency = 5 } = opts;
  const collection = (await getMongoDb()).collection<NewsArticle>("news_articles");
  const ids = items.map((i) => i.id);

  await collection.bulkWrite(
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
              date,
              description: item.description,
              isTechnology: item.categories.includes("technology"),
              status: "pending",
              embedded: false,
              fetchedAt: new Date(),
            },
            $addToSet: { categories: { $each: item.categories } },
          },
          upsert: true,
        },
      }))
  );

  if (full) {
    const pending = await collection.find({ _id: { $in: ids }, status: "pending" }).toArray();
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
            // report?.({
            //   title: `Failed to scrape ${doc.title}`,
            //   step: "fetching",
            //   type: "error",
            //   message: "Failed to fetch article content",
            // });
            await collection.updateOne(
              { _id: doc._id },
              {
                $set: {
                  status: "failed",
                  error: error instanceof Error ? error.message : String(error),
                },
              }
            );

          }
        })
      )
    );
  }

  const docs = await collection.find({ _id: { $in: ids } }).toArray();
  const byId = new Map(docs.map((doc) => [doc._id, doc]));
  return ids.map((id) => byId.get(id)).filter((doc): doc is NewsArticle => !!doc);
}