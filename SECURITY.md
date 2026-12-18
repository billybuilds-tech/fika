# Security

Fika handles where a person is when she may be in danger, so a mistake here can hurt someone.

## Reporting a problem

Please report security problems privately through GitHub (the repository's Security tab, then
*Report a vulnerability*) and not in a public issue.

## Who can see her location

People who have the link can see it while she shares. Someone who copies the server's database cannot.
While an SOS or a trip runs, the server holds the link so that it can text it to her contacts, which
gives whoever runs the server a way in; see [Known limits](#known-limits).

## Keys and tokens

When she starts an SOS or a trip, the phone makes the session's secrets. The server never makes them.

- The write token, 256 random bits, goes with every request from the phone and proves the session
  is hers.
- The key, 256 random bits, encrypts her name, the language of the contacts' page and her locations.
  The contacts' page uses the same key to seal a contact's "Nimeona" (see below).
- The view token is the first 128 bits of SHA-256(`fika-view-v1` || write token).

The link her contacts get is `https://<server>/v#<view token>.<key>`. Browsers do not send the part
after `#` to the server; the contacts' page reads it in the browser and sends only the view token.
Both tokens travel in the `Authorization` header and never in a URL, so proxy access logs do not
record them.

The server stores SHA-256 hashes of the two tokens. Before it registers a session, it checks that the
view token was made from the write token. Someone who has only the link cannot work back to the write
token, so they cannot register the session before her phone does and take it over.

Each encrypted value is a fresh 96-bit random nonce, the AES-256-GCM ciphertext and its tag. The
associated data is `fika-profile-v1` for her name and language, `fika-point-v1` for a location and
`fika-ack-v1` for a "Nimeona", so one kind cannot be passed off as another. The phone uses
[@noble/ciphers](https://github.com/paulmillr/noble-ciphers) and the contacts' page uses Web Crypto.
Both test suites open the sample in [`test-vectors/sealed.json`](test-vectors/sealed.json), which keeps
the two sides on the same format.

## What the server keeps

| Data | Form | Deleted |
|---|---|---|
| Session: kind, status, deadline, times | Plain | 24 hours after it ends, or after 7 days without a location |
| Her name, the language of the contacts' page and her own number if she gave it | Encrypted with the session key | With the session |
| Locations, at most the newest 5,000 | Encrypted with the session key | As soon as she ends |
| "Nimeona" from contacts, at most 50, each with the name they typed, if any | Encrypted with the session key | As soon as she ends, when a trip that ran out becomes an SOS, or when the duress PIN is used |
| Who to text: her name, up to five numbers, the link, the language of the texts | Encrypted with `VAULT_KEY` | When she ends |
| Whether she used the duress PIN | Plain | With the session |
| When her phone said its battery was low, and whether her contacts were texted about it | Plain | With the session |
| Text messages waiting to go out | Encrypted with `VAULT_KEY` | When sent, or when the session ends |
| Texts sent per number per day | HMAC of the number, keyed from `VAULT_KEY` | After two days |

`VAULT_KEY` lives in the server's environment and not on its disk, so a copy of the database alone
does not open the contacts or the waiting messages. The logs record session ids and events; phone
numbers appear masked (`+255******78`), and tokens, links and message text do not appear at all.

## Limits on text messages

The server texts only the numbers given when an SOS or a trip starts, so it cannot be turned into a
way to text anyone at all:

- At most five numbers per session, each a Tanzanian mobile number (`+255`, then 6 or 7, then eight
  digits).
- Her name may contain only letters, spaces, apostrophes and hyphens, up to 40 characters, so a caller
  cannot put a link or a phone number into a message that goes out under the service's name.
- The link has to be this server's page for this same session.
- A low battery gets one message per session, however often the phone reports it.
- All sessions together get at most `SMS_DAILY_LIMIT` messages a day (100 by default), and any one number
  at most 10. Messages over the daily limit wait for the next day.

The per-address request limits are loose on purpose. Mobile networks in Tanzania put many phones
behind one address, so tight limits would block real people; these only slow down a script.

## On the phone

- Her name, her contacts, the PIN hash and the running session's tokens and key are kept with
  `expo-secure-store`, which encrypts them with a key from the Android Keystore. Locations waiting to
  be sent sit in AsyncStorage, already encrypted, next to her choice of language in plain text.
- A planned fake call (the caller's name and the time) and the last caller's name she typed sit in
  AsyncStorage in plain text. The call's notification shows that name on the lock screen, as a real
  call would. Nothing about a fake call leaves the phone.
- `allowBackup` is off, so none of this goes into Android backups.
- The only permissions she is asked for are location, including in the background, and notifications.
  The build removes the permissions for the camera, the microphone, contacts, drawing over other apps,
  shared storage and fingerprints, which Expo's template and its libraries would otherwise add
  (`blockedPermissions` in `app/app.json`).
- The PIN is 4 to 6 digits, stored as PBKDF2-SHA256 with 20,000 iterations and a random salt. The wait
  after wrong tries is what protects it. Against someone who copied the storage off the phone, a hash
  of so few digits would not hold for long at any cost setting.
- A `fika://` link from outside the app only opens the home screen, and first-run setup refuses to run
  once a PIN exists, so a link cannot reset the PIN.
- The SOS shortcut on the app's icon opens Fika with `fika-shortcut://sos`, which leads to the SOS
  countdown once the phone is set up and to the home screen before that. No intent filter claims that
  scheme, so a web page or a link in a message cannot open it. Another app on the phone can; see
  [Known limits](#known-limits).

## The duress PIN

The duress PIN is meant for someone standing over her while she switches the alert off. Typed on the
screen that ends a session, it is accepted like her own PIN and the app shows what a real end would
show. The session goes on as an SOS: the phone keeps sending its location under a plain notification,
tells the server on every sync until the server confirms, and the server texts her contacts. Their
page says she used the duress PIN. On every other PIN screen the duress PIN counts as wrong, and it
resets the count of wrong tries the way her own PIN does, so no wait appears afterwards. Setting,
changing or removing it takes her own PIN, and the two cannot be the same.

Practice runs check the PIN the same way, counting wrong tries and making her wait after five, so
practice cannot be used to try PINs faster than the real screens allow. A practice run lives only in
memory and never calls the server, the SMS app or the phone dialler.

## The contacts' page

The page has a strict Content Security Policy: scripts, styles and requests go only to the server
itself, with no inline code, and images come only from the server and `tile.openstreetmap.org`. The
server serves its own copy of Leaflet, so no other site supplies code to the page. Every response
carries `X-Robots-Tag: noindex`, `robots.txt` disallows everything, and the referrer policy is
`strict-origin`.

During an SOS, or once a trip has run out, a contact can press "Nimeona" ("I have seen it") and type
their name. The page seals it with the session key before sending it, so the server stores a name it
cannot read. The server accepts one only while the session is an alert or overdue. It keeps at most 50
per session and takes 10 an hour per session from one address. A mobile network often gives many
phones one address, and counting per session keeps people following other sessions from using up her
contacts' allowance. Requests refused for a wrong link, a malformed body or the wrong status do not
count.
When a trip that ran out becomes an SOS, or she uses the duress PIN, the server deletes what contacts
pressed before, because they saw a different situation. The page remembers a press while its tab stays
open and shows the button again when the situation changes.

Her phone opens each press, drops any that do not open, and shows a name only if it follows the same
rule as her own name, so a name cannot carry a link or a number. The phone and the page show at most
five names and one line for presses without a name. The phone shows them on the slip and buzzes; it does not raise a
notification, which anyone holding the phone could read.

## Known limits

1. While a session runs, the server can read her locations. It holds the link, encrypted with
   `VAULT_KEY`, so that it can text it, and the link contains the key. Someone with the database and
   `VAULT_KEY` can follow her until she ends. The one SOS that never gives the server the link is one
   whose contacts the server refused; the phone then registers it without them.
2. Text messages are not encrypted. The mobile networks, Africa's Talking (for the messages the server
   sends) and anyone who reads a contact's messages can see the link and use it while she shares.
3. Anyone with the link can see where she is until she ends, and her own number if she added it. A
   contact can forward the link; the page asks them not to.
4. Map tiles come from OpenStreetMap's servers, which see each contact's IP address and the part of
   the map being looked at. When a contact presses the directions button, Google Maps gets her last
   location.
5. The wait after wrong PINs is measured with the phone's clock. Someone holding the phone can move the
   clock forward to skip it, which turns a wait of up to 15 minutes per guess into a trip to the
   settings. A real fix needs a clock the user cannot change, which Expo does not provide.
6. The PIN guards the app's screens, not the session itself. The write token is in the app's storage,
   and on a rooted phone someone could take it and end the session through the server's API.
7. If the phone is taken before she presses send in the SMS app and before it has reached the server,
   nobody is told about that SOS.
8. If she ends a trip without a network and the phone stays offline past the deadline, the server texts
   her contacts anyway. The phone keeps retrying until the server hears that she ended it.
9. The per-address request limits are kept in memory and reset when the server restarts. The text
   message limits are kept in the database.
10. The duress PIN hides the alert from the app's screens, not from the phone. Android requires a
    notification while locations go out with the screen off, so a plain "Fika" notification stays,
    and someone who knows the app may notice it. Without a network, her contacts hear nothing until
    the phone reaches the server.
11. Anyone with the link can press "Nimeona" under any name. The phone cannot tell who really sent
    it, so a "Juma has seen it" on her screen means only that someone with the link said so. Someone
    with the link who presses first under five made-up names also keeps later names off her slip.
12. Any app installed on her phone can open the SOS countdown the way the icon's shortcut does, by
    starting Fika's main activity with `fika-shortcut://sos`. If nobody presses Cancel within five
    seconds, the SOS starts and the server texts her contacts. Android gives Fika no reliable way to
    tell the launcher from another app, so the five seconds are the only guard.

## Dependencies

The phone's encryption uses `@noble/ciphers` and `@noble/hashes`, pinned at 2.4.0. The server has one
runtime dependency, Leaflet 1.9.4, which it serves to the contacts' page.

`npm audit` in `app/` reports moderate advisories in `glob` and `minimatch`. Both come in through Jest
and Expo's build tools, which run on the developer's computer and do not ship in the app. The fix npm
offers would downgrade Expo to version 52, so it has not been applied.
