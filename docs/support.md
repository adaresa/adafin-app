<!--
DRAFT for AdaFin's App Store support page (guideline 1.5 wants a real page, not
an issue tracker). Not published anywhere yet. Replace <CONTACT EMAIL> and
<PRIVACY POLICY URL>, then put the URL into App Store Connect and
`ADAFIN_SUPPORT_URL` in `adafin/identity.ts`.
-->

# AdaFin support

AdaFin is an iPhone app for your own Jellyfin server: movies, shows, music and comics
from your server's library, with offline downloads. It does not provide any media;
everything it shows comes from the server you sign in to.

## Contact

Email <CONTACT EMAIL>. Please include your iPhone model, the iOS version, the AdaFin
version (Settings → About) and, if you can, the app log (Settings → Logs → share).
You should get an answer within a few days.

## Getting started

1. Install Jellyfin on a computer or server you control, or get an account from someone
   who runs one.
2. Open AdaFin and enter your server's address, for example `https://jellyfin.example.com`
   or `http://192.168.1.20:8096` at home.
3. Sign in with your Jellyfin user name and password, or with Quick Connect.

Tabs appear depending on what your server offers. The Manhwa tab, for example, appears
only when your server has a comic library set up for AdaFin.

## Common questions

**The app can't reach my server.**
Check that the address opens in Safari on the same iPhone. At home, allow AdaFin to use
the local network (iOS Settings → Privacy & Security → Local Network). Away from home,
your server needs an address that is reachable from the internet.

**Where are my downloads?**
Downloaded videos and comic chapters are kept inside the app, for offline playback and
reading. They are not included in iCloud backups. Deleting the app deletes them.

**Does AdaFin collect my data?**
No. See the privacy policy: <PRIVACY POLICY URL>.

**Is AdaFin open source?**
Yes. It is based on the open-source Streamyfin app and published under the Mozilla
Public License 2.0 at https://github.com/adaresa/adafin-app. Licences are listed in
Settings → About. AdaFin is not affiliated with Streamyfin or the Jellyfin project.
