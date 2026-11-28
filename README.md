# FC27 Leaderboard (Firebase + GitHub Pages PWA)

Players, match results, head-to-head records. Only the admin records results, and a recorded result can never be edited or deleted (enforced by the Firestore rules, not just the app). Players sign up, suggest a username, and can change their own name and photo, nothing else.

## 1. Firebase (free Spark plan is enough)
1. https://console.firebase.google.com > Add project.
2. Build > Authentication > Get started > enable **Email/Password**.
3. Build > Firestore Database > Create database (production mode).
4. Firestore > **Rules** tab > paste the contents of `firestore.rules` > Publish.
5. Project settings > Your apps > Web (`</>`) > register app > copy the config into `src/firebase.js`.

## 2. GitHub Pages
```bash
git init
git add .
git commit -m "FC27 leaderboard"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```
Then on GitHub: Settings > Pages > Source: **GitHub Actions**. The workflow in `.github/workflows/deploy.yml` builds and publishes on every push. Your app will be at `https://<you>.github.io/<repo>/`.

Finally, in Firebase: Authentication > Settings > **Authorized domains** > add `<you>.github.io`.

## 3. Set the admin email
1. Put your email (lowercase) in **two places**: `ADMIN_EMAIL` in `src/firebase.js` and the `isAdmin()` function in `firestore.rules`. Republish the rules in Firebase.
2. Sign up in the live app with that email, open the verification email Firebase sends, tap the link, then press "I've verified" in the My profile tab.
3. The **Admin** tab appears. Approve yourself and your friends there. Only that verified email can record results or approve players.

## Install on phones
When someone opens your link, a full-screen "Get the FC27 app" sheet appears after the opening animation (once a week if they tap "Not now"; never once installed).
- **Android (Chrome):** tap **Install app** on the sheet.
- **iPhone (Safari):** the sheet shows the steps: Share > Add to Home Screen > Add. (iOS does not allow a one-tap install button. Links opened inside WhatsApp/Instagram should be opened in Safari first.)
- After installing it opens full screen like a normal app, works offline with the last saved standings, and shows an "Update" toast when you publish a new version.

## Customising
- **Cover photo:** replace `public/cover.jpg` (landscape, about 1200x700) with your own photo. It is used on the header, login page and install sheet.
- **Link preview image** (WhatsApp, Telegram, etc.): replace `public/og.jpg` (1200x630). The GitHub Action fills in the full web address automatically.
- **Icons:** `public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (keep the logo inside the centre 80%), `apple-touch-icon.png`.
- Scores are treated as **matches won** (not goals); the data and Firestore rules are unchanged.

## Local development
```bash
npm install
npm run dev
```
