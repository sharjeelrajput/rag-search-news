import { TwitterApi } from 'twitter-api-v2';
import fs from 'fs/promises';

const FILE = '.x-tokens.json'; // add this to .gitignore

export const xClient = () =>
    new TwitterApi({
        clientId: process.env.X_CLIENT_ID,
        clientSecret: process.env.X_CLIENT_SECRET,
    });

export async function saveTokens({ accessToken, refreshToken, expiresIn }) {
    const data = {
        accessToken,
        refreshToken,
        expiresAt: Date.now() + (expiresIn - 60) * 1000, // refresh 1 minute early
    };
    await fs.writeFile(FILE, JSON.stringify(data), { mode: 0o600 });
}

export async function getValidClient() {
    let t;
    try {
        t = JSON.parse(await fs.readFile(FILE, 'utf8'));
    } catch {
        throw new Error('Not connected. Visit /api/x/login once.');
    }

    console.log('Token data:', t); // Log the token data for debugging
    if (Date.now() < t.expiresAt) {
        return new TwitterApi(t.accessToken);
    }

    // Expired: refresh and save the NEW refresh token
    const { client, accessToken, refreshToken, expiresIn } =
        await xClient().refreshOAuth2Token(t.refreshToken);
    await saveTokens({ accessToken, refreshToken, expiresIn });
    return client;
}