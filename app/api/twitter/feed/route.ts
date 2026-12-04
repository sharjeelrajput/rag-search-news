import { getValidClient } from '@/lib/xToken';
import { NextResponse } from 'next/server';


export async function GET() {
    try {
        const client = await getValidClient(); // refreshes automatically

        console.log("Client obtained:", client); // Log the client for debugging
        const timeline = await client.v2.homeTimeline({
            max_results: 20,
            'tweet.fields': ['created_at', 'public_metrics', 'author_id'],
            expansions: ['author_id'],
            'user.fields': ['username', 'name'],
        });
        return NextResponse.json({ posts: timeline.tweets, includes: timeline.includes });
    } catch (err) {
        console.error("Error fetching home timeline:", err); // Log the error for debugging
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}