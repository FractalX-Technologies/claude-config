# Discover the screens

Read the code that decides navigation, not the screens folder: a screen nobody can reach isn't on the map, and one
reached from two places has two links.

## Mobile: Kotlin Multiplatform with native screens

- The routes are a shared type (a sealed class or enum of destinations) and the sheets another; each case is a
  screen. Search for it from the navigation host on each platform (SwiftUI `NavigationStack` paths and `.sheet`,
  Compose `NavHost` and bottom sheets).
- Links come from the calls that push a route or present a sheet: the ViewModel's effects or intents
  (`Navigate…`, `Open…`), and the screen that handles them.
- The root is what a cold start shows: the splash, then whatever the start logic picks (onboarding, a gate such as
  maintenance or a forced update, or the signed-in home). Each of those is a link out of the root, labelled with its
  condition.
- Tabs: a `hub` screen with one link per tab, in tab order.
- Debug launch arguments (fake data, a start route, a scenario) are how the capture reaches each branch: list them
  as you go.

## Web: Next.js App Router

- Each `page.tsx` under `app/` is a screen; a dynamic segment (`[id]`) is one screen with a sample id. Route groups
  (`(group)`) don't add a level. `@modal` slots and intercepting routes are sheets.
- Links come from `<Link href>`, `router.push`, `redirect()` and the proxy's redirects (`proxy.ts`, formerly
  `middleware.ts`): a redirect on a condition is a labelled link.
- The root is `/` for a signed-out visitor; a gate (sign-in, maintenance) is a `gate` screen.
- Layout chrome (header, footer) isn't a screen; a menu that opens its own page is a link from every screen that
  shows it, so draw it once from the screen the walk starts on and say so in its description.

- Each screen's `sources`: per platform, the file that draws it (the screen, sheet or step view; a hub, its navigation
  host), relative to the app's repository. Several screens can share one file (a step drawn by one question view);
  list a second file only when the screen is split across it. The viewer shows them so the user can name a screen.

**Done when** the list has an id, title, route, kind, zone and `sources` for every screen, and each link names the
code that makes it.
