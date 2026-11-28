# EM Wiki app

React Native (Expo) app for iPhone and Android. Reads the same API as emwiki.net.

## What works

- Catalog: search, category filter, sort, saved on the device for offline use
- Item page: value, demand, likes, value history, share, add to wishlist
- Trades: live listings (tap opens the trade on emwiki.net)
- Wishlist: the same list as the website, synced both ways
- Sign in with Roblox (uses the site's Roblox OAuth app)
- Push notifications for everything the site already notifies about
  (trade offers, messages, reviews, forum replies)
- Scammers: searchable list

## Not built yet

- Making offers and reading messages inside the app
- Store icons, splash screen and store listing

## Before sign-in and push work on a phone

1. The backend part of this change must be live on emwiki.net.
2. The Roblox OAuth app must be approved with the emwiki.net redirect URL.
3. Run `npx eas-cli init` once (needs an Expo account) so the project has an
   id, then put it in `app.json` under `extra.eas.projectId`. Push needs it.
4. Push only works in a real build (`npx eas-cli build`), not in Expo Go.

## Run it

```bash
cd mobile
npm install
npx expo start
```

Scan the QR code with the Expo Go app on your phone.
