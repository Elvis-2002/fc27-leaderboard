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
- **Android (Chrome):** open the link > menu (⋮) > Install app.
- **iPhone (Safari):** open the link > Share > Add to Home Screen.

## Local development
```bash
npm install
npm run dev
```
