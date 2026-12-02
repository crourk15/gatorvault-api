# Submit 1.0.35 (Build 104+) — Signing Day tracker + Portal tap

**Why:** **1.0.34 is closed.** Codemagic cannot attach another 1.0.34 IPA. This train bakes the website Signing Day board (live ESP, then NSD on February 3) and the Portal Room tap that TestFlight 1.0.34 still swallows.

Do **not** start Codemagic until this bump is on `main`. Pin **Xcode 26.2** — `latest` is 27.2 and those IPAs crash on install until Capacitor 8.5 / UIScene.

## iOS

- `MARKETING_VERSION = 1.0.35`
- `CURRENT_PROJECT_VERSION = 104` (Codemagic may auto-bump above ASC latest)

## App Store Connect (you)

1. **Apps → GatorVault Insider → + Version → 1.0.35**
2. Merge this bump to `main`
3. Start Codemagic **iOS Release Build** on `main`
4. Confirm the commit line is this 1.0.35 bump, not leftover 1.0.34
5. Attach the processed build to **1.0.35** / TestFlight, then submit

I will not start Codemagic.

## Ships in this bake

- Signing Day tracker uses the NCAA formula: Early Signing is December 2–4, 2026; after that window it closes itself and National Signing Day stays the countdown to February 3, 2027. Installed 1.0.34 still first-paints hardcoded December 15–17.
- Portal Room names open the player profile on tap (button + query-safe shell). TestFlight 1.0.34 / 137–138 still swallows the tap.
- Portal Room first-paints nameless rooms, then live GatorVault calls, and keeps polling. Installed 1.0.34 can flash baked last-good names.
- Home Game Week is bowl pending (TBD opponent, assignment Sunday December 6) instead of leftover FAU.
- College tab labels portal production as Last game / The call / Height / Weight instead of raw keys.
- Who's Moving stays on board intel. Recruiting keeps the live 2027 class chart.

## Whats New (paste)

```
Signing Day counts the live Early Signing window, then National Signing Day on February 3. Tap a Portal Room name for the player profile. Home is bowl week until assignment Sunday. Recruiting keeps the live 2027 class chart.
```
