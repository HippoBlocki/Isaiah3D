# Isaiah 3D on GitHub (free, no Node server, all from a web browser)

**How it fits together.** GitHub Pages shows your website (the pages, colours, shop, admin screens). GitHub can only hold and show
files, so the store's *memory* (orders, accounts, products, pictures) lives in a small free database service. That part is
already built and sits in this same repository (`cf/` and `wrangler.jsonc`). You set it up once and never touch it again.
Every feature is the same as before.

## 1. Put the files on GitHub
1. github.com -> **New repository** -> name it (e.g. `isaiah3d`) -> **Public** -> Create.
2. **uploading an existing file** -> drag in everything from the unzipped folder (including the hidden `.github` folder: it contains
   `workflows/pages.yml`; if your browser skips hidden folders, use **Add file -> Create new file**, type `.github/workflows/pages.yml`,
   and paste in that file's contents) -> **Commit changes**.

## 2. Start the free database part
1. Make a free account at dash.cloudflare.com (this is only the place the small database runs).
2. **Workers & Pages -> Create -> Import a repository** -> pick your GitHub repo.
3. Build command: leave empty. Deploy command: `npx wrangler deploy`. **Save and Deploy**.
4. You get an address like `https://isaiah3d.YOURNAME.workers.dev`. Copy it. (Opening it also shows a working copy of the whole store.)

## 3. Tell the Worker which website may use it (recommended)
In Cloudflare: your project -> **Settings -> Variables and Secrets** -> add
`ALLOWED_ORIGIN` = `https://YOURNAME.github.io` (no slash at the end) and `BASE_URL` = `https://YOURNAME.github.io/isaiah3d`.
Leave `ALLOWED_ORIGIN` out and any website could call your server, so set it.

## 4. Turn on GitHub Pages
1. In your GitHub repo: **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**.
2. **Settings -> Secrets and variables -> Actions -> Variables tab -> New repository variable**:
   name `API_BASE`, value = the workers.dev address from step 2 (no slash at the end).
3. **Actions** tab -> **Deploy to GitHub Pages** -> **Run workflow**. In about a minute your site is at
   `https://YOURNAME.github.io/isaiah3d/`.
4. Open it, then add `#/admin` to the end of the address (or use your hidden shortcut) to create your owner account.

From now on, every change you commit to `main` updates the website by itself.

## Notes
* **Sign-in** uses a private token saved in the browser instead of cookies, because the website and the database are at two
  addresses. "Sign out" removes it. Tick "shared computer" on public computers, and always sign out there.
* **Product links** like `/p/some-product` still work. Search engines see only the plain page (GitHub Pages cannot pre-build
  product pages), so shared links look generic in previews.
* **Custom domain:** Settings -> Pages -> Custom domain. Then change `ALLOWED_ORIGIN` / `BASE_URL` to match.
* Everything about the database part (limits, the $5 plan if you ever outgrow free, how 3D work runs in the visitor's browser)
  is in CLOUDFLARE.md.
* Private repositories need a paid GitHub plan to use Pages. Keep the repo Public: it holds only code, never your orders.
