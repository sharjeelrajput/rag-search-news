import { NextResponse } from 'next/server';
import { xClient, saveTokens } from '@/lib/xToken';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const state = searchParams.get('state');

    const verifier = request.cookies.get('x_verifier')?.value;
    const savedState = request.cookies.get('x_state')?.value;

    if (!code || !verifier || state !== savedState) {
        return NextResponse.json({ error: 'Invalid login attempt' }, { status: 400 });
    }

    try {
        const { accessToken, refreshToken, expiresIn } = await xClient().loginWithOAuth2({
            code,
            codeVerifier: verifier,
            redirectUri: process.env.X_CALLBACK_URL,
        });
        await saveTokens({ accessToken, refreshToken, expiresIn });
        return NextResponse.json({ connected: true });
    } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 400 });
    }
}