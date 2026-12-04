// app/api/news/route.ts
// GET /api/news?date=2026-12-03&category=all|technology,business&page=1&limit=10&full=true
import { NextResponse } from "next/server";
import { ALL_CATEGORIES, Category, daysAgo, isCategory } from "@/lib/news/google/googleNews";
import { fetchDay, storeAndEnrich } from "@/lib/news/google/service";

export const maxDuration = 60;

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;

  const date = sp.get("date") ?? daysAgo(0);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ success: false, error: "date must be YYYY-MM-DD" }, { status: 400 });
  }

  const catParam = sp.get("category") ?? "all";
  const cats: Category[] =
    catParam === "all" ? ALL_CATEGORIES : (catParam.split(",").filter(isCategory) as Category[]);
  if (!cats.length) {
    return NextResponse.json({ success: false, error: "invalid category" }, { status: 400 });
  }

  const page = Math.max(1, Number(sp.get("page")) || 1);
  const limit = Math.min(25, Math.max(1, Number(sp.get("limit")) || 3));
  const full = sp.get("full") !== "false";

  try {
    const all = await fetchDay(date, cats); // feed list for the day (cheap)
    const slice = all.slice((page - 1) * limit, page * limit);
    const articles = await storeAndEnrich(slice, { date, full }); // scrape only this page

    return NextResponse.json({
      success: true,
      date,
      categories: cats,
      page,
      limit,
      total: all.length,
      totalPages: Math.ceil(all.length / limit),
      hasMore: page * limit < all.length,
      articles,
    });
  } catch (e) {
    console.error("News error:", e);
    return NextResponse.json({ success: false, error: "Failed to fetch news" }, { status: 500 });
  }
}