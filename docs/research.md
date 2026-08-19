# WhyCI research note

Research date: 2026-08-19

## Decision

Build a small CLI that answers a narrow question before code is pushed:

> Given this workflow, event, branch, and changed-file set, should GitHub
> Actions start it, and which rule made that decision?

The opportunity is not another workflow runner. It is a deterministic
explanation layer for trigger filters.

## Pain signals

| Signal | What it shows |
| --- | --- |
| [github/docs#8926](https://github.com/github/docs/issues/8926) | Skipped workflows combined with required checks have been a recurring source of confusion. The thread collected many community reports, and the final 2025 guidance still says not to make a required workflow conditional. |
| [github/docs#32291](https://github.com/github/docs/issues/32291) | A user interpreted branch and path behavior as OR rather than AND and moved to a third-party action. The report was closed for lack of a public reproduction, so it is evidence of explainability friction—not evidence that GitHub's documented AND behavior is wrong. |
| [github/docs#44228](https://github.com/github/docs/issues/44228) | An open 2026 documentation issue asks GitHub to explain that a submodule change is represented by the top-level submodule path, after a developer needed several attempts to configure a filter. |
| [rhysd/actionlint#430](https://github.com/rhysd/actionlint/issues/430) | Users asked the leading static workflow linter to detect path globs that match no repository files. The request was closed as `not_planned` in 2026. |
| [nektos/act#454](https://github.com/nektos/act/issues/454) | The dominant local Actions runner has an open issue for not applying `on.push.paths`; maintainers confirmed the CLI still did not apply the filter in the latest substantive comment. |

These reports describe several related costs: wasted pushes while debugging,
workflows that unexpectedly skip, required checks stuck as pending, and local
tools that validate or run jobs without explaining GitHub's trigger decision.

## Official semantics used as the product contract

The implementation is based on GitHub Docs at commit
[`2fa6b17`](https://github.com/github/docs/commit/2fa6b17a7feb6051ed19f82efa02d3a54f3e9dba):

- [`triggering-a-workflow-paths1.md`](https://github.com/github/docs/blob/2fa6b17a7feb6051ed19f82efa02d3a54f3e9dba/data/reusables/actions/workflows/triggering-a-workflow-paths1.md)
  says path filters do not apply to tag pushes, ordered positive/negative path
  patterns can re-include or exclude a path, and branch plus path filters are
  combined with AND.
- [`triggering-a-workflow-paths3.md`](https://github.com/github/docs/blob/2fa6b17a7feb6051ed19f82efa02d3a54f3e9dba/data/reusables/actions/workflows/triggering-a-workflow-paths3.md)
  says `paths-ignore` skips only when every changed path is ignored.
- [`triggering-a-workflow-paths4.md`](https://github.com/github/docs/blob/2fa6b17a7feb6051ed19f82efa02d3a54f3e9dba/data/reusables/actions/workflows/triggering-a-workflow-paths4.md)
  says `paths` and `paths-ignore` cannot coexist for one event and requires a
  positive pattern when `paths` contains a negation.
- [`triggering-a-workflow-paths5.md`](https://github.com/github/docs/blob/2fa6b17a7feb6051ed19f82efa02d3a54f3e9dba/data/reusables/actions/workflows/triggering-a-workflow-paths5.md)
  defines two-dot push diffs and three-dot pull-request diffs.

There is a live documentation inconsistency that a local tool must not hide.
The [workflow syntax page](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#git-diff-comparisons)
currently says only the first 3,000 changed files may be considered, while
[Troubleshooting workflows](https://docs.github.com/en/actions/how-tos/troubleshoot-workflows)
currently says 300. WhyCI therefore reports a general GitHub-side-limit
warning instead of pretending one local hard-coded cap is authoritative.

## Adjacent tools and the remaining gap

| Tool | Good at | Why it does not close this gap |
| --- | --- | --- |
| [actionlint](https://github.com/rhysd/actionlint) | Static workflow syntax and semantic checks | It does not answer whether a concrete event, branch, and changed-file set triggers each workflow. |
| [action-validator](https://github.com/mpalmer/action-validator) | Workflow validation, including a check cited in actionlint#430 | Validation is not an event simulation with a decision trace. |
| [act](https://github.com/nektos/act) | Running Actions jobs locally | Trigger filtering is not consistently applied by its CLI, and running a job is heavier than explaining whether it starts. |
| [dorny/paths-filter](https://github.com/dorny/paths-filter) | Conditional steps/jobs after a workflow starts | It cannot explain or change whether GitHub starts the workflow itself. |

Targeted GitHub repository searches for “GitHub Actions workflow trigger
simulator,” “paths filter CLI,” and “explain GitHub Actions trigger,” plus npm
searches for the same concepts, did not find a direct maintained equivalent.
This is a scoped search result, not a claim that no private or newly published
tool exists.

## Acceptance scope

The first release must:

1. discover one workflow, a workflow directory, or `.github/workflows` by
   default;
2. parse the scalar, list, and mapping forms of `on`;
3. support `push` and `pull_request` branch filters;
4. support `paths`, ordered `!` patterns, and `paths-ignore`;
5. accept explicit changed files and calculate two-dot push or three-dot
   pull-request Git diffs;
6. emit a human decision trace and stable JSON;
7. reject contradictory or unsupported filter configurations clearly;
8. warn that GitHub-side diff limits and timeouts can diverge from a complete
   local diff;
9. be verified with official-semantics fixtures, real Git histories, a clean
   package install, and CLI smoke tests before publication.

## Non-goals for the first release

- executing jobs, expressions, matrices, or actions;
- reproducing GitHub's internal diff timeout or changed-file truncation;
- calling private GitHub APIs to predict hosted-service behavior;
- claiming exact parity for undocumented edge cases;
- submitting an upstream PR as part of this project.
