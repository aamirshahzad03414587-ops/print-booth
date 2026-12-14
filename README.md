# Print Booth

Print Booth prints a viewer’s profile photo on a white page during your TikTok LIVE. It runs in the phone browser. You go live with TikTok’s screen share so viewers see the page.

It is free. You can run it on your own computer, or put it on Render’s free plan and open it from your phone.

## What prints

- Every **100 likes** from the same viewer prints one normal photo. The likes add up. At 100, 200, 300, and so on, another photo is queued.
- Any **gift from 1 to 29 coins** prints one normal photo. A Rose combo of 5 prints 5 normal photos, counted once when the combo finishes.
- A gift of **30 coins or more** prints one big photo, the full width of the page.
- A gift of **100 coins or more** prints one big photo with a gold frame, a TOP 1 badge, and a SUPER VIP tag.
- Four normal photos fill one section. The paper then scrolls up and a blank page is ready. A big photo or a SUPER VIP photo is its own section and scrolls up when it finishes.
- A small black heart and the username sit under every photo.

You can change 30, 100, and 100 likes on the control page.

## On your phone

Do this after the site is online (see Render below) or while `start.bat` is running on a computer in your house. The phone and the computer must be on the same Wi‑Fi if you are not using Render. On your own computer the phone cannot open `127.0.0.1`. Use the Render link for a phone that is out of the house.

1. On your phone, open Chrome or Safari.
2. Open the **control** link (the site address, ending in nothing extra, or `/control`).
3. If it asks for a password, type the control password and tap Unlock.
4. Type your TikTok username. That is the name in `tiktok.com/@yourname`, without the @.
5. Go live on TikTok first, then tap **Connect**.
6. Tap **Open the game**, or paste the game link. The game link ends in `/overlay`.
7. Tap **Full screen**. Leave that page on the screen. The printer stays awake while this page is open.
8. In TikTok, start a LIVE and choose **screen share** or **mobile gaming**.
9. Switch back to the browser so the shared screen is the white printer page, not the TikTok app.

Try the buttons first: **100 likes**, **1 coin**, **30 coins**, and **100 coins**. Four normal photos fill the page and the paper scrolls up. 100 coins prints the gold SUPER VIP photo.

TikTok’s own comments sit on the bottom of a phone live. The printer keeps that area mostly clear.

## On a computer with TikTok LIVE Studio or OBS

1. Install Node.js once from [https://nodejs.org](https://nodejs.org). Choose the LTS version.
2. Double-click **start.bat**.
3. Leave the black window open.
4. The browser opens the control page at `http://127.0.0.1:3000/`.
5. In OBS, add a Browser source. URL: `http://127.0.0.1:3000/overlay`. Size **1080 × 1920** for a vertical live, or **1920 × 1080** for a wide one.
6. In TikTok LIVE Studio, add a Browser or Link source with that same overlay URL. If you only have Window capture, click **Open the game** on the control page and capture that window.

The page is white on purpose. It is the whole picture, not a transparent sticker.

## Put it on Render for free

You need a free Render account and this project on GitHub, GitLab, or Bitbucket. Render’s free site sleeps after about 15 minutes with nobody connected. Open the game link about a minute before you go live so it can wake up. When the phone is on the game page, it stays awake.

1. Create a repo and upload this folder, or connect the repo you already have.
2. In the Render Dashboard, click **New**, then **Blueprint**.
3. Pick the repo. Render reads `render.yaml`.
4. When it asks for `CONTROL_PASSWORD`, type a password you will remember. This stops other people from pressing your buttons.
5. Deploy. Wait until it says Live.
6. Copy the site address, like `https://print-booth.onrender.com`.
7. On your phone, open that address for the control page, and open `https://print-booth.onrender.com/overlay` for the game.

The free plan forgets settings when it sleeps or restarts. The numbers in `config/settings.json` come back. Your password stays, because it is stored by Render, not in a file.

If Connect fails every time, open Advanced on the control page, paste a free key from [https://www.eulerstream.com](https://www.eulerstream.com), save, and deploy again is not required. Restart from the Render dashboard if it still fails.

## Settings

- **Booth name** — the words next to the red LIVE badge. The default is PRINT BOOTH.
- **Big photo starts at** — default 30 coins.
- **SUPER VIP starts at** — default 100 coins.
- **Likes per normal photo** — default 100.
- **Also print when someone follows** — off unless you turn it on.
- **Printer sounds** — a chime when a gift or likes are queued, and a printer noise while the bar moves.

## If something goes wrong

**The control page says it is locked**  
On Render, set `CONTROL_PASSWORD` and redeploy. On your own computer, `start.bat` does not need a password.

**The game link is blank for a minute**  
The free site was asleep. Wait for it to wake, then tap Full screen again.

**Gifts are not printing**  
The control page must say it is connected. The game page must stay open. A Rose is 1 coin and prints one normal photo. A combo prints when they let go.

**start.bat says Node.js is not installed**  
Install it from [https://nodejs.org](https://nodejs.org), then double-click `start.bat` again.

**Port 3000 is already in use**  
Close the other black window, or change `"port"` in `config/settings.json`.

## Turn it off

On your computer, close the black window. On Render, the free site sleeps by itself after the phone leaves the page.
