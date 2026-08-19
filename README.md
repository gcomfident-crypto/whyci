# WhyCI

WhyCI explains why a GitHub Actions workflow will—or will not—start for a
branch and a set of changed files.

GitHub Actions path filters look small in YAML, but their behavior depends on
the event, the target branch, ordered negative patterns, and the diff GitHub
constructs. WhyCI turns those rules into a local, reviewable explanation before
you push.

## Quick start

```bash
npm install
npm link

# Inspect every workflow under .github/workflows.
whyci --event push --branch main --changed-file src/index.js

# Simulate a pull request using a real three-dot Git diff.
whyci .github/workflows/ci.yml \
  --event pull_request \
  --branch main \
  --base origin/main \
  --head HEAD

# Produce machine-readable output.
whyci --event push --branch main --changed-file docs/guide.md --json
```

## What it explains

- whether the workflow subscribes to `push` or `pull_request`;
- whether `branches` or `branches-ignore` accepts the branch;
- which changed files survive `paths`, ordered `!` patterns, or
  `paths-ignore`;
- that branch and path filters must both pass;
- whether files came from explicit CLI input, a two-dot push diff, or a
  three-dot pull-request diff;
- GitHub-side limits that a local simulation cannot reproduce exactly.

WhyCI evaluates workflow triggers. It does not execute jobs, expressions, or
third-party actions. Tools such as
[actionlint](https://github.com/rhysd/actionlint) and
[act](https://github.com/nektos/act) solve those adjacent problems.

## Command reference

```text
whyci [workflow-or-directory] --event <push|pull_request> [options]

--branch <name>          Branch to test. For pull_request, this is the base branch.
--activity <type>       Pull-request activity. Defaults to synchronize.
--changed-file <path>   Changed path; repeat the option for multiple files.
--before <revision>     Push base revision. Used with --head for a two-dot diff.
--base <revision>       Pull-request base revision. Used with --head for a three-dot diff.
--head <revision>       Head revision. Defaults to HEAD when a Git diff is requested.
--repo <directory>      Repository root. Defaults to the current directory.
--json                  Emit JSON instead of the human explanation.
--help                  Show complete usage information.
```

For `push`, when no changed files or revisions are supplied, WhyCI simulates
the most recent commit with `HEAD^..HEAD`. An unborn or single-commit
repository must use `--changed-file` or explicit revisions. A `pull_request`
simulation requires `--base` unless changed files are supplied explicitly.

## Development

```bash
npm test
npm run validate
```

The validation suite includes unit tests, CLI fixtures, real temporary Git
histories, a packed clean install, and a secret scan. The underlying pain-point
research and scope decisions are in [docs/research.md](docs/research.md).

## License

MIT
