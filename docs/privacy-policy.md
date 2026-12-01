<!--
DRAFT for AdaFin's App Store privacy policy. Not published anywhere yet.
Before publishing: replace <DEVELOPER NAME> and <CONTACT EMAIL>, set the date,
check the "Notifications" and "Title awards" sections against what the shipped
build does (both are open decisions in the M6 checklist), and put the URL into
App Store Connect and `ADAFIN_PRIVACY_POLICY_URL` in `adafin/identity.ts`.
-->

# AdaFin privacy policy

Last updated: <DATE>

AdaFin is an app for watching, listening to and reading the media on **your own
Jellyfin server**. It is made by <DEVELOPER NAME>, an individual developer. This policy
explains what the app does with your data.

## In short

- AdaFin has no account with us, no analytics, no advertising, no tracking and no crash
  reporting.
- The developer does not receive, store or see your data.
- The app talks to the server you sign in to, and to a few services listed below
  when you use the features that need them.

## Your Jellyfin server

When you sign in, AdaFin sends your user name and password (or a Quick Connect code) to
the server address you enter, and keeps the sign-in token that server returns on your
device. From then on it exchanges with that server what a media app needs:

- your libraries, items, artwork and subtitles;
- what you play and read, and how far you got (playback and reading progress);
- your favourites, played and watched marks, and requests you make;
- the device name and app version, which Jellyfin shows in its list of devices and
  sessions.

Your server is run by you or by whoever gave you an account on it. That person, not the
developer of AdaFin, decides how the server keeps this data. Their own privacy terms
apply to it.

## Services you or your server set up

AdaFin connects to these only when they are set up on your server or in the app's
settings, and sends them only what the feature needs:

- **Seerr**, to browse and request movies and shows. Requests and the account you use
  there go to that Seerr server.
- **Streamystats**, **Marlin search** and other Jellyfin plugins your server offers.
- **OpenSubtitles**, only if you enter your own API key, to search for subtitles of what
  you are watching.
- **Custom menu links** your server lists, which open in an in-app browser.

## Other services the app contacts

- **Google Cast.** When you cast, AdaFin uses Google's Cast SDK to find
  Cast devices on your local network and hands the chosen device the address of the
  stream on your server.
- **TMDB image service** (`image.tmdb.org`). Posters and backdrops in Seerr requests are
  loaded from TMDB. TMDB sees your IP address and the images requested.
- **Title awards from Wikidata** (`wikidata.org`). On an item's page, AdaFin can look up
  the awards a movie or show has won by its IMDb identifier. Wikidata sees your IP
  address and that identifier. You can turn this off in Settings → Plugins.
- **Notifications.** Notifications about the app itself, such as a finished download,
  are created on your device and go nowhere. If you allow notifications, the app also
  gets a push token from Apple and has Expo's push service (`expo.dev`) issue a push
  token for AdaFin from it. If your server runs the companion plugin that sends
  notifications, the app gives that token to your server, together with a device ID,
  your user ID on that server, the app's language and the server's address. Your server
  then sends its notifications through Expo's push service and Apple. The developer of
  AdaFin does not receive the token and runs no server that sends notifications.
  Signing out removes the registration from your server.

None of these services receive your Jellyfin credentials.

## Permissions

- **Local network**: to find and reach your Jellyfin server and Cast devices at home.
- **Notifications**: for download notices and your server's notifications (above).

AdaFin does not use your location, camera or microphone.

## Data on your device

AdaFin keeps on your device: your sign-in token, your settings, a cache of artwork and
library data, an app log you can share from Settings → Logs if you choose to, and the
videos, music and comic chapters you download. Downloads are excluded from iCloud and
device backups. Deleting the app deletes all of it. Signing out removes the sign-in
token.

## Apple

Apple may give the developer anonymous, aggregated statistics about installs and
crashes if you agreed to share them with app developers in your device settings. That
data comes from Apple, not from AdaFin.

## Children

AdaFin is not directed at children and has no features for them in particular. What a
child can see depends on the account they use on your server.

## Changes

If this policy changes, the new version will be published at this address with a new
date.

## Contact

Questions about this policy: <CONTACT EMAIL>
