import { XMLParser } from "fast-xml-parser";
import crypto from "crypto";

export const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// category -> search query used against Google News
export const CATEGORIES = {
  technology: "technology",
  business: "business",
  science: "science",
  health: "health",
  sports: "sports",
  entertainment: "entertainment",
  world: "world",
  politics: "politics",
} as const;
export type Category = keyof typeof CATEGORIES;
export const ALL_CATEGORIES = Object.keys(CATEGORIES) as Category[];
export const isCategory = (c: string): c is Category => c in CATEGORIES;

export interface FeedItem {
  id: string; // sha1 of Google's guid -> Mongo _id
  guid: string;
  title: string;
  googleLink: string;
  source: string;
  sourceUrl?: string;
  publishedAt: Date;
  description: string;
  categories: Category[];
  rss: Record<string, unknown>;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  isArray: (name) => name === "item",
});

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysAgo = (n: number) => addDays(new Date().toISOString().slice(0, 10), -n);

async function fetchWithRetry(url: string, tries = 3): Promise<Response> {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store" });
    if (res.ok || i >= tries - 1 || ![429, 503].includes(res.status)) return res;
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
}

/** One category within a date window. Max ~100 items per call (Google limit). */
export async function fetchCategoryFeed(category: Category, date: string, datefeed: string): Promise<FeedItem[]> {
  const q = encodeURIComponent(`${CATEGORIES[category]} after:${date} before:${datefeed}`);
  const url = `https://news.google.com/rss/search?q=${q}&hl=en-US&gl=US&ceid=US:en`;
console.log(`fetchCategoryFeed: ${category} ${date} -> ${url}`);
  const res = await fetchWithRetry(url);
  if (!res.ok) throw new Error(`RSS ${category} ${date}: ${res.status}`);

  const parsed = parser.parse(await res.text());
  const items: any[] = parsed?.rss?.channel?.item ?? [];

  return items
    .filter((it) => it.title && it.link)
    .map((it) => {
      const guid = typeof it.guid === "object" ? it.guid["#text"] : String(it.guid ?? it.link);
      const src = it.source;
      const source = typeof src === "object" ? src["#text"] : src || "Unknown";
      let title = String(it.title);
      const cut = title.lastIndexOf(" - "); // Google appends " - Source"
      if (cut > 0) title = title.slice(0, cut);

      return {
        id: crypto.createHash("sha1").update(guid).digest("hex"),
        guid,
        title,
        googleLink: String(it.link),
        source,
        sourceUrl: typeof src === "object" ? src["@_url"] : undefined,
        publishedAt: new Date(it.pubDate),
        description: String(it.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
        categories: [category],
        rss: it,
      };
    });
}