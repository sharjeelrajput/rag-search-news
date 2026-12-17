import {
  ALL_CATEGORIES,
  addDays,
  Category,
  daysAgo,
  isCategory,
} from "@/lib/news/google/googleNews";

import {
  fetchDay,
  NewsArticle,
  storeAndEnrich,
} from "@/lib/news/google/service";

export const maxDuration = 60;

type ProgressEvent = {
  type?: "info" | "success" | "error" | "completed";
  title?: string;
  step?: string;
  message?: string;
  data?: any;
};

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;

  const date = sp.get("after") ?? sp.get("date") ?? daysAgo(0);
  const datefeed = sp.get("before") ?? addDays(date, 1);

  const catParam = sp.get("category") ?? "all";

  const cats: Category[] =
    catParam === "all"
      ? ALL_CATEGORIES
      : (catParam
        .split(",")
        .filter(isCategory) as Category[]);

  const page = Math.max(
    1,
    Number(sp.get("page")) || 1
  );

  const limit = Math.min(
    25,
    Math.max(
      1,
      Number(sp.get("limit")) || 20
    )
  );

  const full = sp.get("full") !== "false";

  const concurrency = Math.max(
    1,
    Number(sp.get("concurrency")) || 2
  );

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;

      const closeStream = () => {
        if (closed) return;

        closed = true;

        try {
          controller.close();
        } catch {
          // ignore
        }
      };

      const report = (event: ProgressEvent) => {
        if (closed) return;

        try {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify(event)}\n\n`
            )
          );
        } catch (err) {
          console.error(
            "SSE enqueue failed:",
            err
          );

          closeStream();
        }
      };

      try {
        const isValidDate = (value: string) =>
          /^\d{4}-\d{2}-\d{2}$/.test(value) &&
          !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) &&
          new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;

        if (!isValidDate(date) || !isValidDate(datefeed) || datefeed <= date) {
          report({
            type: "error",
            message:
              "after and before must be valid YYYY-MM-DD dates, and before must be later than after",
          });

          closeStream();
          return;
        }

        if (!cats.length) {
          report({
            type: "error",
            message: "invalid category",
          });

          closeStream();
          return;
        }

        report({
          type: "info",
          step: "feed_fetch_start",
          message: "Loading feeds...",
        });

        const all = await fetchDay(date, cats, 100, datefeed);

        report({
          type: "success",
          step: "feed_fetch_complete",
          message: `Found ${all.length} articles`,
        });

        const batchSize = 20;

        const allArticles: NewsArticle[] = [];

        let successBatches = 0;
        let failedBatches = 0;

        const totalBatches = Math.ceil(
          all.length / batchSize
        );

        for (
          let i = 0;
          i < all.length;
          i += batchSize
        ) {
          if (closed) {
            break;
          }

          const batch = all.slice(
            i,
            i + batchSize
          );

          const batchNumber =
            Math.floor(i / batchSize) + 1;

          report({
            type: "info",
            step: "batch_start",
            message: `Processing batch ${batchNumber}/${totalBatches}`,
            data: {
              batchNumber,
              totalBatches,
              batchSize: batch.length,
              processed: i,
              total: all.length,
            },
          });

          try {
            const articles =
              await storeAndEnrich(
                batch,
                {
                  date,
                  full,
                  concurrency,
                },
                report
              );

            allArticles.push(...articles);

            successBatches++;

            report({
              type: "success",
              step: "batch_complete",
              message: `Completed batch ${batchNumber}/${totalBatches}`,
              data: {
                batchNumber,
                processed: Math.min(
                  i + batch.length,
                  all.length
                ),
                total: all.length,
                percent: Math.round(
                  (Math.min(
                    i + batch.length,
                    all.length
                  ) /
                    all.length) *
                  100
                ),
              },
            });
          } catch (error) {
            failedBatches++;

            console.error(
              `Batch ${batchNumber} failed`,
              error
            );

            report({
              type: "error",
              step: "batch_failed",
              message:
                error instanceof Error
                  ? error.message
                  : `Batch ${batchNumber} failed`,
              data: {
                batchNumber,
              },
            });

            // Continue next batch
          }
        }

        report({
          type: "completed",
          step: "finished",
          message:
            "All news processing completed",
          data: {
            success: true,
            date,
            after: date,
            before: datefeed,
            categories: cats,
            page,
            limit,
            totalArticlesFound: all.length,
            totalArticlesProcessed:
              allArticles.length,
            successBatches,
            failedBatches,
            articles: allArticles,
          },
        });

        closeStream();
      } catch (error) {
        console.error(
          "Fatal route error:",
          error
        );

        report({
          type: "error",
          step: "fatal_error",
          message:
            error instanceof Error
              ? error.message
              : "Unknown error",
        });

        closeStream();
      }
    },

    cancel() {
      console.log(
        "SSE client disconnected"
      );
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type":
        "text/event-stream",
      "Cache-Control":
        "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}