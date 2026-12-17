// Links from outside the app (fika://setup, fika://sos and so on) must never reach a screen
// directly. Opening one starts the app at home, and a link that arrives while it runs is ignored.
// Without this, a fika:// link could open first-run setup on a phone that is already set up and
// replace the PIN that guards ending an alert.
export function redirectSystemPath({ initial }: { path: string; initial: boolean }) {
    return initial ? '/' : null;
}
