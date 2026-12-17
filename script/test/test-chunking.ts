
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

import { getMongoDb } from "@/lib/mongodb";
import { cleanText } from "@/lib/rag/text-cleaner";
import { NewsModel } from "@/lib/models/News";
import { splitContextualBlocks, splitIntoChunks } from "@/lib/rag/text-splitter";
import { addSectionContext, extractArticleStructure, formatArticleBlocks } from "@/lib/rag/article-structure";
import { generateChunkEmbeddings } from "@/lib/rag/embedding";


let db: Awaited<ReturnType<typeof getMongoDb>> | undefined;
async function main() {
    
    try {
          db = await getMongoDb();
        // Fetch first 10 eligible news documents
        const newsRecords = await NewsModel.findPending(10);
        const MIN_CHUNK_SIZE = process.env.MIN_CHUNK_SIZE ? Number.parseInt(process.env.MIN_CHUNK_SIZE) : 100;

        console.log(`Fetched ${newsRecords.length} news articles`);

        for (const [index, article] of newsRecords.entries()) {
            console.log("\n====================================");
            console.log(`ARTICLE ${index + 1}`);
            console.log("====================================");

            // Prepare title and content together
            // const rawContent = [
            //     article.title || "",
            //     content,
            // ]
            //     .filter(Boolean)
            //     .join("\n\n");

         const content =
  article.content ||
  article.excerpt ||
  article.description ||
  "";

const cleanedContent = cleanText(content);

// Step 1: Extract headings and paragraphs.
const blocks = extractArticleStructure(cleanedContent);

// Step 2: Keep formatted content available for inspection.
const structuredContent = formatArticleBlocks(blocks);

// Step 3: Attach section context.
const contextualBlocks = addSectionContext(blocks);

// Step 4: Generate section-aware chunks.
const contentChunks = splitContextualBlocks(contextualBlocks);



// Accepts ContextualBlock[]

            // Attach metadata to every chunk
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

            const chunksWithEmbeddings = await generateChunkEmbeddings(chunks);

            console.log("-------------", chunksWithEmbeddings);
        }
    } finally {
        if (db) {
            await db.client.close();
        }
    }
}

main().catch((error) => {
    console.error("Chunking test failed:", error);
    process.exitCode = 1;
});
