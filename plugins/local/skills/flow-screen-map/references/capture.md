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

- One spec in `capture/` walks the routes with the app's test data, against a server on a free port, and calls
  `page.screenshot({ path })` once a heading or test id of the page is visible.
- A phone-sized viewport for a mobile web app, desktop otherwise: say which in the map's description.
- Dark: `colorScheme: "dark"` in the spec's `use`.

**Done when** every screen with a capture in `map.json` has its file, and `validate --require-shots` passes.
