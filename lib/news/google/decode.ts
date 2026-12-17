import { UA } from "./googleNews";

export async function decodeGoogleNewsUrl(
  link: string
): Promise<string | null> {
  try {
    const u = new URL(link);

    if (u.hostname !== "news.google.com") {
      return link;
    }

    const parts = u.pathname.split("/");
    const id = parts[parts.length - 1];

    if (!id) {
      return null;
    }

    const articleUrl = `https://news.google.com/rss/articles/${id}`;

    const page = await fetch(articleUrl, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(30000),
    });

    const html = await page.text();

    const sig = html.match(/data-n-a-sg="([^"]+)"/)?.[1];
    const ts = html.match(/data-n-a-ts="([^"]+)"/)?.[1];

    if (!sig || !ts) {
      console.warn("Google decode signature missing", {
        id,
        htmlLength: html.length,
      });

      return null;
    }

    const inner =
      `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sig}"]`;

    const body =
      "f.req=" +
      encodeURIComponent(
        JSON.stringify([
          [
            [
              "Fbv4je",
              inner
            ]
          ]
        ])
      );

    const res = await fetch(
      "https://news.google.com/_/DotsSplashUi/data/batchexecute",
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": UA,
        },
        body,
        signal: AbortSignal.timeout(30000),
      }
    );

    const text = await res.text();

    const line = text
      .split("\n")
      .find((l) => l.startsWith('[["wrb.fr"'));

    if (!line) {
      console.warn("Google decode response missing");
      return null;
    }

    const outer = JSON.parse(line);

    const data = JSON.parse(outer[0][2]);

    const decoded =
      typeof data?.[1] === "string"
        ? data[1]
        : null;

    console.log({
      google: link,
      decoded,
    });

    return decoded;
  } catch (error) {
    console.error("decodeGoogleNewsUrl failed", error);
    return null;
  }
}