# Book by Book website

A one-page Astro site for the Book by Book daily Bible reading book, hosted on Cloudflare.

- Edit the page: `src/pages/index.astro` (text and email are at the top of the file)
- Cloudflare build command: `npm run build`
- Cloudflare deploy command: `npx wrangler deploy`
- Daily Verse & Prayer app: `public/daily/` (served at effexed.com/daily). Ask Claude for updated files when verses change.
- Family photo slideshow: `worker/frame.js` and `worker/frame.html` (served at effexed.com/frame, behind a password).
  Needs two secrets in Cloudflare: `FRAME_PASSWORD` and `FRAME_FOLDER` (the Google Drive folder link). Never put either
  in this repository, which is public. Changing the password signs every device out.
  A third secret, `FRAME_UPLOADER` (the Google script address, a space, its key), turns on the Add photos button.
