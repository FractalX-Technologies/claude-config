# Setting up the factory in a GitHub organisation

From nothing to an issue that becomes a pull request, in an organisation that never had the factory. What it does once
it runs is in [factory.md](factory.md). `acme` stands for the organisation and `shop` for a repository.

| Step | Where | How often |
|---|---|---|
| 1. The config repository | GitHub | once per organisation |
| 2. The GitHub App | browser, an organisation owner | once per organisation |
| 3. Variables and secrets | terminal | once per organisation |
| 4. The board (optional) | browser | once per organisation or per product |
| 5. The two caller workflows | a pull request | each repository |
| 6. The ruleset | browser or terminal | each repository, after step 5 |
| 7. A first issue | GitHub | each repository |

## Before you start

- You are an **owner** of the organisation: only an owner registers the App and accepts its permissions.
- `gh` is signed in with two more scopes, `gh auth refresh -h github.com -s admin:org,workflow`: `admin:org` for the
  organisation's variables and secrets, and `workflow` to push a workflow file over HTTPS. Without the second, GitHub
  refuses the push of step 5 ("without `workflow` scope"); a push over SSH doesn't need it.
- **The plan matters for private repositories.** On GitHub Free they can't read organisation variables and secrets:
  set them on each repository (step 3). GitHub describes rulesets for organisations on Team and Enterprise: check that
  yours enforces them on a private repository before relying on step 6.
- A **Claude credential** for unattended runs: an API key from a Claude Console workspace of its own, with a spend
  limit (recommended), or a `claude setup-token` token, which is tied to one person's subscription.
- The repository has CI on pull requests and a test command: the factory proves its work with them.

## 1. The config repository

The workflows and the factory's profile come from a config repository, `acme/claude-config` below. Either:

- **Use this one as it is**: put its own `owner/name` wherever the guide says `acme/claude-config`. Its changes reach
  you on the next run, unless you pin it.
- **Fork it** when the organisation wants its own rules, gates or budgets (`plugins/factory/factory.yml`).

It has to be **public**: a runner fetches it with no token. It holds no secrets.

To pin a version, change both the `@main` of every `uses:` and add `kit-ref: <the same tag or commit>` to every
`with:`. With one of the two only, the workflow and the scripts it runs come from different versions.

If the organisation restricts Actions (Settings → Actions → General), allow `acme/claude-config/.github/workflows/*`
and the actions made by GitHub.

## 2. The GitHub App

The factory acts as an App of the organisation, never as a person: its pull requests start CI, and it can't approve
them itself.

1. Open this link, with `acme` changed in all three places. It fills the form in, permissions included:

   ```text
   https://github.com/organizations/acme/settings/apps/new?name=acme-factory&url=https://github.com/acme&public=false&webhook_active=false&metadata=read&contents=write&pull_requests=write&issues=write&statuses=write&checks=read&actions=read&organization_projects=write
   ```

2. Check the form against this table, then **Create GitHub App**:

   | Permission | Access | What for |
   |---|---|---|
   | Contents | read and write | push the branch of a pull request |
   | Pull requests | read and write | open, review and answer them |
   | Issues | read and write | comment, label |
   | Commit statuses | read and write | `factory/sign-off`, the status that blocks a merge |
   | Checks, Actions | read | wait for CI and read why it failed |
   | Metadata | read | mandatory; also who may push |
   | Projects (organisation) | read and write | move the card; leave it out without a board |

   **No Workflows permission**: without it GitHub rejects a push that changes a workflow, so a pull request can't
   rewrite the workflow that will run on it.
3. On the App's page, note the **Client ID** and the **App ID**, and the slug (the end of the page's address).
4. **Generate a private key**: a `.pem` file downloads. It goes into a secret in step 3 and is then deleted.
5. **Install App** → the organisation → **Only select repositories** → the ones the factory works on.

### Changing a permission later

It takes two steps, and the first alone changes nothing:

1. The App's page → **Permissions & events** → change it → **Save changes**.
2. **Accept new permissions**, as an owner of the organisation, on the installation's page:
   `https://github.com/organizations/acme/settings/installations/<installation id>/permissions/update`. Until then the
   installation keeps the old ones, and a workflow that asks for the new one fails at its token step.

The installation's id, and the permissions it really has:

```bash
gh api orgs/acme/installations --jq '.installations[] | select(.app_slug == "acme-factory") | .id, .permissions'
```

## 3. Variables and secrets

| Name | Kind | Value |
|---|---|---|
| `FACTORY_APP_CLIENT_ID` | variable | the App's Client ID |
| `FACTORY_APP_SLUG` | variable | the App's slug, `acme-factory` |
| `FACTORY_BOARD` | variable, optional | the number of the project board (step 4) |
| `FACTORY_APP_PRIVATE_KEY` | secret | the whole `.pem` file |
| `ANTHROPIC_API_KEY` | secret | the Claude API key, or `CLAUDE_CODE_OAUTH_TOKEN` with a `setup-token` one |

```bash
gh variable set FACTORY_APP_CLIENT_ID --org acme --repos shop --body "<client id>"
gh variable set FACTORY_APP_SLUG --org acme --repos shop --body "acme-factory"
gh secret set FACTORY_APP_PRIVATE_KEY --org acme --repos shop < ~/Downloads/acme-factory.private-key.pem
gh secret set ANTHROPIC_API_KEY --org acme --repos shop      # asks for the value: never on the command line
rm ~/Downloads/acme-factory.private-key.pem
```

- `--repos` is the whole list of repositories that see it: when one joins, name them all again.
- Where a secrets manager writes these secrets (an Infisical Secret Sync, for one), that list is the sync's: add the
  repository in the sync's destination. A change made on GitHub lasts until the next sync, which puts its own list back.
- The API key expires on the date chosen when it is made, and the console offers 30 days: choose a longer one, linked to
  a service account, and put the renewal in a calendar. Past that date every stage fails.
- On GitHub Free with a private repository: `-R acme/shop` in place of `--org acme --repos shop`.

## 4. The board (optional)

A project of the organisation whose **Status** field has exactly these options: `Todo`, `In progress`,
`Ready for QA`, `Ready for HR` (a person's review), `Blocked`, `Done`. Its number is the end of its address
(`/orgs/acme/projects/1`):

```bash
gh variable set FACTORY_BOARD --org acme --repos shop --body "1"
```

## 5. The caller workflows

Each repository gets two files, copied from [`plugins/factory/callers/`](../plugins/factory/callers/):

| File | What it starts |
|---|---|
| [`factory.yml`](../plugins/factory/callers/factory.yml) | the stages: issue, review, respond, qa, update, and `/factory` comments |
| [`factory-sign-off.yml`](../plugins/factory/callers/factory-sign-off.yml) | the `factory/sign-off` status, on each push and label change |

From the repository, on a branch:

```bash
KIT=acme/claude-config                                   # the config repository of step 1
mkdir -p .github/workflows
for f in factory factory-sign-off; do
  curl -fsSL "https://raw.githubusercontent.com/$KIT/main/plugins/factory/callers/$f.yml" \
    | sed "s#acme/claude-config#$KIT#g" > ".github/workflows/$f.yml"
done
gh label create factory --description "The factory takes it to a draft pull request"
```

Open the pull request. Its own `Factory sign-off` run is the first proof that the App, the variables and the key work:
the commit gets `factory/sign-off`, passing. Merge it: issues and comments start workflows from the default branch only.

## 6. The ruleset

**Only once step 5 is merged and the status shows on a pull request.** Required before that, no pull request can be
merged: each one waits for a status nobody sends. A pull request that was already open gets it on its next push or
label change.

Settings → Rules → Rulesets → New branch ruleset, on the default branch, active:

- **Require a pull request before merging**, with 1 approval. The App can't approve its own, so a person always merges.
  Where one person writes and merges most pull requests, nobody can approve theirs: ask for 0 here. The caller's
  `require-approval: true` still holds the factory's own pull requests until a person approves their last commit.
- **Require status checks to pass**: `factory/sign-off`, with the App as its source, so that nobody else's status of
  that name counts; and the repository's CI.
- **Restrict deletions** and **Block force pushes**.

The same from the terminal, the CI check aside (`integration_id` is the **App ID**, a number, not the Client ID):

```bash
gh api repos/acme/shop/rulesets --input - <<'JSON'
{
  "name": "main is changed through reviewed pull requests",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 1, "dismiss_stale_reviews_on_push": true, "require_code_owner_review": false,
        "require_last_push_approval": false, "required_review_thread_resolution": false } },
    { "type": "required_status_checks", "parameters": {
        "strict_required_status_checks_policy": false,
        "required_status_checks": [{ "context": "factory/sign-off", "integration_id": 123456 }] } }
  ]
}
JSON
```

## 7. A first issue

1. Open a small issue with its expected behaviour, and label it `factory`. Actions shows a `Factory` run, and the
   issue gets a progress comment.
2. The run opens a draft pull request; a review, an answer and QA follow. QA's pass marks it ready for a person.
3. Check the lock without spending a run: put the label `factory:sign-off` on a pull request, and `factory/sign-off`
   fails; take it off, and it passes.

   ```bash
   gh label create factory:sign-off --color FBCA04 --description "Waits for a person's sign-off" --force
   gh pr edit <n> --add-label factory:sign-off
   gh api "repos/acme/shop/commits/$(gh pr view <n> --json headRefOid -q .headRefOid)/status" \
     --jq '.statuses[] | "\(.context) \(.state)"'
   ```

Each run is a paid Claude session, capped by `defaults.budgetUsd` in `factory.yml`.

## When something fails

| What you see | Why, and what to do |
|---|---|
| The token step fails: the permissions requested are not granted | The App has a new permission the organisation did not accept (step 2, *Changing a permission later*), or it is not installed on this repository |
| The token step fails with an empty client id or key | The variable or the secret is not visible to this repository (step 3: `--repos`, or the Free plan) |
| `workflow was not found`, or the run does not start | The config repository is not public, or the organisation's Actions policy does not allow it (step 1) |
| The run is skipped: "cannot push to" | Whoever labelled or commented can't push to the repository: only they or the App start a run |
| `Invalid API key` at the start of a stage, with no cost | The key expired or was deleted: make a new one and replace the secret (step 3), then `gh run rerun <run id> --failed` |
| A stage that worked fails with an empty key or `No Claude credential` | A sync put its own list of repositories back: add this one to the sync's destination (step 3) |
| `No Claude credential` | Neither `ANTHROPIC_API_KEY` nor `CLAUDE_CODE_OAUTH_TOKEN` reaches the repository |
| The review of the factory's pull request never starts | `FACTORY_APP_SLUG` is missing or is not the App's slug |
| A pull request waits for `factory/sign-off` for ever | Its caller is not on the default branch, or the pull request comes from a fork or is older than the caller: push to it, or change a label |
| `factory/sign-off` fails: "Waits for a person's approval" | The factory's pull request has no approval of its last commit: approve it, again after each push |
| `factory/sign-off` fails: "Waits for a sign-off" | The pull request changes a migration or a contract with no approved plan: review those files, then take the label `factory:sign-off` off |
| The card does not move | The project lacks one of the Status options (step 4), or the App lacks the Projects permission |
