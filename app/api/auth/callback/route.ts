import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const code = searchParams.get('code');
    const error = searchParams.get('error');

    if (error || !code) {
        return NextResponse.json({ error: 'Authorization failed or cancelled' }, { status: 400 });
    }

    const clientId = process.env.FACEBOOK_CLIENT_ID;
    const clientSecret = process.env.FACEBOOK_CLIENT_SECRET;
    const redirectUri = `${process.env.NEXT_PUBLIC_BASE_URL}/api/auth/callback`;

    try {

        const tokenResponse = await fetch(
            `https://graph.facebook.com/v20.0/oauth/access_token?client_id=${clientId}&redirect_uri=${redirectUri}&client_secret=${clientSecret}&code=${code}`
        );
        const tokenData = await tokenResponse.json();



        if (tokenData.error) {
            return NextResponse.json({ error: tokenData.error.message }, { status: 400 });
        }
        // After obtaining the accessToken
        const accessToken = tokenData.access_token;

        // CHECK PERMISSIONs
        // const debugResponse = await fetch(
        //     `https://graph.facebook.com/v20.0/me/permissions?access_token=${accessToken}`
        // );
        // const debugData = await debugResponse.json();
        // console.log("Actual permissions:", JSON.stringify(debugData, null, 2));

        // Call /me/posts to get posts
        // const postsResponse = await fetch(`https://graph.facebook.com/v20.0/me?fields=feed.limit(20){id,message,created_time,permalink_url}&access_token=${accessToken}`
        // 👇 Add the permission check here (before the feed call)

        // After obtaining the short-lived accessToken
const longLivedTokenResponse = await fetch(
  `https://graph.facebook.com/v20.0/oauth/access_token?` +
  `grant_type=fb_exchange_token&` +
  `client_id=${process.env.FACEBOOK_CLIENT_ID}&` +
  `client_secret=${process.env.FACEBOOK_CLIENT_SECRET}&` +
  `fb_exchange_token=${accessToken}`
);
const longLivedData = await longLivedTokenResponse.json();

// Store longLivedData.access_token in your database or environment variable
const longLivedToken = longLivedData.access_token;

console.log("Long-lived token:", longLivedToken);
        const permRes = await fetch(
            `https://graph.facebook.com/v20.0/me/permissions?access_token=${accessToken}`
        );
        const permData = await permRes.json();
        console.log("Token permissions:", JSON.stringify(permData, null, 2));


        const postsResponse = await fetch(`https://graph.facebook.com/v20.0/me?fields=feed.limit(20){id,message,caption,full_picture,name,updated_time,description}&limit=12&access_token=${accessToken}`

        );

        const postsData = await postsResponse.json();

        // Key: If there are no posts or an error occurs, print the data returned by Facebook for debugging
        if (postsData.error) {
            console.error("Facebook API Error:", postsData.error);
            return NextResponse.json({ success: false, error: postsData.error.message });
        }

        // Return the post data
        return NextResponse.json({
            success: true,
            posts: postsData.data || [] // If data is empty, return an empty array
        });
    } catch (err) {
        console.error("Internal Server Error:", err);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}