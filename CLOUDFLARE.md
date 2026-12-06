# Put Isaiah 3D online for free (no Node server, no command line)

This version runs on Cloudflare's free plan, straight from your GitHub account. Everything works from a web browser,
including on a Chromebook / ChromeOS Flex.

## 1. Put the files on GitHub
1. On github.com click **New repository**, name it (for example `isaiah3d`), choose Public, and create it.
2. Click **uploading an existing file**, drag in everything from the unzipped `isaiah3d` folder
   (about 60 files; if your browser only lets you drag files, drag the folders too), then click **Commit changes**.

## 2. Connect it to Cloudflare
1. Make a free account at dash.cloudflare.com.
2. Go to **Workers & Pages -> Create -> Import a repository**, sign in to GitHub, and pick your repository.
3. Leave the build command empty. The deploy command should be `npx wrangler deploy`. Click **Save and Deploy**.
4. When it finishes you get an address like `https://isaiah3d.YOURNAME.workers.dev`. That is your website.
5. Open that address, then go to `#/admin` at the end of it (or use your hidden shortcut) to create your owner account.

Every time you change a file on GitHub, Cloudflare updates the site by itself.

## Optional
* **Your own web address:** Workers & Pages -> your project -> Settings -> Domains & Routes.
* **Emails to customers:** Settings -> Variables and Secrets: add `RESEND_API_KEY`, `MAIL_FROM` and `BASE_URL` (your site address).

## How this version is different
* Your orders, accounts, pictures and models are stored in Cloudflare's built-in database. No server to keep running.
* The heavy 3D work (previews, shop pictures, free STL downloads, turning photos into models) is done by the visitor's own browser,
  and remembered on their device. The first visit to a product can take a few seconds.
* Cloudflare's free plan limits how much work the site can do per request. If you ever see a "Worker exceeded CPU time" error in
  the Cloudflare dashboard, the $5/month Workers plan removes that limit.
* Cloudflare keeps the database for you, so the old file-backup list in System Health is not used here.
