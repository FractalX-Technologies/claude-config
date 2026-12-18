# MCP servers

The servers `install.sh` registers for every person (`plugins/local/.mcp.json`), how each one signs in, and what
its guard hook lets through.

## Add an MCP server

Add it to `plugins/local/.mcp.json` under `mcpServers`, by name, in the shape `claude mcp add-json` takes:

```json
{ "mcpServers": { "infisical-docs": { "type": "http", "url": "https://infisical.com/docs/mcp" } } }
```

- Only servers whose config holds no credential go there: the file is public and applied on every machine. One that
  signs in with OAuth in the browser (`vercel`) fits: the token stays in each person's client. So does a public OAuth
  client id with its callback port (`"oauth": { "clientId": …, "callbackPort": … }`, what `--client-id` and
  `--callback-port` write); a client secret never does.
- One that needs a token or a client secret is added by hand on each machine with `claude mcp add --scope user`, from
  a terminal outside a Claude session.
- A changed entry doesn't replace one already registered: remove the old one first (`claude mcp remove <name>`).
- A server of one organisation's own (its internal API) doesn't go there either: that organisation's repo documents
  the `claude mcp add-json --scope user` line for it. A server this repo stops listing stays registered where it
  was, and `--uninstall` no longer knows it: `claude mcp remove <name>` takes it away.

## Vercel

`install.sh` registers `https://mcp.vercel.com` as `vercel`. The first time, run `/mcp` in a session, pick `vercel`
and sign in; grant it only the teams you work on. It sees what your Vercel account sees: deployments, build and
runtime logs, analytics, projects.

- Projects that live in a team, not in your account's default one: write the team's name and id in
  `~/.claude/personal.md`, so Claude names it in each request.
- A 403 "re-authenticate to this scope" means the sign-in didn't grant that team: Claude calls
  `authorize_team_access` and hands you a one-time link to approve.

The `vercel-guard` hook decides per tool, because the grant is your whole account:

- Reads pass: `list_*`, `get_*`, `search_*`, logs, errors, analytics, env var names.
- Refused always: tools that return a secret value (decrypted env vars, Edge Config tokens, flag SDK keys) and
  purchases (domains).
- Everything else asks: deploys, promotes and rollbacks, DNS, env vars, firewall, settings, feedback to Vercel. In
  auto mode that is a refusal; run it yourself or approve it outside that mode.

## Cloudflare

`install.sh` registers Cloudflare's API server, `https://mcp.cloudflare.com/mcp`, as `cloudflare`. The first time, run
`/mcp` in a session, pick `cloudflare` and sign in; on Cloudflare's consent page tick only the accounts and
permissions you work with (read-only ones are enough to inspect). Its four tools: `search` (the API spec), `docs`,
`whoami`, and `execute`, which runs JavaScript calling any endpoint through `cloudflare.request()`.

- A 401 with code 1000 from `/user/tokens/verify` is expected under OAuth: check the connection with `whoami` instead.
- Cloudflare's other servers (containers, browser, DEX, CASB, the Agents SDK docs) aren't registered; the API server's
  `docs` covers the documentation.

The `cloudflare-guard` hook reads the code `execute` runs, because the grant can reach the whole account:

- Passes: `search`, `docs`, `whoami`, and `execute` code whose every request is a literal `GET` or `HEAD`.
- Refused always: code that reads a secret value (a tunnel or WARP connector token, a Turnstile widget's secret).
- Everything else asks: a write, a GraphQL query (a `POST`), a method the code computes, a raw `fetch`, and feedback
  to Cloudflare. In auto or bypass mode that is a refusal; approve it outside that mode.

## Clerk

`install.sh` registers Clerk's server, `https://mcp.clerk.com/mcp`, as `clerk`. The first time, run `/mcp` in a
session, pick `clerk`, select **Authenticate**, sign in with your Clerk dashboard account and pick only the workspaces
you work on (up to five). It reaches what your workspace role reaches: applications, instance settings, native apps
and redirects, users, organizations, domains, and Clerk's SDK snippets.

The `clerk-guard` hook decides per tool, because the grant can change those workspaces:

- Reads pass: `whoami`, `list_*`, `get_*`, `check_*`, the SDK snippets.
- Refused always: secret keys (`include_secret_keys`; the secret key lives in Infisical) and
  `create_production_instance`, which can't be undone: make production in the dashboard.
- Everything else asks: applications, instance settings, native apps, redirects, users, a dashboard session link,
  feedback to Clerk. In auto or bypass mode that is a refusal; approve it outside that mode.

## Infisical

`install.sh` registers Infisical Cloud EU's server, `https://eu.infisical.com/api/mcp`, as `infisical`: the projects,
environments, folders and secret names of your organisation. The first time, run `/mcp` in a session, pick
`infisical`, select **Authenticate**, sign in and choose **Describe Only** on the **Authorize Application** page.

- Describe Only is the one lock. It returns names without values (`list-projects`, `list-folders`, `list-secrets`,
  `get-secret`), which is all Claude may read (`instructions.md` › Secrets). Read Only and Full Access serve the
  same tools with the values, so no hook can tell them apart, and every value read reaches the model.
- To change the level, sign the client out in Infisical (**Personal Settings** › **General** › **Sessions**) and
  authenticate again: `claude mcp remove` alone doesn't end its access.
- It reaches only the organisation you were in when you authorized: switch organisation in Infisical first.
- On US Cloud or a self-hosted instance, register your own URL under the same name (`https://app.infisical.com/api/mcp`,
  or your instance's followed by `/api/mcp`); `install.sh` keeps an entry you registered.

## OpenSEO

`install.sh` registers OpenSEO's hosted server, `https://app.openseo.so/mcp`, as `openseo`: keyword, search result,
backlink and AI-answer research, site audits, rank tracking and Search Console, with data from DataForSEO. The first
time, run `/mcp` in a session, pick `openseo` and sign in. The skills that use it are the `seo` stack's.

- Research spends the account's credits; reads of projects, saved results and Search Console are free. Each skill's
  Project overrides say what waits for an OK: a paid call nobody asked for, a batch over 2,000 credits, a public
  report.
- Where the claude.ai connector for OpenSEO is on too, remove it (**Customize** › **Connectors**), so one connection
  serves the tools.
