# Running Isaiah 3D on ChromeOS Flex

The site is a Node.js server, so on ChromeOS Flex it runs inside the built-in Linux environment.

1. Settings > About ChromeOS > Developers > Linux development environment > Turn on. (If you do not see it, your computer does not support Linux; use the hosting option below.)
2. Put the unzipped `isaiah3d` folder in "Linux files" (Files app > My files > Linux files).
3. Open the Terminal app and run:
   cd isaiah3d
   bash scripts/chromeos-setup.sh
4. In Chrome open http://penguin.linux.test:3000 (or http://localhost:3000).
5. Admin: go to #/admin the first time and create your owner account.

Your data lives in the `data` folder next to the app. Back it up by copying that folder.
The site only works while the Terminal is running. To let other people use it, host it online (see DEPLOY.md, Fly.io).
To start it later: open Terminal, `cd isaiah3d`, `npm start`.
