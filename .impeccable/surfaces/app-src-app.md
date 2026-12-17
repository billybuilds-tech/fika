---
version: 1
slug: "app-src-app"
primary_target: "app/src/app"
related_targets: ["server/public/viewer.html"]
---

Scope: the Android app's screens (first run, home, SOS countdown, trip picker, active session, PIN entry, settings) and the contacts' web page that opens from the SMS. Visitor mode: Operate.

Audience and job: a woman in Tanzania before or during a journey; she starts a trip timer or raises an SOS, often one-handed, sometimes afraid, sometimes in the dark. Her contacts open the link and need to act.

Constraints: Material 3 structure and native controls on Android; Swahili copy; 48 dp minimum targets, larger for SOS; works with large font settings; light and dark both first-class; no invented claims.

Name: Fika (chosen 2026-12-18), kept in app/src/lib/brand.ts.

## Direction contract

THESIS: Every step of an alert or a trip prints as a confirmed line with its time, so the screen is a live slip of what went out, what is live and what failed. It refuses the category's dark screen with one glowing red disc.

OWN-WORLD: Slip white #FBFBF9 ground in light, ink #141821 ground in dark. Ink type, stamp green #0F7B4B for confirmed and safe, alarm red #D7262E for SOS and failures, live blue #1F5EFF used only for "your location is being shared now". System sans (Roboto) with tabular numerals for every time and distance. Flat colour, no grain, hairline rules, an 8 dp cell grid.

STORY: She sees at a glance whether she is ready, starts a trip or raises an SOS with one thumb, then reads a confirmed line for each thing that happened. Her contacts read the same kind of lines on their page.

FIRST VIEWPORT: Home: top app bar with the name and a settings action. Upper half: the readiness slip (contacts, PIN, location, last trip) as lines with state marks. Lower third, in thumb reach: the trip action as a 64 dp outlined button and below it SOS as a full-width 96 dp filled red button. A quiet row of 112 and 116 call actions at the bottom. Active session: the one number that matters (time left, or when the last location went out) at display size on top, the live slip below, actions in the thumb zone.

FORM: candidate 5 of 7, the mobile-money confirmation slip; seed: none (unavailable). Signature move: the slip log with printed state marks, hollow while waiting, filled when done, struck and flagged red when failed, and one breathing live-blue mark while sharing. Raises kept: printed state marks (centre-rail reference setting), one reserved live ink (orienteering map), hierarchy by scale alone (variable font specimen), flat colour and no grain (zoo guide map), whole 8 dp cells (Crouwel grid specimen).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
