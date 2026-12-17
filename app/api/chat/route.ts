import { NextRequest, NextResponse } from "next/server";
import { generateNewsAnswer } from "@/lib/rag/rag-chain";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const query = body.query;

    if (typeof query !== "string" || !query.trim()) {
      return NextResponse.json(
        { error: "Please enter a question." },
        { status: 400 }
      );
    }

    const result = await generateNewsAnswer(query.trim());

    return NextResponse.json({
      success: true,
      ...result,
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