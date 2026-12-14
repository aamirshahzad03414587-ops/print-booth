# Print Booth

Open one link on your iPhone. Tap once. Go live. The page connects to the TikTok LIVE by itself.

## On your iPhone

1. Open this link in Safari or Chrome:

   `https://your-site.onrender.com`

   If you are running it on a computer at home, that computer must stay on, and the phone must use the Render link. `127.0.0.1` only works on that same computer.

2. Tap **Tap to start**. The page fills the screen and the sound turns on.

3. In TikTok, start a LIVE and choose **screen share** or **mobile gaming**.

4. Switch back to Safari so viewers see the white page.

A grey dot means it is waiting for the LIVE. It turns green when the LIVE is connected. You do not type your username. It already watches **@silversecretsketchbook**. If you are not live yet, it checks again about every 30 seconds.

## What viewers send

The pictures under the title show this:

- **Rose, 1 coin** — a normal picture. A combo of 5 Roses prints 5 pictures.
- **100 likes** — a normal picture. Likes add up for each person.
- **Doughnut, 30 coins** — a big picture.
- **Hand Heart, 100 coins** — a gold SUPER VIP picture.

Four normal pictures fill the page, then the paper scrolls up.

## Put the link on Render

1. Put this folder on GitHub, GitLab, or Bitbucket.
2. In Render, click **New**, then **Blueprint**, and pick the repo.
3. When it asks for `CONTROL_PASSWORD`, type a password. You only need it if you open `/admin`. The game link does not ask for it.
4. `TIKTOK_USERNAME` is already `silversecretsketchbook`. Change it only if the LIVE is a different account.
5. When the deploy is live, open that address on the iPhone.

The free site sleeps after about 15 minutes with nobody on the page. Open the link about a minute before you go live.

## On a computer

Double-click **start.bat**. It opens the same page. For OBS or TikTok LIVE Studio, add a Browser source with `http://127.0.0.1:3000/` and set the size to **1080 × 1920**.

`/admin` is the settings page. On the internet it asks for the password. On the computer running `start.bat`, it does not.
