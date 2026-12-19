# Stash

Jon's read-it-later app and feed reader, replacing Readkit (with Instapaper and Inoreader). A PWA at https://stash.app.haddow.me, for one person. Two tabs: **Feeds** (the home page, `/`) and **Later** (`/later`). Later: saved links; swipe right sends one to a hidden archive. Feeds: one list of RSS/Atom entries, unread ones by default; feeds are grouped as Reddit, YouTube and Other on the manage page; read when opened or swiped right, and deleted 30 days later, with entries published over 30 days ago never stored; swipe left copies one to Later. On a computer, the swipes are buttons that show when hovering over a row. Links open the original page (YouTube videos play in an embedded player); there's no article extraction. A cron polls a few feeds every 5 minutes, and each feed has a sync log. Links come in from the iOS share sheet through a Shortcut that posts to `/api/save` with a token.

## Worth knowing

- Names in the code: a link in Later is a `saved` row (archived ones have `archivedAt`); a feed entry is an `item`.
- Feeds are parsed with regexes (`parse.ts`), not an XML library, to stay inside the Workers CPU limit.
- Subreddit `.rss` links go through Reddit's signed-in API (`reddit.ts`; secrets from 1Password's "Reddit API") and come back as Atom.
- Hacker Newsletter's RSS (`buttondown.com/hacker-newsletter/rss`) puts a whole issue's HTML in each `<item>`; `hacker-newsletter.ts` reads the first 250 KB and unpacks the `title="Votes: ..."` entries as their HN item URLs (skipping sponsors and classifieds).
- The add box (Settings → Feeds) starts with YouTube, Reddit or RSS. A name searches YouTube (`YOUTUBE_API_KEY`) or Feedly; a subreddit can be a bare name. Reddit options and YouTube Shorts are kept in the feed URL (`feed-url.ts`). Saving a YouTube link to Later uses the same key for its title, image and length (YouTube often refuses Workers its pages).
- Swipes, Undo and Later's Save box change the screen straight away and put it back if the server fails (`ItemList.svelte`, `later/+page.svelte`); the Undo bar is client state, not the action's result. Tapping a tab lights it at once, and its skeleton (`Skeleton.svelte`) shows if its data takes over 100ms.
- After each sync, a push sends the unread count for the app icon's badge.
- `/save?url=` is the bookmarklet in Settings, for a computer's browser: a signed-in GET that saves (so any site could add a link) and goes back.
- `/api/save` is the iOS Shortcut: `Authorization: Bearer <token>`, made in Settings, only its hash kept.
- `/api/save` takes JSON only: SvelteKit's CSRF check refuses form and plain-text posts from outside the site.
- Server code that fetches takes a `fetcher` argument, so tests pass a fake one (`feeds.spec.ts`).
- Secrets: `GOOGLE_CLIENT_SECRET`, `CRON_SECRET` (the cron's call to `/sync`), `VAPID_PRIVATE_KEY`, and optionally `YOUTUBE_API_KEY` (channel search when adding a feed, saved videos' lengths) and `REDDIT_CLIENT_ID`/`REDDIT_CLIENT_SECRET` (a reddit.com/prefs/apps app; without it Reddit's public `.rss` mostly refuses Cloudflare).

## Review focus

One person uses it. Workers CPU in the cron's feed parsing, feeds that differ from the parser's assumptions. Public routes: only `/login`, `/auth/*`, `/sync` and `/api/save`.

- Pages scroll in the layout's `.scroll`, not the window (the tab bar is a flex item below it, so iOS can't strand it mid-screen). So SvelteKit's scroll handling doesn't apply: the layout keeps scroll positions itself, and tapping the iPhone status bar no longer jumps to the top (tapping the open tab does).
