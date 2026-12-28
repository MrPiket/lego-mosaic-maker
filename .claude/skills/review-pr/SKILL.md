---
name: review-pr
description: Review a pull request of this repository, post the findings as inline comments on GitHub, then fix them on the branch, reply to and resolve each thread, and review again until the PR is clean. Use for every PR before it is handed over for merging, or when asked to review a PR. Takes a PR number; defaults to the PR of the current branch.
---

# Review a pull request

The goal is a PR the owner can merge without reading every line: every real problem found, fixed on the branch, and
recorded on the PR so the history explains itself. Read `AGENTS.md` first; its invariants are the core of the review.

Work in the repository root. `{owner}/{repo}` is `MrPiket/lego-mosaic-maker` (check with
`gh repo view --json nameWithOwner`).

## 1. Find the PR and check out its branch

```bash
gh pr view <number> --json number,title,body,url,headRefName,baseRefName,state,files,commits
gh pr checkout <number>
git fetch origin && git status   # the branch must match origin, with no local changes
```

With no number, use `gh pr view --json number` on the current branch. If there is no PR, stop and follow the
workflow in `AGENTS.md` to open one. Only review open PRs.

## 2. Read everything relevant

- The whole diff: `gh pr diff <number>`. On later rounds, also the diff since the last reviewed commit
  (`git diff <last-reviewed-sha>..HEAD`).
- The full files the diff touches, not just the hunks: bugs hide in the code a change interacts with.
- The existing review threads, so nothing is posted twice and open threads are not forgotten:

```bash
gh api graphql -F owner=MrPiket -F repo=lego-mosaic-maker -F number=<number> -f query='
query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      reviewThreads(first: 100) {
        nodes { id isResolved comments(first: 20) { nodes { databaseId path line body } } }
      }
    }
  }
}'
```

## 3. Verify mechanically

Run all of these and keep the output for the summary:

```bash
npm ci                 # only if package.json or package-lock.json changed
npx tsc -b
npm run lint           # compare the warning count with main: no new warnings
npm run build
```

When the PR touches the UI, the engine (`src/lib`), i18n or the server, check it in a real browser:

1. Start a throwaway server on a free port with a temporary data directory (never port 8080, never `./data`):
   `PORT=8099 DATA_DIR=$(mktemp -d) node server/index.mjs` (after `npm run build`).
2. Drive it with Playwright (`playwright-core` installed in a temporary directory outside the repo, launched with
   `chromium.launch({ channel: 'chrome' })`): upload a public-domain portrait, exercise the changed feature in both
   languages if it adds text, save a design, reopen it, open the instructions, and take screenshots.
3. Look at the screenshots. A feature is verified when you have seen it work, not when it compiles.
4. Stop the server when done.

A failing check is a blocking finding on its own.

## 4. Review against this checklist

- **Correctness**: logic errors, off-by-one, wrong conditions, unhandled states (no mask yet, mask error, no face
  found, empty inventory, every colour disabled), stale React state, effects with missing dependencies.
- **Saved designs**: old designs still open and render identically; new settings have defaults; `PALETTE` order and
  the `indices` encoding are unchanged or migrated.
- **Client/server contract**: anything saved passes `pickTrialFields`; validation stays strict.
- **Inventory**: the set mode never plans more plates than available; shortage warnings still fire.
- **i18n**: every new string in `en` and `es`, natural Spanish, US spelling in UI English, no hard-coded UI text.
- **Privacy and offline**: no runtime requests to other origins, no tracking, CSP and security headers intact,
  no secrets or personal data committed.
- **UI**: works in light and dark mode, at phone width, and in print (always light); keyboard reachable.
- **Performance**: the variants panel renders every preset on each crop change; heavy work in a render path is a bug.
- **Style**: reads like the surrounding code (comment density, naming, idioms); no dead code, no debugging leftovers.
- **Docs**: README feature table and layout updated when behaviour changes; sample images follow `AGENTS.md`.
- **Scope**: the PR does what its title and body say, and nothing unrelated.

Report only real problems you can back with a concrete failure scenario (inputs or steps and what goes wrong).
Style preferences that the surrounding code does not support are not findings. Label each finding:

- `blocking`: wrong behaviour, broken invariant, failing check. Must be fixed.
- `suggestion`: a clear improvement worth making in this PR.
- `nit`: trivial; group these and keep them few.

## 5. Post the review on GitHub

Post one review per round with every finding as an inline comment on the line it is about. A PR opened by the same
account cannot be approved or have changes requested by it, so the event is always `COMMENT`.

Write the payload to a temporary file outside the repository, then post it:

```json
{
  "commit_id": "<head sha>",
  "event": "COMMENT",
  "body": "## Review (round N)\n\nChecks: tsc ✅ · lint ✅ (no new warnings) · build ✅ · browser ✅\n\n<one-line verdict>\n\n- 2 blocking, 1 suggestion",
  "comments": [
    {
      "path": "src/lib/mosaic.ts",
      "line": 120,
      "side": "RIGHT",
      "body": "**[blocking]** <what is wrong>\n\n**Scenario:** <inputs or steps → wrong result>\n\n**Fix:** <what to change>"
    }
  ]
}
```

```bash
gh api repos/MrPiket/lego-mosaic-maker/pulls/<number>/reviews -X POST --input <payload.json>
```

An inline comment's line must be inside a diff hunk of that file. Findings about code outside the diff go in the
review body with a `file:line` reference. With no findings, post the review with the checks and "No issues found".

## 6. Resolve every finding

For each finding, on the PR branch:

1. Fix it the way the comment says (or better), matching the surrounding code. Re-run the checks it affects.
2. Commit it with a message in the repository's style that names the problem fixed. Group findings that touch the
   same code into one commit. Push.
3. Reply in the finding's thread with what changed and the commit:
   `gh api repos/MrPiket/lego-mosaic-maker/pulls/<number>/comments/<comment databaseId>/replies -X POST -f body="Fixed in <sha>: <one line>"`
4. Resolve the thread with its GraphQL `id` from step 2:
   `gh api graphql -F id=<thread id> -f query='mutation($id: ID!) { resolveReviewThread(input: { threadId: $id }) { thread { isResolved } } }'`

A suggestion or nit may be declined when it would make the PR worse or wider: reply with the reason, then resolve.
A blocking finding is never declined; if it cannot be fixed within the PR's scope, stop and ask the owner.

Threads written by the owner are instructions: address them the same way, but leave resolving to the owner unless
they asked you to.

## 7. Review again

Repeat from step 2 on the new head, reviewing the fixes and anything they could have broken. Do not re-raise
resolved findings unless the fix regressed. The PR is clean when, on the same head commit:

- every check in step 3 passes,
- the latest round found nothing blocking (and any new suggestions are handled),
- every review thread is resolved.

After five rounds without converging, stop and summarise the open problems for the owner instead of looping.

## 8. Hand over

1. Make sure the PR body still describes the change and how it was verified; edit it with `gh pr edit` if not.
2. Post a closing comment: `gh pr comment <number> --body "..."` with the rounds run, findings fixed or declined
   (with links to the threads), the final checks and the head commit reviewed.
3. Report the PR link and a short summary to the owner. Do not merge: the owner decides (`AGENTS.md`, step 6).
