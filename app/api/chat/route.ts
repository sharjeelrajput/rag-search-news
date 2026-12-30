
import { NextRequest, NextResponse } from "next/server";

import { generateNewsAnswer } from "@/lib/rag/rag-chain";
import { routeUserQuery } from "@/lib/rag/query-router";

import {
  createConversation,
  getConversation,
  getConversationHistory,
  getConversationSources,
  saveMessage,
} from "@/lib/rag/conversation";

import { getMongoDb } from "@/lib/mongodb";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const message = body.query;

    // Keep these test values unchanged.
    const conversationIdDefault = "6762a1b9c84d3e5f7890abcd";
    const agentId = "4563452334234566465345634654365";
    const userId = "Sharjeel0303";

    if (typeof message !== "string" || !message.trim()) {
      return NextResponse.json(
        { error: "Please enter a question." },
        { status: 400 }
      );
    }

    const query = message.trim();
    const conversationId = conversationIdDefault;

    // 1. Get or create conversation.
    const conversation = await getConversation({
      conversationId,
    });

    if (!conversation) {
      await createConversation(
        userId,
        conversationId,
        agentId
      );
    }

    // 2. Load recent conversation history.
    const previousMessages = await getConversationHistory({
      conversationId,
      limit: 6,
    });

    const history = previousMessages
      .map((item: any) => `${item.role}: ${item.content}`)
      .join("\n");

    // 3. Load previously available source references.
    const availableSources = await getConversationSources(
      conversationId
    );

    // 4. Route the latest user query.
    const route = await routeUserQuery({
      message: query,
      history,
      availableSources,
    });

    // console.log("Query:", query);
    // console.log("Route action:", route.action);
    // console.log("Route details:", route);

    // Save current user message after routing.
    await saveMessage({
      conversationId,
      role: "user",
      content: query,
    });

    let context = "";
    let retrievedSources: any[] = [];
    let answer = "";

    // 5. Handle router decision.
    switch (route.action) {
      case "new_search": {
        // Qdrant retrieval happens inside rag-chain.ts.
        // No retrieval is performed directly in this route.
        break;
      }

      case "followup_source": {
        // Select sources identified by the router.
        const sourceNumbers = route.sourceNumbers ?? [];


        console.log("SOURCE NUMBERS:", sourceNumbers);

        console.log(
          "AVAILABLE SOURCE NUMBERS:",
          availableSources.map((source: any) => ({
            sourceNumber: source.sourceNumber,
            citationId: source.citationId,
            articleId: source.articleId,
            title: source.title,
          }))
        );

      const selectedSources = availableSources.filter(
  (source: any) =>
    sourceNumbers.includes(
      Number(source.sourceNumber ?? source.citationId)
    )
);
        if (!selectedSources.length) {
          answer =
            "I couldn't identify the article you're referring to. Could you specify which source you mean?";

          break;
        }

        // Fetch full articles from MongoDB.
        const db = await getMongoDb();
        const collection = db.collection("new_articles_data");

        const articleIds = selectedSources
          .map((source: any) => source.articleId)
          .filter(Boolean);

        const articles = await collection
          .find({
            _id: { $in: articleIds },
          })
          .toArray();

          console.log("ARTICLE ID IS HERE ...................", articleIds);

        if (!articles.length) {
          answer =
            "I found the source reference, but couldn't retrieve the full article from the database.";

          break;
        }

        // Build full article context.
        context = articles
          .map((article: any, index: number) => {
            const articleContent =
              article.content ||
              article.description ||
              article.text ||
              "";

            return `
[SOURCE ${index + 1}]
Title: ${article.title || "Unknown"}
Publisher: ${article.source || "Unknown"}
Published: ${article.publishedAt || "Unknown"}
URL: ${article.url || ""}

Full Article:
${articleContent}
`;
          })
          .join("\n");

        // Preserve source metadata.
        retrievedSources = articles.map(
          (article: any, index: number) => ({
            citationId: index + 1,
            articleId: String(article._id),
            title: article.title,
            source: article.source,
            publishedAt: article.publishedAt,
            url: article.url,
          })
        );

        break;
      }

      case "general_followup": {
        // Use conversation history.
        // No new Qdrant retrieval.
        break;
      }

      case "clarification": {
        answer =
          route.explanation ||
          "Could you clarify which article or topic you are referring to?";

        break;
      }

      default: {
        throw new Error(
          `Unsupported route action: ${route.action}`
        );
      }
    }

    // 6. Generate the answer only once.
    if (!answer) {
      const result = await generateNewsAnswer({
        query: route.searchQuery || query,
        context,
        history,
        sources: retrievedSources,
        search: route.action === "new_search",
      });

      answer = result.answer;
      retrievedSources = result.sources;
    }

    console.log("Generated answer:", answer);
    console.log("Final source count:", retrievedSources.length);

    // 7. Save assistant response and source references.
    await saveMessage({
      conversationId,
      role: "assistant",
      content: answer,
      retrievedSources,
    });

    // 8. Return response.
    return NextResponse.json({
      success: true,
      conversationId,
      agentId,
      route,
      answer,
      sources: retrievedSources,
    });

  } catch (error) {
    console.error("Copilot API error:", error);

    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to generate an answer.",
      },
      { status: 500 }
    );
  }
}