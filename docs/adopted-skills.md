# Adopted skills

Skills copied from other authors, with their licences, what was changed here, and how they are kept current.

- Some skills are adapted from public MIT-licensed skills (for example `code-nestjs` by Jeffallan, `code-swiftui` by
  Paul Hudson, `motion-design` by LottieFiles, `diagram-design` by Cathryn Lavery); each `SKILL.md` keeps its license,
  author and source in its frontmatter. Everything else is under the [MIT license](../LICENSE).
- The `aws` stack is the default skills of the [Agent Toolkit for AWS](https://github.com/aws/agent-toolkit-for-aws)
  (Amazon Web Services, Apache-2.0), copied from its repository; its [`LICENSE`](../plugins/aws/LICENSE) and
  [`NOTICE`](../plugins/aws/NOTICE) are beside them. Changed here: each `SKILL.md` records its source and gets a
  Project overrides section, and six files carry a note where a line was reworded for the content test. The copy
  comes from the repository, not from `aws configure agent-toolkit`, whose catalog may be a version ahead or behind.
- The `seo` stack is the skills of [OpenSEO](https://github.com/every-app/open-seo)'s plugin (MIT), copied from its
  repository with its [`LICENSE`](../plugins/seo/LICENSE) beside them. Changed here: each `SKILL.md` records its source
  and gets a Project overrides section, nine descriptions gain the sentence that says when to use them, and one
  example in `local-seo` is reworded for the content test.
- The opt-in `antislop` stack is four skills of [anti-slop](https://github.com/miqdadbadjuber/anti-slop) (MIT): the
  core rules, copywriting, UI and accessibility, with its [`LICENSE`](../plugins/antislop/LICENSE) beside them and
  the `LICENSE-web-quality-skills` its UI and accessibility skills carry. Changed here: each `SKILL.md` records its
  source and drops `allowed-tools`; a Project overrides section switches off the mode question, its settings file,
  the audit folder and the long Delivery Gate report, and lets the app's design system win; the contrast checker's
  MCP server is left out; three words are reworded for the content test. Not adopted: `antislop-pixel`,
  `antislop-layoutmobile`, `antislop-code` and the installer CLI.
- `mobile-app-ui-design` (in `mobile`) is [ceorkm/mobile-app-ui-design](https://github.com/ceorkm/mobile-app-ui-design)
  at `4c67a0e`. Its repository has no `LICENSE` file: only its README says MIT. Its one later commit adds a line
  that suggests installing another of the author's skills with `npx`, which this copy leaves out; changed here: the
  README's badge no longer links a `LICENSE` that isn't there.
- An adopted skill is a copy that nothing updates by itself. Ask Claude whether a skill has an update: the
  `meta-skill-updates` skill compares each copy with its source (`check.sh`, through `gh`) and merges a newer
  version in, with this config's changes kept. A copy with no source in its frontmatter is listed as `unknown`.
- `diagram-design` (in `local`) keeps its upstream `LICENSE` and `THIRD_PARTY_LICENSES.md` beside it. Its checks
  run on `python3`; its PNG preview and export also need Playwright for Python, which nothing here installs. A
  brand's colors and fonts are saved in `~/.diagram-design/profiles/`, never in the skill's folder. Every diagram
  is saved as `<docs>/<area>/<name>.html`, in the docs folder your `personal.md` names (`~/docs` when it names none).
- `flow-video` (in `local`) offers, besides a product's own tracks, the ones in the music folder your `personal.md`
  names, described by a README there. Where it names none, it has no library to offer.
