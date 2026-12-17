
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

import { getMongoDb } from "@/lib/mongodb";
import { cleanText } from "@/lib/rag/text-cleaner";
import { NewsModel, type News } from "@/lib/models/News";
import {
    splitContextualBlocks,
    splitIntoChunks,
} from "@/lib/rag/text-splitter";
import {
    addSectionContext,
    extractArticleStructure,
} from "@/lib/rag/article-structure";
import { generateChunkEmbeddings } from "@/lib/rag/embedding";
import { saveChunksToQdrant, articleExistsInQdrant } from "../qdrant/qdrant";

const collectionName = "new_articles_data";

class UnembeddableArticleError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "UnembeddableArticleError";
    }
}

async function processArticle(
    article: News,
    db: Awaited<ReturnType<typeof getMongoDb>>
) {
    console.log("\n====================================");
    console.log(`PROCESSING ARTICLE: ${article._id}`);
    console.log("====================================");

    // Step 1: Get article content.
    const content =
        article.content ||
        article.excerpt ||
        article.description ||
        "";
    // Check whether article already exists in Qdrant.
    const alreadyExists = await articleExistsInQdrant(
        String(article._id)
    );


    if (alreadyExists) {
        await db.collection<News>(collectionName).updateOne(
            { _id: article._id },
            {
                $set: {
                    embedding: "done",
                    embeddedAt: new Date(),
                },
            }
        );

        console.log(`Already in Qdrant. MongoDB updated: ${article._id}`);

        return 0;
    }
    if (!content.trim()) {
        throw new UnembeddableArticleError("Article has no content.");
    }

    // Step 2: Clean content.
    const cleanedContent = cleanText(content);

    // Step 3: Extract headings and paragraphs.
    const blocks = extractArticleStructure(cleanedContent);

    // Step 4: Attach section context.
    const contextualBlocks = addSectionContext(blocks);

    // Step 5: Generate section-aware chunks.
    let contentChunks = splitContextualBlocks(contextualBlocks);

    if (!contentChunks.length) {
        contentChunks = splitIntoChunks(cleanedContent).map((text) => ({
            section: null,
            text,
        }));
    }

    if (!contentChunks.length) {
        throw new UnembeddableArticleError(
            "No chunks generated from article content."
        );
    }

    console.log(`Chunks generated: ${contentChunks.length}`);

    // Step 6: Attach metadata to every chunk.
    const chunks = contentChunks.map((chunk, index) => ({
        id: `${article._id}_${index}`,

        text: chunk,

        metadata: {
            articleId: article._id,
            title: article.title || "",
            source: article.source || "",
            category: article.categories || [],
            publishedAt: article.publishedAt,
            url: article.url || "",
            chunkIndex: index,
            totalChunks: contentChunks.length,
        },
    }));

    // Step 7: Generate embeddings.
    const chunksWithEmbeddings =
        await generateChunkEmbeddings(chunks);

    console.log(
        `Embeddings generated: ${chunksWithEmbeddings.length}`
    );

    // Step 8: Save vectors and payloads to Qdrant.
    const qdrantResult = await saveChunksToQdrant(
        chunksWithEmbeddings
    );

    console.log("Qdrant result:", qdrantResult);

    // Step 9: Update MongoDB only after Qdrant succeeds.
    const updateResult = await db.collection<News>(collectionName).updateOne(
        { _id: article._id },
        {
            $set: {
                embedding: "done",
                embeddedAt: new Date(),
                totalChunks: qdrantResult.saved,
            },
        }
    );

    if (updateResult.matchedCount !== 1) {
        throw new Error("MongoDB article status update failed.");
    }

    console.log(`Article completed: ${article._id}`);

    return qdrantResult.saved;
}



export async function embedNews() {
    const db = await getMongoDb();
    console.log("MongoDB connected successfully");
    let totalProcessed = 0;
    let totalChunksSaved = 0;
    let totalFailed = 0;

    console.log("Starting news ingestion...");

    while (true) {
        // Fetch ONE pending article from MongoDB.
        const newsRecords = await NewsModel.findPending(20);
        console.log(" ------------ newsRecords", newsRecords?.length);
        if (!newsRecords.length) {
            console.log("\nNo more pending articles.");
            break;
        }

        const article = newsRecords[0];

        console.log(article);

        try {
            const savedChunks = await processArticle(article, db);

            totalProcessed++;
            totalChunksSaved += savedChunks;
        } catch (error) {
            totalFailed++;

            console.error(
                `\nFailed article: ${article._id}`,
                error
            );

            if (error instanceof UnembeddableArticleError) {
                const updateResult = await NewsModel.markFailed(
                    article._id,
                    error.message
                );

                if (updateResult.matchedCount !== 1) {
                    throw new Error(
                        `Could not mark article ${article._id} as failed.`
                    );
                }

                continue;
            }

            // Stop here so the same failed article isn't fetched repeatedly.
            break;
        }
    }

    console.log("\n========== INGESTION SUMMARY ==========");
    console.log(`Articles processed: ${totalProcessed}`);
    console.log(`Chunks saved: ${totalChunksSaved}`);
    console.log(`Articles failed: ${totalFailed}`);
    console.log("=======================================");

    return { totalProcessed, totalChunksSaved, totalFailed };
}
