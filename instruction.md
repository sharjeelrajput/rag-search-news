# Project guide

## What this project does

This is a Next.js app with three main integrations:

1. **Google News**: fetches RSS articles, optionally resolves and scrapes each article, then stores it in MongoDB.
The home page is still the default Next.js starter page. Despite the repository name and some article fields, there is not currently an end-to-end RAG pipeline: no chunking, embedding generation, or vector database integration is implemented here. `embedded` is a stored status field for a future embedding step.

## Main request flows

### Google News ingestion and storage

`GET /api/news/google` is the main Google News flow:

1. `app/api/news/google/route.ts` reads `date`, `category`, `page`, `limit`, and `full` query parameters and validates the date/category.
2. `lib/news/google/googleNews.ts` requests a Google News RSS feed for each requested category and date. It parses the XML, normalizes feed items, and derives a stable SHA-1 ID from each item's Google GUID.
3. `fetchDay` in `lib/news/google/service.ts` fetches categories concurrently, merges duplicate stories, and retains all categories for each story.
4. `storeAndEnrich` writes the selected page to the `news_articles` MongoDB collection. Upserts avoid replacing already-enriched article data and add categories without duplicating them.
5. If `full=true` (the default), pending records are processed with a concurrency limit:
   - `decode.ts` resolves Google's redirect link to the publisher URL.
   - `extract.ts` fetches the publisher page and uses Readability to extract article text and metadata.
   - `classify.ts` scores whether the story appears technology-related.
   - `service.ts` saves the extracted fields and sets `status` to `done`, or records an error and sets it to `failed`.
6. The route returns the articles and pagination metadata as JSON.

The `full=false` option stores feed metadata without scraping the publisher page.

### Other endpoints

- `GET /api/feed/google?topic=technology&days=1` is a simpler RSS endpoint. It fetches and parses a feed but does not store records.
- `GET /api/auth/login` starts Facebook OAuth; `GET /api/auth/callback` exchanges the authorization code and requests feed data.
- `GET /api/feed` reads the Facebook feed using `FACEBOOK_LONG_LIVED_TOKEN`.
- `GET /api/auth/x/login` starts X OAuth; `GET /api/auth/x/callback` completes OAuth and saves tokens.
- `GET /api/twitter/feed` refreshes an expired X token if needed and reads the home timeline.

## File guide

### App and API

| File | Responsibility |
| --- | --- |
| `app/page.tsx` | Default Next.js starter home page; it is not yet a news or social-feed UI. |
| `app/layout.tsx` | Root HTML layout, Geist fonts, global CSS import, and default page metadata. |
| `app/globals.css` | Global styles and Tailwind CSS setup. |
| `app/api/news/google/route.ts` | Validates Google News query parameters, calls ingestion, and returns paginated article JSON. |
| `app/api/feed/google/route.ts` | Fetches a topic/time-window Google News RSS feed without database persistence. |
| `app/api/feed/route.js` | Reads and normalizes recent Facebook feed posts using a configured long-lived token. |

### Google News and persistence

| File | Responsibility |
| --- | --- |
| `lib/mongodb.ts` | Creates/reuses a MongoDB client connection using `MONGODB_URI`; exports `getMongoDb()`. |
| `lib/news/google/googleNews.ts` | Category definitions, date helpers, RSS fetching/parsing, and the `FeedItem` type. |
| `lib/news/google/service.ts` | Deduplicates feed items, upserts them into `news_articles`, optionally enriches pending records, and returns results. |
| `lib/news/google/decode.ts` | Resolves Google News redirect links to publisher URLs. Its Google endpoint interaction is unofficial and may break if Google changes it. |
| `lib/news/google/extract.ts` | Fetches publisher HTML and extracts readable text, excerpt, byline, image, and word count. |
| `lib/news/google/classify.ts` | Uses a keyword heuristic to score whether article text is technology-related. |

### X tokens, database schema, and configuration

| File | Responsibility |
| --- | --- |
| `lib/xToken.js` | Creates X API clients, stores OAuth tokens in `.x-tokens.json`, and refreshes expired tokens. |
| `prisma/schema.prisma` | Describes a `NewsArticle` model mapped to the `news_articles` MongoDB collection. |
| `lib/prisma.ts` | Prisma client singleton helper. The current Google News flow does **not** use it; it uses the native MongoDB driver through `lib/mongodb.ts`. |
| `package.json` | Dependencies and scripts (`dev`, `build`, `start`, `lint`). |
| `next.config.ts` | Next.js configuration, including Cache Components and the Tailwind Turbopack CSS loader. |
| `tsconfig.json` | TypeScript settings; `@/*` aliases to the repository root. |
| `eslint.config.mjs` | ESLint configuration. |
| `README.md` | Original create-next-app starter README; it does not yet describe the app integrations. |
| `.gitignore` | Ignores dependencies, build output, and environment files. |
| `public/` | Static starter assets (Next.js/Vercel SVGs). |

## Google News record lifecycle

An article is initially stored with:

- `_id`: SHA-1 hash of the Google GUID
- `status`: `pending`
- `embedded`: `false`
- feed metadata, date, and categories

After successful scraping, the record gains the publisher URL and extracted content, and `status` becomes `done`. If resolving or extracting fails, `status` becomes `failed` and an `error` message is saved. The existing code does not retry failed records automatically.

## Environment variables

Set these in a local environment file such as `.env.local`; never put real credentials in this document or commit them.

| Variable | Used for |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string used by the Google News persistence flow. |
| `FACEBOOK_CLIENT_ID` | Facebook OAuth client ID. |
| `FACEBOOK_CLIENT_SECRET` | Facebook OAuth client secret. |
| `NEXT_PUBLIC_BASE_URL` | Base URL used to construct the Facebook callback URL. |
| `FACEBOOK_LONG_LIVED_TOKEN` | Token used by `/api/feed` to request the Facebook feed. |
| `X_CLIENT_ID` | X OAuth 2.0 client ID. |
| `X_CLIENT_SECRET` | X OAuth 2.0 client secret. |
| `X_CALLBACK_URL` | X OAuth callback URL; it must match the callback configured with X. |

## Local development

1. Install the dependencies with `npm install`.
2. Configure the required environment variables for the integration you want to test.
3. Start Next.js with `npm run dev`.
4. Visit `http://localhost:3000` for the starter page or call an API route listed above.
5. Run `npm run lint` for linting. There is no test script in the current `package.json`.

## Current implementation notes

- Google News persistence uses the native `mongodb` driver, not Prisma or Mongoose.
- `prisma/schema.prisma` and `lib/prisma.ts` are present, but are not used by the Google News route. The installed Prisma CLI/client versions should be aligned before relying on Prisma; the current client setup has a `PrismaClient` type-resolution error.
- The X token helper writes credentials to `.x-tokens.json`. That file is not currently listed in `.gitignore`, so make sure it is not committed. The helper also logs token data; remove that diagnostic logging before using it in a shared or production environment.
- The Facebook callback currently logs the long-lived access token. Avoid sharing those logs and remove the token log before production use.
- Type-checking currently reports errors in the Facebook/X API route files and the unused Prisma helper; a clean type-check has not yet been established.
