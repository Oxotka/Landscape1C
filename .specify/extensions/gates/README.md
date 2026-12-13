# spec-gates

![spec-gates — a caliper holding a growing project to its spec](docs/assets/spec-gates.png)

[![CI](https://github.com/schwichtgit/spec-gates/actions/workflows/ci.yml/badge.svg)](https://github.com/schwichtgit/spec-gates/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Deterministic quality enforcement for [Spec Kit](https://github.com/github/spec-kit) projects.**

> **Status:** early and evolving. Verified against Spec Kit **v0.12.4**; the
> upstream extension API is still marked experimental, so pin
> `requires.speckit_version` and expect some churn.

Spec Kit is a guidance layer: templates, prompts, and checklists _ask_ the
agent to comply. spec-gates is the enforcement layer underneath it: hooks
and pipelines that _force_ compliance — the bash call is rejected, the
protected file is refused, a stop with failing checks is sent back to the agent.

Extracted from
[claude-project-foundation](https://github.com/schwichtgit/claude-project-foundation)
(now EOL), whose spec-authoring half was superseded by Spec Kit and whose
enforcement half lives on here.

## One policy, three boundaries

```text
                    .specify/gates/policy.json
                               |
        +----------------------+----------------------+
        |                      |                      |
  AGENT BOUNDARY         GIT BOUNDARY            CI BOUNDARY
  Claude Code hooks      pre-commit /            GitHub Actions /
  PreToolUse: block      commit-msg:             GitLab CI /
    protected files,     block main commits,     Jenkins:
    dangerous bash       conventional commits,
  PostToolUse:           no AI-isms
    auto-format
  Stop: refuse to end            \                    /
    with failing checks           \                  /
        \                          \                /
         +------------->  .specify/gates/verify.sh  <-----------+
                          (identical at every boundary)
```

**The parity property:** if the agent boundary passed, the git boundary
passes; if the git boundary passed, CI passes. Every boundary runs the
same `verify.sh` with the same policy, and CI runs all of it. An earlier
boundary runs less only where the policy says so, and names what it skipped
(constitution, Principle III). The git boundary checks the working tree,
not the commit, so its half holds when the working tree matches what is
committed; the pre-commit hook refuses a commit of a file that also has
unstaged changes, and warns when other tracked changes are left out of
the commit or untracked files exist. One difference is by design: a
linter the policy enables but that is not installed is skipped at the
agent boundary and fails at git and ci. `tests/test-parity.sh` asserts it: with
nothing declared, identical results at every boundary, and no boundary
re-implements the gate.
A fourth, server-side boundary (branch protection requiring the CI check) is
available via `/speckit.gates.ci github --protect`.

**Your own checks, as gates.** Lint, type checks, tests with a coverage
floor or a manifest validator join the built-in checks as named gates in
the policy, each reported on its own and run under a time limit. A slow
one can stay out of the Stop hook; CI still runs it, and the parity gate
proves it did:

```json
"verify-quality": {
  "orchestrator": "none",
  "severity": "error",
  "gates": {
    "lint": { "command": "npm run -s lint" },
    "test": { "command": "npm test -- --coverage", "timeout_s": 1200 },
    "build": { "command": "npm run -s build", "skip_at": ["agent"] }
  }
}
```

`skip_at` takes `agent` and `git`, never `ci`. Gate commands run from the
project root without git's per-repository variables (`GIT_DIR`,
`GIT_INDEX_FILE` and the rest), so one that builds a throwaway repository
cannot touch this one, even from a linked worktree. To read the files a
commit holds, use the index `verify.sh` names:
`GIT_INDEX_FILE="$GATES_GIT_INDEX_FILE" git diff --cached --name-only`.
That holds for every command that reads the index, not only
`git diff --cached`: `git ls-files`, `git ls-files -s`, `git write-tree`
and `git grep --cached` read the repository's own index without it, and
under `git commit -a` or `git commit <paths>` that is not the commit's.
Details in [How it works](docs/how-it-works.md#one-entrypoint).

**When a gate fails.** Its report line names the first and last line of
its output, and its full output is kept in
`.specify/gates/output/<gate>.log` (ignored by git). At the `ci`
boundary the job log shows it too, collapsed on GitHub Actions and
GitLab CI, where the forge masks secrets; output that looks like it
holds a secret is withheld and the report says which rule matched.
`GATES_VERBOSE=1` streams every gate's output as it runs. The templates
upload no artifact, because a file is never masked; How it works shows a
restricted opt-in.

**Don't repeat what the run already proved.** `spec.cover` names a
protected project script that may vouch for an accept block at the agent
and git boundaries ("covered: the test gate passed this package"); the
block is then not run and is named as covered in every report. CI never
asks it, the parity gate fails CI if anything was covered there, and a
canary proves it. `GATES_TIMELINE` and `GATES_PROGRESS` write a line as
each gate and block runs, for CI log sections and a live terminal view;
a commit from a terminal shows them automatically. Details in
[How it works](docs/how-it-works.md#spec-conformance-acceptance-criteria-as-executable-gates).

One gate run holds a working tree at a time (`.specify/gates/.lock`): a
Stop-hook run that finds a commit's run in progress skips and lets the
session end, while a git or CI run waits for the other one, up to
`GATES_LOCK_WAIT_S` seconds (default 600). Details in
[How it works](docs/how-it-works.md#one-entrypoint).

## Provable enforcement

Enforcement that can silently stop enforcing is worse than none — you
still believe you are covered. Three mechanisms make the gate
self-evidencing:

- **Attestations** — every `verify.sh` run appends one record to
  `.specify/gates/attestations.jsonl` (capped, gitignored) and embeds it
  in `--json`: the policy's SHA-256, and per gate the resolved binary,
  detected version, lockfile pin, candidate vs checked file counts,
  result, and duration. Evidence, never file contents.
- **Canaries** — `canary.sh` plants 20 known violations in disposable
  sandboxes (dirty and lint-failing files, dangerous tool calls with and
  without jq, staged secrets, undeclared protected changes, branding,
  failing accept blocks, a tampered effective policy, and more) and requires
  the real gate or hook to reject each one. An accepted probe fails the
  suite naming the broken gate; CI runs it on every build. On demand:
  `bash .specify/gates/canary.sh` (or `doctor.sh --canary`). The full list
  is in [How it works](docs/how-it-works.md#evidence-canaries-and-verified-parity).
- **Verified parity** — a synthetic `parity` gate compares each tool's
  resolved version against its lockfile pin on every run, at every
  boundary. Drift fails the boundary with
  `parity -- prettier: resolved 3.5.3, pinned 3.9.4 (run npm ci)`, or,
  when `node_modules` was installed from another lockfile (after a branch
  switch), `(node_modules was installed from another lockfile; run npm ci)`;
  tune it with `attestation.parity` (`error | warning | off`). `doctor`
  additionally fails on the no-op signature: a gate that passed while
  checking zero of its candidate files.

The optional policy section, with its defaults:

```json
"attestation": { "enabled": true, "max_records": 200, "parity": "error" }
```

## Spec conformance

A spec's acceptance criteria are usually prose — checked by hand, if at
all. The `spec` gate makes them executable: fence a shell snippet as
` ```accept ` under any task in `specs/<feature>/tasks.md` and it becomes
a criterion the gate can run (exit 0 = the criterion holds):

````markdown
- [x] T042 Ship the exporter

  ```accept
  # verifies: SC-003
  bash tests/test-exporter.sh
  ```
````

The full grammar lives in
[`specs/002-spec-conformance-gate/contracts/accept-block.md`](specs/002-spec-conformance-gate/contracts/accept-block.md).
Malformed blocks (unterminated fence, no commands, no preceding task) fail
the gate naming `tasks.md:<line>` — an unreadable criterion is never
silently skipped.

Every line of a block counts: blocks run under `bash -eo pipefail`, so a
failing command or pipeline stage anywhere fails the criterion, not just
the last line. A `!`-negated command never trips errexit, so a `!` line
followed by more commands is a parse error; write `test -z "$(...)"`,
`if ...; then exit 1; fi`, or `! cmd || exit 1` instead (a `!` on the last
line is fine). For the same reason a pipe into `grep -q` or `head` can
fail a block that holds: the reader exits at its first match, the writer
dies of SIGPIPE, and the block fails with
`exit 141 (SIGPIPE: a pipe reader exited early under pipefail)`, more
often the more the writer prints after the match. Capture the output
first: `out="$(cmd 2>&1)"; grep -qE 'pattern' <<<"$out"`. doctor
recommends that form for every such pipe it finds.

Enforcement follows the feature's own completion claim, read from
`spec.md`:

- **In progress** (any `**Status**:` other than `Complete`, including
  `Done` or `Implemented`) — blocks are parsed on every run and executed
  only on demand: `verify.sh --accept <feature|all>` runs them
  informationally, never changing the exit code. One line counts these
  features (`spec: 88 informational, 2 enforced -- ...`);
  `GATES_SPEC_VERBOSE=1` lists each with its Status, and `--json` carries
  them all. `Complete` is the only completion token, and no setting
  changes that.
- **`**Status**: Complete`** — the claim is enforced. Any unchecked
  `- [ ]` task or failing accept block fails the run, naming the feature,
  the task or criterion, and the cause (exit code,
  `used more than <N>s of CPU time`,
  or a mutation — blocks are read-only by contract and never
  auto-reverted). `spec.timeout_s` counts CPU seconds, so a loaded machine
  does not fail a correct block; one with no result at the wall-clock
  hang guard is stopped and reported `inconclusive`, which lets the agent
  stop with a warning and is refused, as not passed, at commit and in
  CI. The read-only check covers the working tree, git
  config and hooks, `HEAD` and refs, and gitignored files; work in a
  sibling worktree does not count. Ignored files are part of it because
  a block that builds into `dist/` makes its result depend on what an
  earlier run left there. The gate cannot tell a block's write to an
  ignored file from another process's, so at the agent boundary such a
  change does not fail the criterion: the run reports the paths once,
  as a `[warn] spec` line. At commit and in CI it fails as a mutation.
  A block that leaves a process running
  fails too. Outside a git work tree blocks fail closed. What the check
  covers, and its limits, is in
  [How it works](docs/how-it-works.md#spec-conformance-acceptance-criteria-as-executable-gates).
  Enforced blocks run at every boundary (each agent Stop, each commit
  and CI), so check their runtime and network needs before you set
  `Complete`.

Results land in the attestation record (a `spec` gate entry plus per-run
counts and per-feature outcomes), a `spec` canary proves the gate still
blocks, and `doctor` reports discovery — including a nudge when every
task is checked but the Status flip is missing. The optional policy
section, with its defaults:

```json
"spec": { "enabled": true, "severity": "error", "include": ["*"], "exclude": [], "timeout_s": 30, "snapshot_exclude": [] }
```

`snapshot_exclude` takes path globs of untracked or gitignored files the
read-only check skips, for a cache another process writes while blocks
run; `cache/` covers the directory and everything under it, and a pattern
of only `*`, `?` and `/` (which would match every path) makes the policy
invalid. Editor temporary files (`*.swp`, `*.swo`, `*~`, `.#*`, `#*#`,
vim's `4913`) and a Claude Code memory plugin's state
(`.claude/mind.*` and its temporary files `.claude/.mind.*`) are skipped
without it, at any depth; other files
under `.claude/` stay checked. Ignoring a file in
`.gitignore` does not exempt it, since ignored files are checked too:
for another process's files, list them in `snapshot_exclude` (for
example `["**/*.tmp"]`); the warning at the agent boundary and the
failure at commit and in CI both name the paths to list. Writes inside nested repositories and worktrees (a directory
with its own `.git`, such as agents' worktrees under `.claude/worktrees/`)
are skipped without it.

## Policy as a versioned contract

An organization runs one baseline policy across a fleet of repos by
declaring, in each repo's `policy.json`:

```json
"extends": { "source": "https://github.com/acme/policy-baseline", "version": "v2.3.0" }
```

`/speckit.gates.sync` fetches that version once, pins it (version +
SHA-256 digest), commits a snapshot, and materializes the **effective
policy** — baseline with the local file applied as an overlay — which is
what every boundary then enforces. Gate runs never touch the network: a
synthetic `contract` gate proves offline, on every run, that the snapshot
matches the pin and the effective policy matches recomputation. Editing
any artifact by hand blocks the next run naming what drifted.

Drift is reviewable in both directions:

- **Overlays may deviate — transparently.** The local `policy.json` is
  a partial policy: it may hold only `extends`, set just the fields a
  hook changes, or remove a baseline hook with `null`. A repo can weaken a
  baseline rule (disable, lower a severity, narrow its scope, turn off a
  `git` protection, remove a hook), but every weakening
  is a named, attested deviation: `contract: deviation (weakened):
hooks.shellcheck.severity: baseline "error" -> overlay "warning"`.
  Deviations never change the exit code; they change what the org can see.
- **Updates arrive as changes, not surprises.** `sync --update` moves the
  pin to a newer baseline version on its own `gates/baseline-<v>` branch
  with the classified enforcement delta in the commit body (weakened,
  strengthened and changed rules, added and removed hooks); enforcement
  follows only when it merges. The delta names paths and never quotes
  policy values: a list change reads `git.ai_branding.terms: 2 added,
1 removed`, a text value `value changed`, so a new branding term or a
  word the message rules forbid cannot make the repo refuse its own
  update. Should the message still trip those rules (a hook named after
  a branding term), it falls back to counts only. That branch moves
  `extends.version` in `policy.json` with the pin, so it passes its own
  gates, and its commit carries the `Protected-Change` trailers with
  you, the person running the update, as `Approved-By`: your git
  committer name, or the local part of your committer email when the
  message rules refuse the name, else a fixed
  `the committer of this commit`. If a hook refuses the commit, the
  branch is removed so a retry starts clean.
- **Deviations can go home.** `/speckit.gates.propose` packages the
  deviation inventory as a change request against the baseline source —
  origin, pinned version, classification, and your rationale included.

The three artifacts (`baseline.json`, `baseline.lock.json`,
`policy.effective.json`) are committed contract state (formats:
[`specs/003-policy-contract/contracts/artifact-layout.md`](specs/003-policy-contract/contracts/artifact-layout.md));
`policy.json` stays the only file you edit. The artifacts are built-in
protected files: only `sync` writes them, and the commit that adds a
sync needs a `Protected-Change: <path>` trailer for each artifact it
changes plus `Approved-By: <name>`. Repos without an `extends`
declaration are completely unaffected.

With `git.protected_change_trailer` set to `false`, `pre-commit`
refuses protected files outright, except for a commit shaped exactly
like the one `sync --update` makes (see
[How it works](docs/how-it-works.md#2-the-git-boundary)).

## Constitution as an enforceable contract

A constitution states the principles a project holds itself to — but a
principle that says "we never commit to main" and a git boundary that lets
you are a lie the document tells. `/speckit.gates.constitution` runs a guided
session that closes that gap:

1. **Interview → profile.** A short interview (project type, postures) filters
   a bundled corpus of ~30 provenance-carrying principles so a docs project is
   never shown infra rules.
2. **Pick and annotate.** You accept, adapt, or decline candidates and add
   your own. Every principle you keep carries an explicit **surface** — the
   boundary that enforces it (`policy`, `agent-hook`, `git-hook`, `ci`,
   `accept`, `scanner`, or `prose` for the ones no gate can check). The
   session writes a byte-deterministic draft with one invisible
   `<!-- gates:enforce … -->` marker per principle, then hands off to the core
   `/speckit-constitution` command for versioning.
3. **Align.** `constitution.sh align` computes, per annotated principle,
   whether its surface is actually wired here (`active` / `missing` /
   `pending-boundary`) and proposes a concrete change for each gap — policy
   changes targeting the overlay so a live 003 contract picks them up. A
   `policy` ref is a dotted path (`hooks.markdownlint.severity`, or the
   short `markdownlint.severity`); a `ci` principle counts only when a
   pipeline runs `verify.sh --boundary ci` in a step doctor can prove runs
   and fails the pipeline, and runs the step its ref names. You apply them one at a time, with approval; declining leaves the repo
   byte-identical.
4. **Prove, permanently.** `doctor` and `constitution.sh check` report every
   principle's status on every run. An annotated-but-unwired principle, or a
   malformed marker, is a **gap** that fails at fixed severity — the same
   fail-closed doctrine the rest of the gate uses. This repo dogfoods it: all
   five of its own principles report enforced.

The corpus uses the [spec-kit-charter](https://github.com/Fyloss/spec-kit-charter)
registry layout, so charter reads each fragment's body while spec-gates reads
its enforcement frontmatter — one registry, two consumers.

## Requirements

- **jq** and **git**: the hooks, `verify.sh` and `pr-check.sh` require
  them; `verify.sh` and `pr-check.sh` refuse to run without either, so
  `pre-commit` refuses commits and the CI job fails. Without jq, the file
  and command hooks fall back to a raw mode that keeps every built-in
  block rule, still checks `policy.json`, the constitution and the
  project's rules, and asks you about anything it can't check; the PR
  hook refuses PR commands. The Stop hook is the one exception, on
  purpose: when `verify.sh` cannot run it lets the session end and says
  why, so a missing tool never locks the agent in. Until jq is installed,
  the quality gate holds at the git and CI boundaries only.
- **python3** with the `json` module: the PR hook parses commands with it
  and refuses every PR command without it. The message rules' emoji check
  needs python3 or perl. `doctor` fails when either is missing.
- **Standard POSIX tools** (`awk`, `sed`, `grep`, `cmp`, `mkfifo`,
  `sha256sum` or `shasum`): `project.sh` refuses to run without `cmp` and
  a SHA-256 tool, the contract gate cannot verify its pin without a
  SHA-256 tool, and `doctor` fails when either is missing. The wall-clock
  limits of accept blocks, project gates and `hooks.local.d` rules wait on a
  FIFO: without `mkfifo` such a block, gate or rule fails, naming it.
- **Node** with the linters your policy uses (default: **prettier**,
  **markdownlint-cli2**). Pin them in `package.json` so local and CI agree.
  A linter the policy enables but the host lacks fails its gate at the
  git and ci boundaries, naming the install step where the project's
  files give one (`install it: npm ci`): a check the policy requires did
  not run. At the agent boundary the gate is reported `[skipped]` and the
  session can end, since a missing tool never locks the agent in.
  `doctor` and the canary suite fail on it too. A new clone or worktree
  has no `node_modules`: install there (`npm ci`) before its first
  commit.
- **shellcheck** if you lint shell. Its findings change between releases
  (0.9.0 reports SC2015 where 0.11.0 does not), so declare the version in
  `mise.toml` (`[tools]` `shellcheck = "0.11.0"`, or the version
  `mise.lock` locks) or `.tool-versions` (`shellcheck 0.11.0`) and install
  that one everywhere — the parity gate reads it and fails any boundary
  that drifts, or two sources that pin different versions. The CI
  templates install exactly that version, checksum-verified, with
  `bash .specify/gates/install-shellcheck.sh` (Linux and macOS, x86_64
  and aarch64); for a version spec-gates ships no checksums for, run it
  with `--update` and commit `.specify/gates/shellcheck.local.sha256`.
  `--update` reads GitHub's asset digests, which shellcheck releases carry
  only from v0.11.0 on; for an older version, add the checksums to that
  file by hand, from assets you verified another way. A runner that
  reaches GitHub only through a mirror sets `GATES_SHELLCHECK_BASE_URL`
  (the release download base, `<base>/v<version>/<asset>`) and, for
  `--update`, `GATES_SHELLCHECK_API_URL` (the release API base); the
  pinned checksum is still verified.
- **Claude Code** for the agent boundary. The git and CI boundaries are
  agent-agnostic.

## Install

```bash
specify extension add gates --from https://github.com/schwichtgit/spec-gates/releases/latest/download/gates.zip
```

That URL always resolves to the newest release. To pin a specific
version instead (recommended for fleets), use the versioned asset from
the [releases page](https://github.com/schwichtgit/spec-gates/releases),
e.g. `releases/download/vX.Y.Z/gates-X.Y.Z.zip`. Either way the URL must
point at a release **asset** (the zip holds a `gates/` directory with
`extension.yml` inside it). The repository's source archive does not
install, because the manifest lives in `extension/` inside this repo.
Don't install with `specify extension add --dev`: it is for developing
spec-gates itself. It renders the `/speckit.gates.*` skills as symlinks
into `.specify/extensions/gates/.specify-dev/`, which exists only on that
machine, so in any other clone or CI checkout the commands do not load.
`/speckit.gates.doctor` fails on such symlinks.
Spec Kit's community catalog is discovery-only (`install_allowed: false`),
so `--from <url>` is the install path even after `gates` is listed there;
catalog listing buys discoverability, not a bare `specify extension add gates`.

`specify extension add` registers the `/speckit.gates.*` commands at
install time, for the agent integration chosen at `specify init` (for
Claude Code, as skills in `.claude/skills/speckit-gates-*/`). Nothing is
enforced until the runtime is projected; until then the install is
dormant, and `bash .specify/extensions/gates/runtime/doctor.sh
--installed-only` checks it.

Then, in Claude Code:

```text
/speckit.gates.init        # infer policy, project runtime, wire hooks, self-test
/speckit.gates.ci github   # project the CI boundary (github | gitlab | jenkins)
```

Commit the adoption on a branch. Its first commit stages
`.specify/gates/policy.json`, a protected file, so end the message with
`Protected-Change: .specify/gates/policy.json` and `Approved-By: <name>`
(see [Commit and PR message rules](#commit-and-pr-message-rules)).

From that point the normal Spec Kit loop is unchanged —
`/speckit.specify → clarify → plan → tasks → implement` — but during
`implement` every edit is auto-formatted, protected files and dangerous
bash are refused with actionable messages, and a stop with red checks is
sent back to the agent with the failure list. After `implement`, the extension's `after_implement`
hook offers a gate run before you move to commit/PR.

## Upgrade

There is one upgrade path. It verifies the release before anything is
installed and ends with a single reviewable projection step.

```bash
V=X.Y.Z   # the release to install
U=https://github.com/schwichtgit/spec-gates/releases/download/v$V
D="$(mktemp -d)"   # downloads stay out of the project tree
cp -R .specify/gates "$D/gates-backup"   # 1. back up

# 2. Download and verify the release; stop if a check fails (no cosign on
#    this machine? see "No cosign" below).
(cd "$D" && curl -fsSLO "$U/gates-$V.zip" -O "$U/gates-$V.zip.sha256" -O "$U/gates-$V.zip.sigstore.json" -O "$U/SHA256SUMS" \
  && sha256sum -c "gates-$V.zip.sha256")   # behind Artifactory: sha256sum -c --ignore-missing SHA256SUMS
cosign verify-blob --bundle "$D/gates-$V.zip.sigstore.json" \
  --certificate-identity-regexp '^https://github.com/schwichtgit/spec-gates/.github/workflows/release.yml@' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com "$D/gates-$V.zip"

# 3. Swap the installed extension (policy.json stays). Run these as two
#    commands: read the remove output first, and run add only if it
#    reports the extension removed without an error. add asks to confirm
#    the URL source; in a script or an agent session, answer it with
#    `yes | specify extension add ...` (unanswered, it aborts with exit 1).
specify extension remove gates --keep-config --force
specify extension add gates --from "$U/gates-$V.zip"

# 4. Confirm the installed files are the verified zip.
unzip -q "$D/gates-$V.zip" -d "$D/verified" && diff -r "$D/verified/gates" .specify/extensions/gates

# 5. Project: review the plan, then run it once.
bash .specify/extensions/gates/runtime/project.sh --dry-run
bash .specify/extensions/gates/runtime/project.sh
```

`specify extension add --from` checks neither the checksum nor the
signature, and it downloads the zip itself, so steps 2 and 4 are what tie
the installed files to a verified release. Step 3 is two commands, not
one transaction, so do not chain them: check that `remove` succeeded
before running `add`. If the `add` fails, the projected runtime keeps working,
and `bash .specify/gates/project.sh --check` prints the command that
finishes the upgrade. A runtime projected by 0.3.x has no
`.specify/gates/project.sh`; there, re-run the `specify extension add`
command, then step 5. Scripts that run `verify.sh` without `--boundary`
still work, with a deprecation warning; step 5 and doctor name them, so
add `--boundary agent|git|ci` to each.

`add` asks "Continue with installation? [y/N]" for a URL source. Run
without a terminal (a script, an agent session), it reads no answer,
prints "Aborted." and exits 1; pipe `yes` into it there.

`add` renders the `speckit-gates-*` skills in the older format
(`metadata.source: gates:commands/...`, an empty `registered_skills`):
Spec Kit CLI 1.2.3 through 1.3.0 do so. Run
`specify integration upgrade` after the `add`, without `--force` first:
the plain run renders them in the current one
(`metadata.source: extension:gates`) and keeps a managed file you
customized. Add `--force` only when the old format remains after it;
`--force` overwrites customized managed files, so re-apply any
deliberate edits to them afterwards. Spec Kit CLI 1.4.4 and later exit
non-zero when no integration is installed, so a script that runs the
command unconditionally fails there. That command re-renders the whole
Spec Kit scaffold to the CLI's version too, not only the gates skills:
scripts such as `create-new-feature.sh` and `setup-plan.sh`, the
manifests and init options, and `.specify/.gitignore` (#328). Review its
diff, and commit it on its own, apart from the gates upgrade, so a
Spec Kit change is never hidden in a gates one.

**Branches still on 0.3.x, and rolling back.** The git hook stubs in
`.git/hooks` are shared by every branch and worktree of the clone, and
each runs the checked-out branch's projected hook. So `project.sh` run
in one worktree installs the new stubs for every worktree of the
repository, the main checkout included (with no hook manager; a manager
keeps its own entries). The stub stays compatible with older runtimes:
it only dispatches to the hook the checked-out branch projected, and a
worktree still on an earlier release keeps running that release's
hooks. The `pre-merge-commit`
stub step 5 adds runs a 0.3.x branch's `pre-commit` hook for merge
commits, and does nothing on a branch with no gates runtime. Rolling back
to 0.3.x (reinstalling that release and restoring `.specify/gates` from
the step 1 backup) also means removing that stub:
`rm "$(git rev-parse --git-path hooks)/pre-merge-commit"`. Under husky,
lefthook or the pre-commit framework, the `pre-merge-commit` entry lives
in that tool's configuration instead (`.husky/pre-merge-commit`, a
`pre-merge-commit:` block in `lefthook.yml`, or a `.pre-commit-config.yaml`
item with that stage) and calls `.specify/gates/hooks/pre-merge-commit`,
which a 0.3.x runtime lacks, so merge commits fail until you remove that
entry too; the hook the tool generated for it then runs nothing, or
remove it with the same `rm`.

**No cosign on this machine** (a locked-down workstation, say): the
checksum check is still required, and the signature can be checked
elsewhere. Run the `cosign verify-blob` command on any machine that has
cosign (a CI job or another workstation), note the zip's
`sha256sum` there, and on this machine confirm that
`sha256sum "$D/gates-$V.zip"` prints the same value. That gives the same
assurance as running cosign locally. Skipping the signature entirely is
a deliberate choice for the maintainer to make, never a default: the
`.sha256` file and `SHA256SUMS` come from the same release page as the
zip, so they prove the download arrived intact, not who published it.

`project.sh` never writes `.specify/gates/policy.json`. It records a hash
of every file it projects in `.specify/gates/.projected.sha256` (commit
it with the upgrade), so a file you changed locally is reported (exit 3)
instead of overwritten: re-run with `--keep-local <path>` (held in
`.specify/gates/.upgrade-holds` from then on) or `--take-upstream <path>`,
which also releases a hold. A deleted file cannot be held. A 0.3.x
projection has no such record; there only files that differ from every
0.3.x release stop the run. `project.sh` ends by running the canary suite
and fails if any gate no longer blocks. In a new clone or linked worktree,
install the project's toolchain first (`npm ci`, `uv sync`): without a
linter the policy enables the suite fails, and `project.sh` names the
install step. The projected copy,
`.specify/gates/project.sh`, takes the same options and hands them to the
installed copy once the install is complete.

Between upgrades, `/speckit.gates.doctor` reports the same state: local
edits that are not held, stale holds, and CI pipelines missing a template
step (`gates`, `canary`, `pr`). A `ci:<step>` line in `.upgrade-holds`
records a deliberate omission and is reported as a `[rec]` naming the
check CI gives up; for `pr`, `project.sh` prints the step to add on its
own. A project-owned gates job that calls `.specify/gates/pr-check.sh`
directly counts as the `pr` step, but it does not get base-branch
judging: the merge request's own copy of the runtime judges it, so a
change to the message rules or the secret scan passes its own check.
Only the template's `pr` step extracts the base revision's runtime and
runs it through `GATES_RUNTIME_DIR`; copy that step. Doctor prints a
`[rec]` for a `pr` step without it. The gates step counts only when
doctor can prove it runs and fails the pipeline:
`bash .specify/gates/verify.sh --boundary ci` as a whole command on a
push or pull request trigger. The full rules are in
[How it works](docs/how-it-works.md#local-edits-survive-upgrades).
`/speckit.gates.upgrade` walks through the same steps in Claude Code.

## Project rules that survive upgrades

Upgrades replace every projected file, so project-specific hardening goes
in `.specify/gates/hooks.local.d/<hook>/*.sh`, which projection, upgrades
and the manifest never touch. `<hook>` is `protect-files`,
`validate-bash`, `validate-pr`, `pre-commit` (which also runs for merge
commits), or `commit-msg`. Each rule
runs after the shipped checks, so it can add a refusal but never remove
one. It reads the tool call JSON on stdin (agent hooks) or gets the hook's
arguments (`commit-msg` gets the message file as `$1`). Exit 0 allows;
any other exit refuses, with the rule's stderr as the message. A rule that
cannot be read (including a dangling symlink) refuses. One still running
after 10 seconds (`GATES_LOCAL_TIMEOUT`, a whole number above 0; any other
value refuses) is stopped with every process in its process group, and
that is inconclusive, not a refusal, since on a loaded machine the time
says nothing about the rule: the agent hooks ask, naming the rule and
`no result after <N>s`, and `pre-commit` and `commit-msg` refuse the
commit as not passed, with `INCONCLUSIVE:` in place of `BLOCKED:`. The
later rules still run, and a refusal from one of them wins. A rule that exits but leaves a process running refuses too, and the
process is stopped; a child that leaves the group (`setsid`) is out of
reach. A child the rule killed without waiting gets the rest of the
limit to exit, so only one still running at the limit refuses.

The rules are the project's, not the agent's: the agent cannot write or
delete them (Write/Edit is refused, and a Bash command that appears to
modify them asks you first), and a commit that adds, changes or removes
one needs `Protected-Change: <path>` and `Approved-By: <name>` trailers,
checked again in CI by `pr-check.sh`. The same Bash check covers
`policy.json`, the constitution, the policy-contract artifacts and every
`protected_files.extra` entry. The Bash checks are best-effort heuristics: they
recognise common spellings, block on certainty and ask on uncertainty,
but cannot parse every shell form, so the git hooks and CI remain the
enforcement backstop.

```bash
# .specify/gates/hooks.local.d/validate-bash/10-no-vendor-edits.sh
if grep -q 'vendor/'; then echo "vendor/ is generated; run make vendor" >&2; exit 1; fi
```

Settings in `.specify/gates/policy.json` cover the most common cases:

- `git.block_bulk_staging: true` refuses `git add` and `git stage` forms
  that can sweep an untracked directory into a commit: `-A`, `--all`,
  `.`, `:/` and other pathspec magic, globs, `"$PWD"`, `~` and directory
  arguments, and more (the full list is in
  [How it works](docs/how-it-works.md#1-the-agent-boundary)); an argument
  the check cannot resolve (`"$f"`) asks. Explicit files, `-p`, and the
  forms that stage only tracked changes (`git add -u`, `--renormalize`,
  `git commit -a`) stay allowed. The git boundary cannot tell how files
  were staged, so this is an agent-boundary rule.
- Every force push is refused, and the refusal names what to do instead:
  a normal push, a new branch, or the forge's rebase (GitLab:
  `PUT /projects/:id/merge_requests/:iid/rebase`). With
  `git.allow_force_with_lease_on_branches: true` the agent may run
  `git push --force-with-lease <remote> <branch>`, that form only, to a
  branch other than `main`, `master` and the remote's default branch
  (`refs/remotes/<remote>/HEAD`, which must be known). `--force`, `-f`,
  `+ref`, `--mirror` and `--all` stay refused. The key weakens
  enforcement, so under a policy contract turning it on is a weakening
  deviation.
- The file hook blocks only on strong evidence: `.env` files, keys and
  certificates (`*.pem`, `*.key`, `*.p12`, `*.jks`, `*.keystore`, …),
  exact credential file names (`credentials.json`, `.netrc`, `.pypirc`,
  cloud service-account files), sensitive directories, lock files, and
  `protected_files.extra`. A file whose name merely contains a word like
  `secret` or `token` (`test_no_secret_leak.py`) gets an "ask" instead,
  so you confirm the edit. So does the constitution: `/speckit-constitution`
  and `/speckit.gates.constitution` write it as one of their steps, and
  you approve that write once.

## Coexisting with other hook managers

When husky, lefthook or the pre-commit framework owns the git hooks,
gates adds its entry to that tool's own configuration, never to the files
the tool generates (the next install would silently drop it).
`project.sh` prints the entry; `--wire-manager` appends it where the result
is certainly still valid. Any other owner gets the call-through line to
add. Where each entry goes:
[How it works, "Other hook managers"](docs/how-it-works.md#the-three-boundary-model).

A hook gates installs itself (the stub) is always run with a probe
signal, because only gates code executes there. A hook another tool owns
is checked statically, since running it would run that tool's steps too
(husky's default is `npm test`): doctor looks for the gates call-through
where that tool runs it for that hook, in a form whose failure refuses the
commit, and fails a manager config that calls gates while git runs no hook
for it (its install command never ran). `doctor --probe-git` runs the full
chain when you want proof that a gates refusal reaches git. `pre-commit
install` after projection moves the stub to `.git/hooks/<hook>.legacy`
and keeps running it; `pre-commit install -f` deletes it. The exact rules
and the install orders are in
[How it works](docs/how-it-works.md#the-three-boundary-model).

## Commit and PR message rules

`commit-msg` and the PR checks (the agent's PR hook and `pr-check.sh` in
CI) apply the same rules, from `lib/message.sh`:

- A Conventional Commits subject, at most 72 characters
  (`git.conventional_commits`).
- No AI-isms and no self-referential phrasing (`git.forbid_ai_isms`), no
  emoji anywhere in the message, subject or body (comment lines and the
  `git commit -v` diff below the scissors line are not part of it).
- No AI branding: the terms in `git.ai_branding.terms` (default
  `Anthropic`, `GPT`, `OpenAI`, `Copilot`), and a standalone `Claude`.
  A term inside a lowercase kebab-case identifier (`openai-completions`)
  is allowed; `GPT-4` and `OpenAI-compatible` are not. `Claude Code`,
  `CLAUDE.md`, `.claude/` paths and `claude-*` identifiers are allowed.
  Both checks judge prose: a term or `claude` in an inline code span
  (`` `specify integration upgrade claude` ``), in a fenced code block
  that is closed, or in the target of an inline link
  (`[notes](https://example.com/openai/x)`) is allowed. Link text and a
  bare URL are judged, a fence that never closes hides nothing, and an
  attribution such as "Generated by `Claude`" is refused wherever it
  stands.
- No `Co-Authored-By` trailer, whatever the policy says, and in PR text
  no "Generated with Claude Code" attribution line.

The agent's PR hook checks the text before the command runs, so it
refuses a title or body it cannot read (a variable, a command
substitution). Pass a long body as a file: `gh pr create --body-file
body.md`, or for glab, which has no file flag,
`glab mr create --description "$(cat body.md)"`. The hook reads the file
and checks it.

`git cherry-pick`, `git rebase`, `git am` and `git revert` (also with
`--continue` or `--skip`) create commits without running any commit hook,
so `pre-commit` and `commit-msg` never see them and only CI checks the
result: `pr-check.sh` scans every commit in the pull request for secrets
and forbidden files with the `pre-commit` rules, and checks
protected-change trailers and the PR text; it does not re-check each
commit message. The agent's Bash hook asks before each of them, as it
does for `--no-verify`.

**Agent attribution.** Claude Code adds a `Co-Authored-By: Claude …`
trailer to commits and a "Generated with Claude Code" line to PRs by
default, and gates refuses both. Turn them off for the project in
`.claude/settings.json`:

```json
{ "attribution": { "commit": "", "pr": "" } }
```

(`"includeCoAuthoredBy": false` is the older, deprecated form.)

**A repo that integrates a provider** (an SDK client, a model name in a
changelog) adds the phrases to `git.ai_branding.allow_phrases`. They are
removed before both branding checks, matched literally but ignoring case
like the terms, and the refusal message points there:

```json
{
  "git": {
    "ai_branding": {
      "allow_phrases": ["OpenAI API", "Anthropic SDK", "GPT-4o"]
    }
  }
}
```

`policy.json` is protected, so that change goes through a reviewed commit
with a `Protected-Change` trailer.

## Commands

| Command                       | Purpose                                                                                                                                                                                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/speckit.gates.init`         | Infer the policy, then project the runtime and wire the agent and git hooks in one `project.sh` run, and self-test                                                                                                                                                |
| `/speckit.gates.verify`       | Run the full suite on demand (also runs after `implement`)                                                                                                                                                                                                        |
| `/speckit.gates.doctor`       | Health check: tools, hooks wired and proven, versions in sync, upgrade safety (local edits, holds, CI drift), install hygiene, attestations, spec, contract and constitution state; `--installed-only` for an install with nothing projected, `--ci` for a CI job |
| `/speckit.gates.ci`           | Project CI enforcement (`github` \| `gitlab` \| `jenkins`); `--protect` requires the check + a PR on the default branch                                                                                                                                           |
| `/speckit.gates.upgrade`      | Verify a release, swap the installed extension, and re-project through `project.sh`; never touches policy.json                                                                                                                                                    |
| `/speckit.gates.sync`         | Pin + materialize the `extends` baseline; `--update` moves the pin as a reviewable branch                                                                                                                                                                         |
| `/speckit.gates.propose`      | Package this repo's policy deviations as an upstream change request against the baseline                                                                                                                                                                          |
| `/speckit.gates.constitution` | Guided session: interview to a profile, pick corpus principles, produce an enforcement-annotated constitution, and align each principle to its boundary                                                                                                           |

## Workflow-engine integration

Insert a hard gate into any Spec Kit workflow:

```yaml
- id: quality-gate
  type: shell
  run: .specify/gates/verify.sh --boundary ci --json
- id: human-review
  type: gate
  prompt: "Gates green. Approve merge preparation?"
```

A red gate pauses the run; fix and `specify workflow resume <run_id>`.

## Agent support

Git and CI boundaries work with **any** coding agent — they are plain git
hooks and CI jobs. Agent-boundary enforcement currently supports
**Claude Code** (hook system). Adapters for other harnesses are welcome
as they grow hook APIs.

## Design rules

- `policy.json` is user-owned: `init` seeds it, `upgrade` never overwrites it.
- Runtime is **projected** (copied) into the repo — enforcement survives
  extension removal and works for every collaborator who clones.
- Fail closed: a gate that cannot demonstrably block is reported broken.
- Evidence over trust: every run leaves an attestation record, canaries
  re-prove that every gate still blocks, and parity is verified per run
  rather than assumed.

## Development

```bash
npm ci              # pinned prettier + markdownlint-cli2
bash tests/run.sh   # 15 suites: parity, gate, hooks, policy, doctor, canary, attest, spec-gate, contract, constitution, package, pr-check, manifest, project, policy-infer
```

The gate runs the projected copy in `.specify/gates/`, so re-project after
editing `extension/runtime/`. The repo gates itself: CI projects the
runtime and runs `verify.sh --boundary ci`, the canary suite and the
tests on every PR. Setup, the projection steps, coverage and the
contribution checklist are in [CONTRIBUTING](CONTRIBUTING.md).

## License

[MIT](LICENSE) © Frank Schwichtenberg
