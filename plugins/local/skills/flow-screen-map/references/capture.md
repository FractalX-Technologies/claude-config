# Capture the screens

The flows that take the pictures are committed in `docs/screen-map/capture/`, so the next update reruns them instead
of rediscovering how to reach each screen. Pictures go to `docs/screen-map/shots/<platform>/<theme>/<screen-id>.png`,
the path `map.json` names.

## iOS simulator (Maestro)

- Boot the simulator the user names, install a debug build, and drive it with Maestro flows: `launchApp` with the
  app's launch arguments (fake data, start route, scenario) reaches most screens without tapping through.
- Wait for the screen, then shoot: `extendedWaitUntil` on one of the screen's test ids (and, after a launch, for the
  splash to be gone), then `takeScreenshot`.
- Maestro writes screenshots under its output folder, by run and flow; copy them to the map's path with a small script
  kept in `capture/`, so a rerun lands in the same place.
- A launch screen shows for a moment only: `xcrun simctl io <device> screenshot` right after `launchApp` catches it.
- Dark: the app's theme launch argument where it has one, else `xcrun simctl ui <device> appearance dark`.

## Web (Playwright)

- One script in `capture/` starts the production build on a free local port, walks the routes with the app's test
  data and calls `page.screenshot({ path })` once a heading or test id of the page is visible.
- Check each response is a 200 before the picture: a not-found page has a heading too, and would be kept.
- A phone viewport (390 × 844): the viewer's cards are phone-shaped and crop a desktop picture.
- Dark: `colorScheme: "dark"` only reaches a site that follows the system; one with its own toggle keeps the choice
  somewhere (often `localStorage`): set it with `page.addInitScript` before the first load.

**Done when** every screen with a capture in `map.json` has its file, and `validate --require-shots` passes.
