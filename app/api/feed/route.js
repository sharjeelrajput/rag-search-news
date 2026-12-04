import { NextResponse } from 'next/server';

const API = 'https://graph.facebook.com/v21.0'; // use a version your app supports

// Facebook's placeholder text for content the app is not allowed to read
const PLACEHOLDER = "When this happens, it's usually because the owner only shared it";

export async function GET() {
    const token = process.env.FACEBOOK_LONG_LIVED_TOKEN;
    if (!token) return NextResponse.json({ error: 'Token not configured' }, { status: 500 });

    const fields = [
        'id',
        'message',
        'story',
        'created_time',
        'permalink_url',
        'full_picture',
        'status_type',
        'attachments{media_type,url,title,description,media}',
    ].join(',');

    try {
        const res = await fetch(
            `${API}/me/feed?fields=${encodeURIComponent(fields)}&limit=5`,
            { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
        );
        const data = await res.json();

        if (data.error) {
            return NextResponse.json({ error: data.error }, { status: 400 });
        }

        const posts = (data.data || []).map((p) => {
            const att = p.attachments?.data?.[0];

            // Ignore the placeholder text so it is not shown as real content
            const attDesc =
                att?.description && !att.description.startsWith(PLACEHOLDER)
                    ? att.description
                    : null;

            return {
                id: p.id,
                text: p.message || p.story || attDesc || null,
                isUnavailableShare: !p.message && !p.story && !attDesc,
                created_time: p.created_time,
                permalink_url: p.permalink_url,
                image: p.full_picture || att?.media?.image?.src || null,
                type: p.status_type,
                attachment_type: att?.media_type || att?.type || null,
                attachment_url: att?.url || null,
            };
        });

        return NextResponse.json({ total: posts.length, posts, paging: data.paging });
    } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}