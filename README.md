# Shared wishes for the GeeLark Christmas tree

GitHub Pages hosts the HTML. This Cloudflare Worker stores and reads wishes using D1.

1. Publish the latest index.html in your GitHub Pages repository.
2. Install Node.js if it is missing. In a terminal in this folder, run:
   `npx wrangler login`
   `npx wrangler d1 create geelark-wishes`
   If asked to edit the Wrangler config automatically, decline.
3. In wrangler.toml replace PASTE-D1-DATABASE-ID with the returned database ID. Set
   TREE_PAGE_ORIGIN to the origin of GitHub Pages, such as https://your-account.github.io
   (omit the repository path and any trailing slash).
4. Run `npx wrangler d1 migrations apply DB --remote` and then `npx wrangler deploy`.
   Run `npx wrangler secret put TREE_RATE_SECRET` and paste a long randomly generated
   password used only by this backend. Keep it out of the GitHub repo.
5. In index.html, replace the blank SHARED_API value with the Worker URL printed by
   Wrangler, such as https://geelark-wishes.your-subdomain.workers.dev. Commit the update.
6. From the GitHub Pages link, hang an ornament. Open the same link in a separate
   browser or private window and check that the ornament appears with the same wish,
   shape, and color. Share the GitHub Pages URL in Discord.

Wishes already saved in browsers do not transfer automatically. Submitted display names
and wishes are public. To hide an inappropriate wish, open the D1 console for your database,
find its ID in the wishes table, and set hidden to 1 for that row.
