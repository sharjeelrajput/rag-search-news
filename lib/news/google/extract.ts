import { Readability } from "@mozilla/readability";
import { JSDOM, VirtualConsole } from "jsdom";
import { chromium } from "playwright";
import { UA } from "./googleNews";

export interface Extracted {
  content: string;
  excerpt?: string;
  author?: string;
  image?: string;
  wordCount: number;
}

/**
 * Domains that frequently block
 * node-fetch/server requests.
 *
 * Use Playwright immediately.
 */
const PLAYWRIGHT_DOMAINS = new Set([
  "techxplore.com",
  "www.techxplore.com",

  "phys.org",
  "www.phys.org",

  "medicalxpress.com",
  "www.medicalxpress.com",

  "finance.yahoo.com",

  "bloomberg.com",
  "www.bloomberg.com",

  "fortune.com",
  "www.fortune.com",

  "marketwatch.com",
  "www.marketwatch.com",
  "www.science.org",
  "seekingalpha.com",
  "www.seekingalpha.com",
]);

async function fetchWithPlaywright(url: string): Promise<string> {
  const browser = await chromium.launch({
    headless: true,
  });

  try {
    const page = await browser.newPage({
      userAgent:
        UA ||
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });

    await page.goto(url, {
      waitUntil: "networkidle",
      timeout: 30000,
    });

    return await page.content();
  } finally {
    await browser.close();
  }
}

export async function extractArticle(url: string): Promise<Extracted> {
  let dom: JSDOM | null = null;

  try {
    let html = "";

    const hostname = new URL(url).hostname;

    const forcePlaywright = PLAYWRIGHT_DOMAINS.has(hostname);

    /*
     * KNOWN BLOCKED DOMAINS
     */

    if (forcePlaywright) {
      console.log(`[Playwright Domain] ${hostname}`);

      html = await fetchWithPlaywright(url);
    } else {
      /*
       * Regular fetch first
       */

      const res = await fetch(url, {
        headers: {
          "User-Agent":
            UA ||
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",

          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",

          "Accept-Language": "en-US,en;q=0.9",

          Referer: "https://news.google.com/",

          "Cache-Control": "no-cache",

          Pragma: "no-cache",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(30000),
      });

      /*
       * 403 → Playwright fallback
       */

      if (res.status === 403) {
        console.log(`[403 Fallback] ${hostname}`);

        html = await fetchWithPlaywright(url);
      } else {
        if (!res.ok) {
          console.error({
            url,
            status: res.status,
            statusText: res.statusText,
          });

          throw new Error(`article_fetch_${res.status}`);
        }

        const contentType = res.headers.get("content-type") || "";

        if (!contentType.includes("html")) {
          throw new Error("not_html");
        }

        html = await res.text();
      }
    }

    console.log({
      url,
      hostname,
      htmlLength: html.length,
    });

    /*
     * Bot protection detection
     */

    const blockedPatterns = [
      "enable javascript",
      "access denied",
      "captcha",
      "cloudflare",
      "security check",
      "verify you are human",
      "robot or human",
      "checking your browser",
      "please wait while we verify",
    ];

    const htmlLower = html.toLowerCase();

    const blockedPage = blockedPatterns.some((p) => htmlLower.includes(p));

    /*
     * fetch() succeeded but returned
     * Cloudflare page
     */

    if (blockedPage && !forcePlaywright) {
      console.log(`[Bot Protection] Retrying via Playwright: ${hostname}`);

      html = await fetchWithPlaywright(url);
    }

    dom = new JSDOM(html, {
      url,
      virtualConsole: new VirtualConsole(),
    });

    const doc = dom.window.document;

    const image =
      doc.querySelector('meta[property="og:image"]')?.getAttribute("content") ||
      doc
        .querySelector('meta[name="twitter:image"]')
        ?.getAttribute("content") ||
      undefined;

    const parsed = new Readability(doc).parse();

    let content = parsed?.textContent?.trim() || "";

    /*
     * Fallback #1
     * article tag
     */

    if (content.length < 500) {
      const articleNode = doc.querySelector("article");

      if (articleNode?.textContent) {
        content = articleNode.textContent;
      }
    }

    /*
     * Fallback #2
     * all paragraphs
     */

    if (content.length < 500) {
      const paragraphs = Array.from(doc.querySelectorAll("p"))
        .map((p) => p.textContent?.trim() || "")
        .filter((p) => p.length > 20);

      content = paragraphs.join("\n\n");
    }

    /*
     * Cleanup
     */

    content = content
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/\s+/g, " ")
      .trim();

    const wordCount = content.split(/\s+/).filter(Boolean).length;

    console.log({
      hostname,
      url,
      wordCount,
      contentLength: content.length,
      readabilityLength: parsed?.textContent?.length || 0,
    });

    if (wordCount < 20) {
      throw new Error("too_short_or_paywalled");
    }

    return {
      content,
      excerpt: parsed?.excerpt || undefined,
      author: parsed?.byline || undefined,
      image,
      wordCount,
    };
  } finally {
    if (dom) {
      dom.window.close();
    }
  }
}
