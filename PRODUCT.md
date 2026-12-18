# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Users

Women in Tanzania on everyday journeys: walking home after dark, boda boda and bajaji rides, daladala, getting to work or college. They meet the app in two moods. Most often it is routine: before a trip they set a timer, put the phone away and confirm when they arrive. Rarely it is fear: they need to raise an alarm fast, often one-handed, perhaps in the dark, perhaps while someone is watching them.

A second audience never installs the app: the emergency contacts (family and friends) who receive an SMS and open its link on whatever phone and browser they have.

## Product Purpose

Let a woman tell the people she trusts where she is when something goes wrong, and let them know automatically when she does not arrive. Success is that her contacts learn in time, with a location they can act on, and that nobody else ever learns where she was.

## Positioning

- Locations are encrypted on the phone. The key travels only in the part of the link after `#`, which browsers never send, so the server stores locations it cannot read.
- An SOS does not depend on the server: the person's own SMS carries a map link, so it works on a bad network or with the server down.
- The trip timer is held by the server, so contacts are texted even if the phone is taken, switched off or out of battery.
- Built around a Tanzanian habit: people already text "Umefika?" and "Nimefika salama" after a journey. The app turns that ritual into a safety net.

## Operating Context

- Cheap Android phones with small screens, older Android versions, little storage, data bundles that run out, and SMS that always works.
- Use in bright sun and in the dark, standing in a moving vehicle, with one hand, possibly with shaking hands.
- Contacts may open the link in Chrome, a built-in browser or a data-saving browser. The SMS always includes a plain Google Maps link as a fallback.
- No accounts and no sign-in. Emergency numbers shown in the app: 112 (police) and 116 (free 24-hour helpline).

## Capabilities and Constraints

- First run: the person's name, one to five emergency contacts (Tanzanian mobile numbers), a 4 to 6 digit PIN, and location and notification permissions.
- SOS: a five-second countdown that can be cancelled, then the phone's SMS app opens with the message filled in, and live location sharing starts. Once the phone reaches the server, the server texts the same contacts too (added 2026-12-18).
- Trip ("Nifuatilie mpaka nifike"): a chosen duration; reminders before the deadline; if the person does not confirm in time, the server texts the contacts. It can be extended or turned into an SOS.
- Stopping an alert or a trip needs the PIN. Wrong tries lock it for longer each time; raising an SOS is never locked.
- Duress PIN ("PIN ya hatari", added 2026-12-18): typed when ending, the app looks as if it ended, while sharing goes on under a plain notification and the server texts the contacts. Raising an SOS brings it back into view.
- "Nimeona" (added 2026-12-18): during an SOS or an overdue trip, a contact presses "Nimeona, ninashughulikia" on the map page, with their name if they like. Her phone and the other contacts' pages show who has seen it and when. No notification on her phone, only the slip and a buzz.
- Fake call ("Simu ya uongo", added 2026-12-18): her phone rings after 10 seconds to 5 minutes with a name she chose, so she has a reason to leave. Nothing is sent to anyone. With the screen off, a notification rings instead, and tapping it opens the call.
- Practice ("Fanya mazoezi", added 2026-12-18): an SOS or a trip through the same screens, in memory only, marked as practice; nothing is texted, shared or called. The PIN is checked the real way.
- Locations are deleted as soon as the person says they are safe; the session is forgotten a day later.
- Swahili or English, chosen in the first setup step and in settings (English added 2026-12-18). The texts the server sends and the contacts' page come in the language she chose; messages shown before the page knows it come in both.
- Expo (React Native) for the app, a small Node server, Leaflet and OpenStreetMap for the contacts' map page.
- Name: Fika, chosen by Billy on 2026-12-18 from Fika, Ngao, Bega and Nimefika. It comes from "nimefika salama" and "ufike salama".

## Brand Commitments

- Plain, calm Swahili and English. Never alarmist, never blaming, never cute about danger.
- The person is the one in control: nothing is shared unless she starts it.

## Evidence on Hand

None yet: no users, testimonials, partner organisations, statistics or press. Future work must not invent any of these. This is a public portfolio project by Billy Patrick.

## Product Principles

1. An SOS never waits for the network, the server or a PIN.
2. Where someone is reaches only the people she chose, and only while she is sharing.
3. Calm comes first: the everyday trip is the main use, and the alarm is the exception.
4. Every failure is said out loud, in words a frightened person can act on.
5. It has to work on the cheapest phone and the slowest network.

## Accessibility & Inclusion

- Critical controls are large enough to hit without looking closely, and reachable with one thumb.
- High contrast in sun and in the dark; colour is never the only signal.
- Works with large system font sizes.
- Short, simple sentences; one decision per screen under stress.
