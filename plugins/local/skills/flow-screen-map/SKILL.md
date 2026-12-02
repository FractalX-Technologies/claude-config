---
name: flow-screen-map
description: Map every screen of a mobile or web app and how they connect - find them in the code, capture each one (Maestro on the iOS simulator, Playwright on the web), write the app's docs/screen-map/map.json, validate it and open it in the Screen Map viewer (explorer and grid). Use when the user wants all of an app's screens or flows at once ("map the screens", "screen map", "a diagram of every screen", "show me all the windows from launch"), to bring a map up to date after screens changed ("update the screen map", "recapture the screens"), or to see an app's map ("open the screen map", "show me the map").
---

# Screen map

**The map lives in the app's repository; the viewer only reads it.** `docs/screen-map/` holds `map.json` and
`capture.json` (how each screen is reached), both committed; the captures (`shots/`) are taken by the viewer's
`capture` command and gitignored. The viewer is a separate web app, run locally, that lists the maps it is pointed at.

**The user never starts the viewer: you do, and open it.** An app that already has a map and nothing to change goes
straight to **Open**.

## Open

From the viewer's folder (step 1), in the background, on a free port (its `dev` script's own when free; never stop a
viewer the user runs): `SCREEN_MAP_SOURCES=<the app>/docs/screen-map npx next dev --hostname 127.0.0.1 --port <port>`.
Wait until `http://127.0.0.1:<port>/screen-map/<map.json's app.id>` answers 200, then `open` it in the browser. Leave
it running. **Done when** the page is open in front of the user and your reply names its address and how to stop it.

## Steps

1. **Find the viewer**: `$SCREEN_MAP_VIEWER` is its folder (the one whose `package.json` has a `screen-map` script),
   or the viewer folder `~/.claude/personal.md` names; neither, ask the user where it is, never guess. Its `src/modules/screen-map/schema.ts` is the map's format: read it
   before writing one. Done when `npm run screen-map -- validate <its tests/fixtures/screen-map/demo>` passes there.
2. **Discover**: list every screen from the code, the way [`references/discover.md`](references/discover.md) says for
   the app's stack: routes, sheets, gates, onboarding steps, and the root a cold start lands on. Each link is a real
   navigation call, labelled with why that branch is taken ("Signed in", "Log in") when there is more than one way
   out. Done when every route and sheet in the code is a screen of the map or named in the handoff as left out.
3. **Write `map.json`** in `docs/screen-map/` with zones (a colour each), screens (with their `sources`), links in
   the order the app shows them, and a few flows worth walking (first launch, the main purchase, settings). Done when `validate` passes
   without `--require-shots`.
4. **Capture**: write `docs/screen-map/capture.json` the way [`references/capture.md`](references/capture.md) says,
   then from the viewer's folder `npm run screen-map -- capture <the app>/docs/screen-map --dry-run` until it names
   no unreached screen, then without `--dry-run`, one platform at a time. Add `docs/screen-map/shots/` to the app's
   `.gitignore`. Done when `validate --require-shots` passes.
5. **Look at every capture**: start the viewer with `SCREEN_MAP_SOURCES=<the app>/docs/screen-map` (its README)
   on a free port, open the grid, and look at the pictures: a blank, half-loaded or wrong screen is recaptured, never
   kept. Done when each card shows the screen its title names.
6. **Open** the map (above), then **hand over**: its address, what was left out and why, and what the capture can't reach
   (screens behind a real payment or a real account): the user walks the explorer and says what's wrong.

To **update** a map, run steps 2–5 again on what changed: new screens and links into `map.json`, then recapture.

To **fix a screen** the user names from the viewer (its id or file, copied from its card): change the code, build,
then `npm run screen-map -- capture <the app>/docs/screen-map --platform <p> --device <d> --screen <id>[,<id>]` for
the screens the change touches. The open viewer refreshes by itself; say which screens to look at again.
Keep each `hidden` the user set: it is their switch, not a stale entry.

## Rules

- Ids are kebab-case and stable: a screen keeps its id when its title changes, so flows, links and hidden switches
  keep pointing at it.
- One screen per thing the user can see; a sheet over a screen is its own screen (`kind: sheet`), a pure container
  with no picture of its own (a tab bar) is a `hub`.
- Captures run against the app's fake or test data, never production, and never with a real account.
- A capture is taken once the screen has settled: wait for an element of that screen, never a fixed sleep alone.
- No app keeps a capture script of its own: what the command can't express yet is a change to the viewer, not a
  script beside the map.
