# Capture the screens

`capture.json`, beside `map.json`, says how to reach each screen; the viewer's `capture` command takes the pictures
and writes their paths into `map.json`. Its format is the viewer's `src/modules/screen-map/capture/config.ts`, and
its README says what each run does: read both before writing one.

## Per platform

- **iOS and Android** (Maestro): the app id, the launch arguments every capture shares (fake data, a fixed clock,
  onboarding skipped), `routeArgument` when the app opens a screen from a launch argument, and `permissions` so no
  system prompt covers a screen. `settled` is what "loaded" means after a launch: an element of the app's own content
  visible (an id pattern) and the splash gone.
- **Web** (Playwright): `serve` is the app's own command with `{port}` (the production build: build it first), `cwd`
  the app's folder relative to the map's. A phone viewport by default, since the viewer's cards are phone-shaped.
- **Themes**: light and dark. On a phone they are the device's appearance, which the command sets; add an app
  argument only when the app ignores the system. A site with its own toggle keeps the choice somewhere (often
  `localStorage`): put that key in the theme's `localStorage`.

## Per screen

- Reach it the shortest way the app allows: its route, then launch arguments (a scenario, a gate, a pop-up), then
  steps. Steps name test ids, never coordinates.
- A sheet or a step: the route of the screen under it plus the taps that open it. A sign-up: `after` the step before,
  with only the steps that lead on, so each screen reads as one move.
- `waitFor` the screen's own test id when the settled check could pass before it shows (a sheet, a gate).
- A web page needs nothing when its route is its path and it has an `h1`; else `web.route`, `web.steps`.
- What can't be reached on fake data, or shows too briefly to catch (a launch screen), is `skip` with why: the
  handoff names each.

**Done when** `--dry-run` lists every screen or a skip, a full run takes every picture, and
`validate --require-shots` passes. A picture that failed: fix its entry, rerun with `--screen <id>`.
