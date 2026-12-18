# Fika

[![Tests](https://github.com/billybuilds-tech/fika/actions/workflows/test.yml/badge.svg)](https://github.com/billybuilds-tech/fika/actions/workflows/test.yml)

An Android app for women in Tanzania. Her SOS texts the people she trusts with where she is and lets
them follow her on a map. For an everyday journey, a trip timer texts them if she does not confirm that
she arrived. She uses the app in Swahili or English, and the texts her contacts get and the page they
open come in the same language. The name comes from *nimefika salama* ("I have arrived safely"),
which people already text each other at the end of a journey.

The app and its server are written and tested on a computer, and an Android build is in
[Releases](https://github.com/billybuilds-tech/fika/releases). The app has not run on a phone yet and
no server is deployed; [Status](#status) has the details.

<img src="docs/viewer-sos.jpg" width="300" alt="The page a contact opens during an SOS: a red heading saying Asha Mussa needs help, a button to say they have seen it, a map of her walk up Nelson Mandela Road to the Ubungo junction in Dar es Salaam, the time of her last location, its accuracy, her battery level, the length of the walk, and buttons to call 112, to call her and to get directions to her">

*The page her contacts open from the text message during an SOS. The name and the walk along Nelson
Mandela Road are test data.*

## How it works

### SOS

She presses SOS and has five seconds to cancel. Then the phone's own SMS app opens with a message to
her contacts, already written: her name, a Google Maps link to where she was, and a link to a live map.
She presses send herself, since the app has no permission to send texts. The message goes out from her
own number, so it works without a data bundle and while the server is down. As soon as the phone
reaches the server, Fika texts the same people too, in case her phone was taken before she pressed
send.

She does not have to open Fika first. On Android, pressing and holding the app's icon shows *SOS*,
which opens the same countdown.

From then on the phone sends its location about every 10 seconds, encrypted, and the contacts' page
shows it on the map with the time, the accuracy and her battery level. The map also draws her route
from the newest 500 locations, with its length, and a button gives directions to her in Google Maps.
If she added her own number in the app, there is a button to call her. During an SOS it warns that a
ringing phone can give away someone who is hiding, and after the duress PIN the page does not offer
the call.

### Trip

Before a journey she taps *Nifuatilie mpaka nifike* ("follow me until I arrive") and picks a time,
from 15 minutes to four hours. The phone reminds her 10 minutes before it runs out. If she has not
confirmed by then, the server texts her contacts a link to her last locations. The deadline is kept on
the server, so they are told even if her phone was taken, switched off or ran out of battery. She can
add 15 minutes, or turn the trip into an SOS, which has the server text them at once.

If her battery drops to 10% with no charger in during a trip or an SOS, the server texts her contacts
once that the phone may die. On a trip the message says Fika will still text them if her trip time
runs out before she confirms. It names no clock time, because she can still add time to the trip.
During an alert it says the map will show the last place the phone sent.

### Nimeona

During an SOS, or once a trip has run out, a contact can press *Nimeona, ninashughulikia* ("I have
seen it, I am on it") on the page and add their name. Her phone lists who has seen it and when, and
the other contacts see the same list on the page, so they know someone is already acting. The page
encrypts the name with the session key, so the server cannot read it.

### Ending

Ending an SOS or a trip takes her PIN, so whoever holds her phone cannot quietly switch it off. After
five wrong tries she has to wait 30 seconds, and the wait doubles with each wrong try up to 15
minutes. Raising an SOS never asks for the PIN.

When she ends, the server deletes her locations at once. If it had texted her contacts, it texts them
again to say she is safe; otherwise, if she had texted them herself, the app offers to send that news
from her phone.

She can also set a duress PIN (*PIN ya hatari*) for when someone forces her to switch the alert off.
Typed instead of her own PIN, it makes the app look exactly as if the alert had ended. Underneath, her
location keeps going out under a plain notification ("Fika: Inafanya kazi", or "Running" in English),
and the server texts her contacts that she used the duress PIN and that a message saying she is safe
may not be true. Once she is safe, she raises an SOS, which brings the alert back into view, and ends
it with her own PIN.

### Practice

*Fanya mazoezi* on the home screen runs an SOS or a trip through the same screens, marked as practice,
without texting, sharing or calling anyone. A practice trip can skip to its deadline to show what
happens when she does not confirm, and ending a practice run with the duress PIN explains what that
PIN would have done.

### Simu ya uongo

*Simu ya uongo* ("fake call"), on the home screen and during a trip, makes her phone ring with a name
she picks, after 10 seconds to 5 minutes, so she has a reason to step away. Nobody is called and
nothing reaches the server. If Fika is open, the call screen comes up. If the screen is off or another
app is in front, a notification rings with the same tune, and tapping it opens the call. Fika does not
ask to set exact alarms, so with the phone asleep Android may ring it a little late. The tune is our
own, made from sine waves by `app/scripts/render-ring.mjs`.

## Privacy

The phone encrypts each location with AES-256-GCM before sending it, with a key made on the phone. The
key travels only in the part of the link after `#`, which browsers do not send to servers, so the
server stores locations it cannot read. There are no accounts, and the server stores only SHA-256
hashes of the session tokens.

There is one exception. To text her contacts itself, the server has to hold her name, their numbers
and the link while an SOS or a trip runs, and the link holds the key. It keeps these encrypted under
its own key and deletes them when she ends. [SECURITY.md](SECURITY.md) covers this and the other
limits of the design.

## Layout

- `app/` is the Android app, built with Expo SDK 58, expo-router and TypeScript.
- `server/` runs on Node 24 with `node:http` and `node:sqlite`. Its one dependency is Leaflet, which
  it serves to the contacts' page.
- `test-vectors/` holds an encrypted sample that the tests of both parts open, so the phone and the
  browser agree on the format.

## Running it

The server:

```bash
cd server
npm install
npm test
cp .env.example .env
npm run dev
```

It listens on port 8080. With the default `SMS_PROVIDER=log` it writes each text message to its log,
masked, instead of sending it. [`.env.example`](server/.env.example) explains every setting.

The app:

```bash
cd app
npm install
npm test
npm run typecheck
cp .env.example .env.local
```

Set `EXPO_PUBLIC_API_URL` in `.env.local` to the server. A phone reaches a server on your computer at
the computer's Wi-Fi address, such as `http://192.168.1.20:8080`; release builds accept only https.
Without the setting, the app works with no server: an SOS still texts a map link, and trips are
switched off.

The app runs as a development build (it uses `expo-dev-client`), made in the cloud with EAS, which
needs a free Expo account:

```bash
npx eas-cli build --profile development --platform android
npx expo start
```

The `preview` profile in [`eas.json`](app/eas.json) makes an APK to install directly, and `production`
makes the bundle for Google Play. For those, set `EXPO_PUBLIC_API_URL` as an EAS environment variable.

## Status

Every screen of the app is built, along with the server and the contacts' page. The tests cover the
parts that decide whether her contacts get a false alarm or no alarm at all: ending a trip with no
network, a server answer that never arrives, two syncs at once, a message queued as the trip ends, a
duress PIN used offline. The contacts' page has been checked in Chrome.

Still to do:

- Run the app on a phone. Background location, the hand-off to the SMS app, the reminders and the SOS
  shortcut on the icon have not been tried on a device.

The APK in [Releases](https://github.com/billybuilds-tech/fika/releases) is built without a server. An
SOS there opens her SMS app with a map link to where she is. Trips, the duress PIN and live location
on the contacts' page need a server, which [Running it](#running-it) covers.

It targets Android only and has not been tried on iOS.

## License

[MIT](LICENSE)
