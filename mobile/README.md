# EM Wiki app

React Native (Expo) app for iPhone and Android. Reads the same API as emwiki.net.

## What works

- Catalog: search, category filter, sort, saved on the device for offline use
- Item page: value, demand, likes, value history, share, add to wishlist
- Trades: live listings, your own listings, post a new trade, trade page, make an offer (items + Robux + message), message the trader
- Wishlist: the same list as the website, synced both ways
- Sign in with Roblox
- Player profiles (stats, active trades, reviews, scammer warning) and leaving a review
- Editing your own trade
- Inbox: notifications, offers (accept / decline / cancel) and messages
- Push notifications for trade offers, messages, reviews and forum replies
- Scammers: searchable list

## Not built yet

- Editing a trade that has items from other games (opens the website)
- Store listing text and screenshots

## Put it on your iPhone (one time, on any computer with Node.js)

Needs the paid Apple Developer membership. The `preview` build only installs
on iPhones registered to that account; the build asks to register yours.

```bash
cd mobile
npm install
npx eas-cli login          # Expo account: xnite
npx eas-cli init           # links the project and writes its id into app.json
npx eas-cli build -p ios --profile preview   # asks for your Apple ID, builds in the cloud
```

When the build finishes, Expo gives you a link/QR to install it on your phone.
For TestFlight / the App Store use `--profile production` and then
`npx eas-cli submit -p ios`.

Push notifications only work in these real builds, not in Expo Go.

## Quick look without building

```bash
cd mobile
npm install
npx expo start
```

Scan the QR code with the Expo Go app (sign-in works, push does not).

## Web preview

`emwiki.net/app-preview` is this app built for the browser, for looking at screens without installing anything. It uses your emwiki.net login if you are signed in on the site. Push notifications and the native sign-in don't run there.

To rebuild it, temporarily add `"experiments": { "baseUrl": "/app-preview" }` under `expo` in `app.json`, then:

```
cd mobile
npx expo export --platform web --output-dir ../app-preview
```

Remove the `experiments` line again and commit the `app-preview/` folder.
