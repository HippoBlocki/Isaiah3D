# Put Isaiah 3D online (keeps every feature)

The site needs a host that runs Node 22 and keeps a disk. Fly.io works from this folder with no GitHub needed.

1. Install the Fly CLI and sign up: https://fly.io/docs/flyctl/install/  (a card is required; a small always-on machine is a few dollars a month)
2. In this folder: `fly auth login`
3. `fly launch --no-deploy --copy-config`   (pick your own unique app name when asked; say NO to a database)
4. `fly volumes create isaiah_data --size 3`
5. `fly deploy`
6. Your address is `https://YOUR-APP.fly.dev`. Open it, then go to `/#/admin` and create the owner account first.
7. Optional: `fly secrets set BASE_URL=https://YOUR-APP.fly.dev` (used in QR codes and emails).

Google Sites: Insert -> Embed -> By URL -> paste the address. (Or just link to it.) Some features,
like the camera, work best when visitors open the site directly instead of inside the embed.

Any host with a persistent disk works the same way: run `npm install` then `npm start`, and set
DATA_DIR to the disk's folder. Free hosts that erase their disk on restart will lose your orders.
