import { JSDOM, VirtualConsole } from 'jsdom';

import { Readability } from "@mozilla/readability";
import { UA } from "./googleNews";

export interface Extracted {
  content: string;
  excerpt?: string;
  author?: string;
  image?: string;
  wordCount: number;
}

export async function extractArticle(url: string): Promise<Extracted> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
    redirect: "follow",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`article_fetch_${res.status}`);
  if (!(res.headers.get("content-type") || "").includes("html")) throw new Error("not_html");

  const html = await res.text();
  const dom = new JSDOM(html, { url, virtualConsole: new VirtualConsole() }); // silence CSS noise
  const doc = dom.window.document;

  const image =
    doc.querySelector('meta[property="og:image"]')?.getAttribute("content") || undefined;

  const parsed = new Readability(doc).parse();
  if (!parsed?.textContent) throw new Error("no_content");

  const content = parsed.textContent
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  dom.window.close();
  return {
    content,
    excerpt: parsed.excerpt || undefined,
    author: parsed.byline || undefined,
    image,
    wordCount: content.split(/\s+/).length,
  };
}