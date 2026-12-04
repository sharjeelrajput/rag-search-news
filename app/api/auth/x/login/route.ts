import { NextResponse } from 'next/server';
import { xClient } from '@/lib/xToken';

export async function GET() {
    const { url, codeVerifier, state } = xClient().generateOAuth2AuthLink(
        process.env.X_CALLBACK_URL,
        { scope: ['tweet.read', 'users.read', 'offline.access'] }
    );

    const res = NextResponse.redirect(url);
    const opts = { httpOnly: true, maxAge: 600, path: '/' };
    res.cookies.set('x_verifier', codeVerifier, opts);
    res.cookies.set('x_state', state, opts);
    return res;
}