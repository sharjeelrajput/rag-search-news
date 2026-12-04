// app/api/news/route.ts
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const topic = searchParams.get("topic") || "technology";
  const days = searchParams.get("days") || "1"; // 1 = daily, 30 = last 30 days

  // Build Google News RSS URL, with time range using when: syntax
  const query = encodeURIComponent(`${topic} when:${days}d`);
  const rssUrl = `https://news.google.com/rss/search?q=${query}&hl=en-US&gl=US&ceid=US:en`;

  try {
    const res = await fetch(rssUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; NewsBot/1.0)",
      },
      // RSS content updates frequently; set 5-minute cache to avoid frequent requests
      next: { revalidate: 300 },
    });

    if (!res.ok) {
      throw new Error(`RSS fetch failed: ${res.status}`);
    }

    const xml = await res.text();
    const articles = parseRss(xml);

    return NextResponse.json({
      success: true,
      topic,
      days: Number(days),
      count: articles.length,
      articles,
    });
  } catch (error) {
    console.error("News fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch news" },
      { status: 500 }
    );
  }
}

// Simple RSS parsing (using regex instead of dependency to reduce dependencies)
function parseRss(xml: string) {
  const items: Array<{
    title: string;
    link: string;
    pubDate: string;
    source: string;
    description? : string;
  }> = [];

  // Extract all <item> blocks
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;

  while ((match = itemRegex.exec(xml)) !== null) {
    const content = match[1];
    // console.log(content); // Log the content of each <item> for debugging
    const title = extractTag(content, "title");
    const link = extractTag(content, "link");
    const pubDate = extractTag(content, "pubDate");
    const description = extractTag(content, "description");
    
    // source is usually in <source url="...">Source Name</source>
    const sourceMatch = content.match(/<source[^>]*>([^<]*)<\/source>/);
    const source = sourceMatch ? sourceMatch[1] : "Unknown";

    if (title && link) {
      items.push({ title, link, pubDate, source });
    }
  }

  return items;
}

function extractTag(content: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = content.match(regex);
  return match ? match[1].trim() : "";
}