import { chromium } from "playwright";

export async function fetchWithPlaywright(
  url: string
): Promise<string> {

  const browser = await chromium.launch({
    headless: true,
  });

  try {

    const page = await browser.newPage({
      userAgent:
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