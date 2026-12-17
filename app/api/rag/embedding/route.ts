import { embedNews } from "@/lib/news/embed-news";
import { NextResponse } from "next/server";


// export const runtime = "nodejs";
export const maxDuration = 300;



export async function GET() {
  try {
    console.info(" Post method Called .........")
    const result = await embedNews();

    return NextResponse.json({
      success: true,
      message: "News embedding completed.",
      data: result,
    });
  } catch (error) {
    console.error("News embedding failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "News embedding failed.",
      },
      { status: 500 }
    );
  }
}