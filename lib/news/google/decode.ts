import { UA } from "./googleNews";

/**
 * Google News RSS links (news.google.com/rss/articles/CBMi...) are encoded.
 * Unofficial flow: read signature+timestamp from the article page, then ask batchexecute for the real URL.
 * This can break if Google changes it -> keep the failure handling in service.ts.
 */
export async function decodeGoogleNewsUrl(link: string): Promise<string | null> {
  const u = new URL(link);
  if (u.hostname !== "news.google.com") return link;
  const id = u.pathname.split("/").pop()!;

  const page = await fetch(`https://news.google.com/rss/articles/${id}`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(10_000),
  });
  const html = await page.text();
  const sig = html.match(/data-n-a-sg="([^"]+)"/)?.[1];
  const ts = html.match(/data-n-a-ts="([^"]+)"/)?.[1];
  if (!sig || !ts) return null;

  const inner =
    `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sig}"]`;
  const body = "f.req=" + encodeURIComponent(JSON.stringify([[["Fbv4je", inner]]]));

  const res = await fetch("https://news.google.com/_/DotsSplashUi/data/batchexecute", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      "User-Agent": UA,
    },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  const text = await res.text();

  const line = text.split("\n").find((l) => l.startsWith('[["wrb.fr"'));
  if (!line) return null;
  const outer = JSON.parse(line);
  const data = JSON.parse(outer[0][2]);
  return typeof data?.[1] === "string" ? data[1] : null;
}