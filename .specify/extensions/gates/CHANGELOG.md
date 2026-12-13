<!-- markdownlint-configure-file { "MD024": { "siblings_only": true } } -->

# Changelog

User-visible changes to the spec-gates extension. Each release lists new
behavior, changed defaults, and anything an upgrade requires. Upgrading
never touches `.specify/gates/policy.json`. New policy keys take the
defaults stated here until you set them. Releases before 0.3.3 are
described in their [GitHub release notes](https://github.com/schwichtgit/spec-gates/releases).

## 0.7.1 — 2026-12-08

### Upgrading

- Upgrade as for 0.7.0 (README "Upgrade"): on a repository that has the
  extension, `specify extension remove gates --keep-config --force`, then
  `specify extension add`, `specify integration upgrade` without
  `--force` first, and `project.sh`. 0.7.1 changes no policy key and no
  canary count.
- If you use a global `core.hooksPath` and ran `project.sh` or
  `doctor --canary` with 0.7.0, check your global `pre-commit` hook: the
  0.7.0 canary suite could replace it with the spec-gates stub (#403).
  Restore it from your own copy; 0.7.1 never writes outside its sandboxes.

### Fixed

- **The canary suite no longer reads the user's global git config**
  (#403, found downstream). Under a global `core.hooksPath`, the
  `worktree` and `staged` canaries copied their hook over the user's own
  global `pre-commit` hook; a global `core.excludesFile` listing
  `.specify/` stopped the suite at a sandbox seed commit. The sandboxes
  now run git with `GIT_CONFIG_GLOBAL=/dev/null` and
  `GIT_CONFIG_NOSYSTEM=1`, and a canary refuses to install a hook
  outside its sandbox.
- **A gates call inside an if block counts when its refusal ends the
  hook** (#404, found downstream). A shared hook that runs gates only
  where they are installed, its call indented in an `if` block and
  followed by `|| exit $?`, was reported as not calling gates, and
  `project.sh` suggested `--wire-manager`, which would run gates
  twice. An indented call in an if block now counts when it is followed
  by `|| exit` or run with `exec`, and a hook that calls gates itself
  counts whatever its manager's configuration says.

## 0.7.0 — 2026-12-03

### Upgrading

- Upgrade as for 0.6.1 (README "Upgrade"); from 0.5.x or 0.6.x, go
  straight to 0.7.0. After `specify extension add`, run
  `specify integration upgrade` without `--force` first, and add
  `--force` only if the gates skills keep the old format (#359). No
  policy key is added or changed.
- The canary suite has 20 canaries (new: `staged`, #366).
- Workarounds that 0.7.0 makes unnecessary, to remove at your pace:
  `spec.snapshot_exclude` entries for `.claude/.mind.*` (#361) or for a
  nested `.claude/` directory (#360), and, for `ssh -i` or
  `curl --cert`/`--key` prompts, an ssh `IdentityFile` setting added only
  to avoid them (#342).
- The agent hook judges an `rm` by the path it deletes, however it is
  spelled. A relative target is resolved against the session's working
  directory and each `cd` before it in the command, so an `rm` outside
  the project, the repository the session is in and the temp
  directories is refused: `cd /var && rm -rf data` and
  `rm -rf ../../data` like `rm -rf /var/data`. `rm -rf ~/dir` and
  `rm -rf $HOME/dir`, which passed before, are refused too. An `rm`
  after a `cd` the hook cannot follow (`cd "$D" && rm -rf build`) asks.
  Put scratch work under `mktemp -d`, where deleting is allowed (#350).
- **Install the linters the policy enables before the first commit and in
  CI** (#365). A linter with `include` globs in the policy that is not installed
  used to be reported `[skipped]` and the gate passed. At the git and ci
  boundaries its gate now fails, whatever the linter's severity, and the
  failure names the install step when `package.json` lists the tool:
  `prettier is enabled in the policy but not installed`, then
  `install it: npm ci`. In a new clone or linked worktree run that step
  before committing; in CI install before the gates step. To stop running
  a linter, remove its `include` from the policy. The agent boundary still
  skips it, and a project gate's `skip_at` works as before.
- **`pre-commit` refuses a commit of a file that also has unstaged
  changes** (#366). Stage the rest (`git add`) or set it aside
  (`git stash push --keep-index`) and commit again. A partial commit of
  one file (`git add -p`, `git commit -p`) is exactly the refused case:
  stash the unstaged part first. `git commit -a` and `git commit <paths>`
  are not affected. `GATES_SKIP=1` skips the quality gate and this check
  with it.
- An accept block that writes a gitignored file is no longer refused at
  the Stop hook; the first refusal is at commit, or in CI when a
  `spec.cover` script vouches for the block at commit. The agent run
  reports the paths as a `[warn] spec` line instead. For files another
  process writes, add them to `spec.snapshot_exclude` (#362).
- **`spec.timeout_s` now counts CPU seconds** (#371). The key keeps its name,
  default and range, but an accept block's limit is enforced with
  `ulimit -t` instead of a wall clock. A block that waits or sleeps is no
  longer cut at `timeout_s` but at the hang guard (ten times the value, at
  least 300 s of wall-clock time, not configurable). The limit is per
  process, and the threads of one process share it: a multi-threaded
  block that stayed under `timeout_s` of wall-clock time can now exceed
  it in CPU time, so raise the value if a block fails with
  `used more than <N>s of CPU time`.
- **A project gate's `timeout_s` / `gate_timeout_s` stays wall-clock, but
  running out of it no longer fails the gate** (#371). The gate is stopped as
  before and reported `inconclusive`.
- **Reports gain the result `inconclusive` and the exit code `3`** (#371).
  Anything that parses `verify.sh --json` or the attestation must accept
  them: gate `status` / `result` `inconclusive`, block result
  `inconclusive`, feature outcome `enforced-inconclusive`, the counts
  `inconclusive` (`--json`, always present) and `spec.inconclusive` /
  `blocks_inconclusive` (attestation, when not zero), and exit code `3`
  (also the attestation's `exit`) for a run with no failure but an
  inconclusive gate. The text summary line ends with `inconclusive=N`
  only when N is not zero. A block over its CPU budget keeps the block
  result `timeout`; its reason now reads
  `used more than <N>s of CPU time`. A CI step that treats any non-zero
  exit as red needs no change.
- **A `hooks.local.d` rule that runs out of `GATES_LOCAL_TIMEOUT` asks at
  the agent boundary** instead of refusing; at commit it still refuses,
  with `INCONCLUSIVE:` in place of `BLOCKED:` (#372).

### Fixed

- **The test suites run where a tool on PATH is a version manager's
  shim** (#373). Tests that build a restricted PATH linked each tool
  found first on PATH; a mise, asdf, pyenv, rbenv or Volta shim fails
  outside its own environment, so 30 or more tests failed on an
  unmodified checkout. They now link the first candidate that is not a
  shim (`tests/lib/tools.sh`).

- **The agent hooks read their input when it arrives over a UNIX socket**
  (#348, found downstream). Five hooks read it with `cat /dev/stdin`, which
  fails on Linux ("No such device or address") when Claude Code passes
  the input on a socket, as seen on WSL2: `validate-bash` and
  `protect-files` asked on every call, `validate-pr` ended in a
  non-blocking error, so an unchecked PR command ran, and
  `format-changed` hid the failure behind an empty input. They now read
  with plain `cat`. An input that cannot be read asks in the three
  PreToolUse hooks; `post-edit` and `format-changed` report it and exit 1
  without formatting.
- **A push option whose text says `--force` is not a force push** (#349,
  found downstream). `validate-bash` refused
  `git push -o merge_request.description="... --force ..."` as a force
  push, and read `-f`, `+ref` and `:ref` inside a `-o` or `--push-option`
  value the same way; an attached `-o<value>` with an `f` in it was
  refused too. The value is now left out of the force-push and
  branch-deletion rules where the hook can follow the command's quoting.
  `--force`, `-f` and `+ref` beside a push option are refused as before.
- **A key path passed to ssh, scp, sftp or curl as the identity no
  longer asks** (#342). `validate-bash` asked for every command that
  named a key file, so `ssh -i <key>.pem host ...` needed an approval
  each time. A key path that is only the value of `-i` or
  `-o IdentityFile=` of `ssh`, `scp` or `sftp`, or of `--cert`, `--key`
  or `-E` of `curl`, is now left out of the question. Every other word
  is still checked (`ssh -i k.pem host cat k.pem` asks), and so is any
  form the hook cannot follow word by word. Docker commands are judged
  as before. `docs/how-it-works.md` ("Key files without a prompt") lists
  the limits and three setups that name no key at all.
- **A recursive delete through `cd` and a relative path is refused like
  the absolute one** (#350, found downstream). `validate-bash` refused
  `rm -rf /var/data` but let `cd /var && rm -rf data` and
  `rm -rf ../../data` through, and did not refuse `rm -rf ~/dir` or
  `rm -rf $HOME/dir` either. A relative `rm` target is now resolved
  against the session's working directory and each `cd` before it in the
  command, and refused outside the project, the repository the session
  is in and the temp directories; `~/` and `$HOME/` targets are refused
  like absolute ones. `cd src && rm -rf build` inside the project runs
  as before. A relative target after a `cd` the hook cannot follow
  (`cd "$D"`) now asks. `docs/how-it-works.md` ("Relative `rm` targets")
  states the limits.
- **The PR hook says why it cannot read a body file** (#354,
  found downstream). `validate-pr` reads `--body-file <path>` and
  `--description "$(cat <path>)"` before the command runs, so a file
  written earlier on the same command line, or a relative path meant
  from a `cd` in the command, was refused with only "cannot read". The
  refusal now says that the file must exist before the command runs and
  names the directory a relative path is resolved from.
- **A commit message that names a force push is not one** (#353,
  found downstream). `git commit -m "... git push --force ..."` was refused as
  a force push. The force-push rules now read the command without
  literal commit messages and `gh` bodies, as the protected-path rules
  already do. A push beside the message, and the text of a `bash -c`
  string, still count.
- **A force push inside a shell string is refused** (#351, found in
  review).
  `bash -c "git push --force"` passed: the pattern wanted a space after
  `--force`, and a git command that is the first word of a `bash -c`,
  `sh -c` or `eval` string, or quoted itself (`"git" push -f`), was not
  read at all, so `+ref`, `--mirror`, `--force-with-lease`,
  `git checkout .`, `git restore .` and `git stash clear` passed there
  too. They are now refused like the bare command, and a remote branch
  deletion in a shell string asks.
- **Abbreviated `git push` options are read as git reads them** (#352,
  found in review). git accepts a unique prefix of a long option, so
  `git push --mir origin` mirrored, `git push --del origin x` deleted a
  branch and `git push --rep -o +main` forced `main` without the hook
  noticing. A prefix is now resolved to its option (`--mirror`,
  `--delete`, `--repo`, `--push-option`, `--force-with-lease`, ...); a
  `git push` long option that is ambiguous or unknown asks.
- **`GATES_TIMELINE` and `GATES_PROGRESS` in a directory that does not
  exist yet keep their first lines** (#363, found downstream). `verify.sh` now
  creates the file's directory when the run starts. Before, the first
  append failed and the file was dropped for the run, so a timeline in a
  `reports/` directory a later gate creates came out empty. A file that
  still cannot be written is named before the first gate, not after it.
- **A job-wide `GATES_TIMELINE` no longer records the canaries' planted
  failures** (#364, found downstream). `canary.sh`, and so `doctor.sh --canary`
  and `project.sh`, unsets `GATES_TIMELINE` and `GATES_PROGRESS` for its
  own runs. `pr-check.sh` never read them.
- **A linter the policy enables but that is not installed fails at git
  and ci** (#365, found downstream). In a worktree without `node_modules`,
  `pre-commit` printed `[skipped] prettier -- prettier not installed` and
  the commit passed. See Upgrading. A custom command that calls
  `verify.sh --walk` without `--boundary` takes the boundary of the run
  it is part of.
- **A file staged in one state and changed afterwards is not committed
  past the gate** (#366, found downstream). The quality gate judges the working
  tree, so a file staged unformatted and then formatted passed
  `pre-commit` and failed the same check in CI. `pre-commit` now refuses
  when a file in the commit also has unstaged changes, names the files,
  and a new `staged` canary proves it. Gating the index itself is not
  built. See Upgrading.
- **The tree-drift warning names the paths** (#367, found downstream). Below
  `gates: warning: the gate judges the working tree, not this commit`,
  `pre-commit` lists the changed and the untracked paths, the first five
  of each, then `and N more`.
- **A failed proof in a checkout without its tool install names the
  install step** (#368, found downstream). In a new linked worktree `project.sh`
  exited 1 because the canary for a linter the policy enables found no
  `node_modules`, which read like a broken upgrade. The canary's outcome
  now ends with the step (`install it in this checkout: npm ci`), and
  `project.sh` says when the checkout has a `package.json` but no
  `node_modules` (`npm ci`) or a `uv.lock` but no `.venv` (`uv sync`).
  `doctor` names the step for a missing linter too.
- **`doctor` reports a tool on PATH that differs from the project's pin**
  (#369, found downstream). The git hooks resolve their tools from the PATH of
  the shell that commits, so a commit outside the pinned toolchain ran the
  linters on a stale node. For node and for each linter the policy
  enables, `doctor` prints a `[rec]` when the version it resolves differs
  from an exact pin (`package-lock.json`, mise, `.tool-versions`). The
  parity gate already fails a run on a linter that differs; node was
  compared nowhere.
- **`formatter-dispatch.sh --check` called directly fails on a missing
  tool at git and ci** (#370). A project gate or custom command that calls
  the check mode itself got exit 0 when the tool was not installed, so its
  gate passed without the check having run. In a gate run at the git or
  ci boundary it now exits 1 and names the install step; at the agent
  boundary, by hand, and with nothing to check it still exits 0.
- **A file that comes and goes inside an ignored directory no longer
  fails an accept block under the directory's name** (#360, found downstream).
  A directory that is ignored as a whole is one entry of the read-only
  check, and a temporary file a memory plugin created and removed in a
  nested `.claude/` moved that directory's ctime: the block failed with
  `ignored files modified: skills/x/.claude`, which no exclude for the
  file could match. The names under such a directory are now compared
  before and after the block, and each entry that was created or deleted
  is reported under its own name, where the excludes apply. A deleted
  file is named instead of its directory; a file created and removed
  again within the block is no longer reported.
- **A memory plugin's temporary files no longer fail an accept block**
  (#361, found downstream). The built-in excludes of the read-only check
  covered `.claude/mind.*` (#327) but not the temporary files the plugin
  writes through, `.claude/.mind.*` with a leading dot and a random
  suffix. `**/.claude/.mind.*` is now excluded too, at any depth; other
  files under `.claude/` stay checked.
- **Ignored files changing during the Stop hook no longer fail an
  unrelated criterion** (#362, found downstream). A tool the session left
  running, writing its gitignored state while the agent-boundary `spec`
  gate ran, failed whichever accept block was running at that moment
  with `ignored files modified`, although the block's own output
  passed. At the agent boundary a block whose only change is to ignored
  files now passes, and the run reports the paths once as a warning on
  the `spec` gate (text, `--json` and the attestation). At git, at ci
  and without `--boundary` the block still fails; the message now says
  that the block or another process wrote the files and names
  `spec.snapshot_exclude` with the path as an example entry. Tracked
  and untracked changes fail at every boundary, as before.
- **A loaded machine no longer fails a correct accept block, project gate
  or local rule** (#371, #372, found downstream). Their limits were wall-clock and
  running out of one was a failure, so a block that passes in 10 s failed
  with `timeout after 30s at load 60` when the host was busy. No verdict
  depends on elapsed time any more:
  - An accept block's `spec.timeout_s` is a CPU time budget the kernel
    enforces (`ulimit -t`); over it the criterion fails with
    `used more than <N>s of CPU time`. Wall-clock time is a hang guard
    only, and a block it stops is `inconclusive`.
  - A project gate keeps its wall-clock `timeout_s` and gets no CPU limit
    (a build daemon it starts would inherit one); a gate with no result
    by then is `inconclusive`, never failed.
  - An inconclusive run has not passed: the Stop hook lets the agent stop
    and warns, naming the gate and criterion; pre-commit refuses the
    commit and CI is red, each saying inconclusive rather than failed in
    the report, the summary line, `--json`, the timeline and the
    attestation.
  - A `hooks.local.d` rule still running at `GATES_LOCAL_TIMEOUT` is
    stopped and asks at the agent boundary; a later rule's refusal still
    wins. `pre-commit` and `commit-msg` refuse the commit and say
    inconclusive.
  - The covering script's `spec.cover.timeout_s` stays wall-clock: its
    timeout only makes the block run.
- **The order of two code spans no longer decides the message verdict**
  (#355, found downstream). The `.claude/` path rule also removed the closing
  backtick of a code span that ended in such a path, so the rest of the
  line paired its backticks wrongly: a later span fell outside any span
  and was refused as the standalone product name, while the same two
  spans in the other order passed. The path rule now stops at a backtick.
- **The AI-branding rules judge prose, not quoted code** (#356,
  found downstream). A branding term was refused inside an inline code span, a
  fenced code block and a link target, and the standalone product name
  inside a fenced block, so a description that quoted a command or linked
  a repository failed. Both checks now skip inline spans, closed fenced
  blocks and inline link targets. Link text, bare URLs and an unclosed
  fence are still judged, and an attribution ("generated with", "written
  by" and the like) is refused inside code as before. No allow phrase is
  added by default.
- **The GitLab pr step can skip the description of a bot's MR by source
  branch** (#357, found downstream). The template detects a bot by
  `GITLAB_USER_LOGIN`, so a bot that runs under a person's access token
  was not detected and its quoted release notes failed the message
  rules. The pr script has a new `bot_branches` list, empty by default:
  the description of an MR from a branch of the same project that starts
  with a listed prefix is not checked; title, commits, Protected-Change
  declarations and the secret scan still are. Set it only with a
  protected-branch rule on the prefix. To adopt it, copy the block from
  the template into your pipeline file.
- **The docs name every index-reading command for
  `GATES_GIT_INDEX_FILE`** (#359, found downstream). The README and How it
  works gave only `git diff --cached`. A project gate that runs
  `git ls-files`, `git ls-files -s`, `git write-tree` or
  `git grep --cached` needs the same `GIT_INDEX_FILE` prefix, or it reads
  the repository's index, not the commit's, under `git commit -a` and
  `git commit <paths>`. The 0.5.1 upgrade note below names them too.
- **README "Upgrade" runs `specify integration upgrade` without
  `--force` first** (#359, found downstream). A plain run renders the gates
  skills in the current format and keeps a customized managed file;
  `--force` overwrites it and is needed only when the old format remains.
  Spec Kit CLI 1.4.4 and later exit non-zero when no integration is
  installed. Doctor's advice for an old-format
  skill registration now says the same: run it plain, and add `--force`
  only if the old format remains.
- **README "Upgrade" says that `project.sh` in one worktree updates the
  hook stubs of every worktree** (#359, found downstream). The stubs live in
  the common git directory. The stub stays compatible with older
  runtimes: it runs the hook the checked-out branch projected.
- **Doctor flags a pr step that judges a pull request with its own
  runtime** (#358, found downstream). Any CI line that calls `pr-check.sh`
  counts as the `pr` step, so a project-owned gates job that runs the
  checkout's copy was reported as complete, although a pull request that
  edits the message rules or the secret scan then passes its own check.
  Doctor prints a `[rec]` when the pipelines run `pr-check.sh` and never
  set `GATES_RUNTIME_DIR`; the exit code is unchanged. README "Upgrade"
  says to copy the template's `pr` step to get base-branch judging.

## 0.6.1 — 2026-11-05

### Upgrading

- Upgrade as for 0.6.0 (README "Upgrade"); from 0.5.x or 0.4.x, go
  straight to 0.6.1. A repository already on 0.6.0 loses nothing by
  staying there: 0.6.1 changes no runtime file, only the CHANGELOG text
  the package ships.
- If a pull request upgrading to 0.6.0 failed its pr step with "SECRET:
  Possible credential assignment in .specify/extensions/gates/CHANGELOG.md",
  replace that upgrade with one to 0.6.1; do not edit the vendored file.

### Fixed

- **An upgrade from 0.5.x or 0.4.x passes the base's pr step** (found
  downstream). CI judges a pull request with the base branch's
  `pr-check.sh`, so an upgrade PR is checked by the old secret rules, and
  two examples quoted in the 0.6.0 CHANGELOG's #310 entry matched the old
  credential heuristic: every upgrade PR from 0.5.x failed its pr step.
  The entry now describes those cases in words. `tests/test-package.sh`
  scans every file the package ships with the 0.4.2 to 0.5.1 secret rules
  (`tests/fixtures/secrets-v0.5.1.sh`) as well as the current ones, so a
  shipped file that an older base would refuse fails the build.

## 0.6.0 — 2026-11-04

### Upgrading

- Upgrade as for 0.5.1 (README "Upgrade"): one `project.sh` run, then
  commit `.specify/gates/.projected.sha256` with the upgrade. After
  `specify extension add`, `specify integration upgrade --force` renders
  the gates skills in the current format; it also re-renders the Spec
  Kit scaffold, so commit that diff on its own (#328).
- `project.sh` adds `output/` to `.specify/gates/.gitignore`, so
  `project.sh --check` reports pending work until you re-project. A
  failed gate's full output is kept there; at the `ci` boundary the job
  log shows it, and output that looks like it holds a secret is
  withheld. The CI templates upload no artifact, because a file is never
  masked; How it works shows a restricted opt-in.
- The canary suite has 19 canaries (new: `worktree`).
- One new optional key, `git.allow_force_with_lease_on_branches`
  (default `false`). A 0.5.x runtime refuses a policy that sets it, and
  a policy contract classifies turning it on as weakening.
- A block or `hooks.local.d` rule that leaves a process running now
  fails at its time limit, not half a second after it exits; a child
  that is already exiting no longer fails a passing block (#294).
- The failure summary of a task, custom or project gate is
  `<first> | <last>` when the two lines differ, unless the step marks its
  failure with a `##gates-fail##` line, which still wins (#296): the
  built-in walk and `lib/formatter-dispatch.sh` mark the failing file,
  so a custom command that runs them shows that line. Scripts that match
  the summary text may need adjusting.
- doctor now fails when no gates command is registered (#311): run
  `specify integration upgrade --force`. It accepts the save-and-exit CI
  form and follows one level into a script the pipeline runs (#306).
- Workarounds that 0.6.0 makes unnecessary, to remove at your pace:
  `spec.snapshot_exclude` entries for editor swap files or
  `.claude/mind.*` (#303, #327), identifiers renamed to dodge the
  credential rule (#310), and a local edit to `lib/secrets.sh` that
  exempts quoted variable references (which `project.sh` reports as a
  local edit until you take the upstream copy).

### Added

- **A failed gate's output is kept** (#309). A failing custom command or
  project gate left one line in the log and its output was deleted. The
  full output of each gate that fails or warns now goes to
  `.specify/gates/output/<gate>.log` (ignored by git), the report names
  the file, and at the `ci` boundary the job log shows each failed gate's
  output, collapsed on GitHub Actions and GitLab CI (else its last 40
  lines), where the forge masks secrets. A file is never masked, so at
  `ci` the kept output is scanned with the pre-commit secret rules first:
  output that looks like it holds a secret is deleted and left out of
  the log, summary included, and the report names the rule. The
  templates upload no artifact; How it works shows a restricted opt-in.
  `GATES_VERBOSE=1` streams gate output to stderr as it runs. The
  attestation still carries no tool output.
- **glab descriptions from a file** (#312). glab has no
  description-file flag. validate-pr now reads
  `--description "$(cat <path>)"` and `--description "$(<path)"`, with a
  literal path, as a description file, with the rules of gh's
  `--body-file`: the file's text is checked, and a file it cannot read is
  refused. Anything else in the substitution stays refused.
- **`git.allow_force_with_lease_on_branches`** (#313, default `false`).
  When `true`, the agent may run `git push --force-with-lease <remote>
<branch>`, that form only, to branches other than `main`, `master` and
  the remote's default branch (`refs/remotes/<remote>/HEAD`, which must
  be known). `--force`, `-f`, `--force-with-lease=<ref>`, `+ref`,
  `--mirror` and `--all` stay refused. Under a policy contract, turning
  it on is a weakening deviation.
- **A failing step's summary keeps its first line too** (#296). Without
  a `##gates-fail##` line, a task, custom or project gate step showed only
  its last non-empty line, so a tool that names the file and line first
  (uv's "TOML parse error at line 1 ...") lost them. The summary is now
  `<first> | <last>` when the two differ; a `##gates-fail##` line still
  wins.
- **Parity names a stale install** (#299). After a branch switch whose
  `package-lock.json` pins other linter versions, parity failed with only
  the version pair. When a linter's entry in
  `node_modules/.package-lock.json` differs from `package-lock.json`, the
  failure now says `node_modules was installed from another lockfile; run
npm ci`. The gate still fails until the install matches.
- **doctor reads a CI script one level and the save-and-exit form**
  (#306). A pipeline may run the gates step as `rc=0`,
  `bash .specify/gates/verify.sh --boundary ci || rc=$?`, the always-run
  steps, then `exit "$rc"` (or `exit $rc`) as the last line, with nothing
  between that exits or assigns `rc`; it fails the job like the bare
  step. A repository script the pipeline runs as its whole command
  (`bash scripts/ci.sh`, outside `.specify/gates/`) is read one level: it
  proves the gates step when it runs `verify.sh` as its last command or in
  the save-and-exit form, and the `canary` and `pr` steps count when it
  runs them. Before, both were reported as missing steps.
- **`install-shellcheck.sh` downloads through a mirror** (#301).
  `GATES_SHELLCHECK_BASE_URL` replaces the release download base and
  `GATES_SHELLCHECK_API_URL` the release API base `--update` reads, for
  runners that reach GitHub only through a proxy. The pinned SHA-256 is
  still verified.
- **A `worktree` canary** (#293). The suite now has 19 canaries: a real
  commit in a linked worktree of a sandbox runs a project gate that builds
  a throwaway repository, and the sandbox's main repository must stay
  non-bare and the worktree's index unchanged, so every install proves
  that gate commands cannot reach the caller's repository.

### Changed

- **The secret scan skips the credential heuristic in unedited gates
  files** (#308). A match of "Possible credential assignment" in the
  vendored `.specify/extensions/gates/**` or the projected
  `.specify/gates/**` could not be cleared, since upgrades overwrite
  those files; only `--no-verify` got past it. pre-commit and
  `pr-check.sh` now skip that rule for such a file while its content
  matches the hash `.specify/gates/.projected.sha256` records for it in
  the same snapshot (the index, or the commit), or one a released version
  shipped. An edited copy is scanned as before, and the exact key rules
  (AWS, OpenAI, GitHub, GitLab, Slack) scan every file.
- **One line counts the features that are not enforced** (#300). The
  spec gate printed a "not enforced" line for every feature whose Status
  is not `Complete`, which buried the summary in a repository with many
  specs. It now prints one line ("88 informational, 2 enforced") that
  restates that only `**Status**: Complete` enforces; `GATES_SPEC_VERBOSE=1`
  lists each feature as before, and `--json` carries them all. `Complete`
  stays the only completion token.
- **doctor's nudge to set `Complete` names the cost** (#304). Once a
  feature is `Complete`, its accept blocks run at the agent, git and ci
  boundaries, on every agent Stop and every commit. The recommendation,
  the README and How it works now say so, so a project checks the
  blocks' runtime and network needs before it turns enforcement on.
- **protect-files asks on `credential` and `passwd` in a file name**
  (#317). The name check listed `credentials` and `password` only, so
  `assert_no_credential_values.sh` or `passwd.txt` was edited without a
  prompt. It asks, never blocks, so the wider list adds prompts only.
- **The credential rule no longer flags variable references and secret
  names** (#310). A password assigned a quoted variable reference, a
  token assigned a quoted command substitution, and a camel-case constant
  whose name ends in "Secret" (holding a Kubernetes Secret's name) were
  refused as possible credential assignments. A value starting with
  `$(`, `${` or `$NAME` no longer
  counts, and the keyword must start a name or follow a character that is
  not a letter or digit (`DB_PASSWORD`, `--password`). A quoted literal
  value after such a keyword is still refused.
- **Branding terms inside kebab-case identifiers pass, and the GitLab
  template skips a bot MR's description** (#297). `openai-completions`
  was refused as "AI branding (OpenAI)". A lowercase kebab-case
  identifier whose parts all start with a letter is no longer checked
  for the terms; `GPT-4`, `gpt-4o` and `OpenAI-compatible` still are.
  The GitLab template, and the GitLab pr step on its own that
  `project.sh` prints and the docs carry, now check a Renovate or
  Dependabot MR without its description, which quotes upstream release notes, as the GitHub
  template does since #248. GitLab names no MR author, so it goes by the
  user who started the pipeline (`GITLAB_USER_LOGIN`) and its `bots`
  list.
- **`claude` in an inline code span passes the standalone-Claude rule**
  (#307). A message quoting `` `specify integration upgrade claude` ``
  was refused. Inline code spans are dropped before that check. An
  attribution stays refused with or without backticks: "Generated by
  `Claude`", a `Co-Authored-By` trailer, and in PR text
  "Generated with `Claude Code`". Branding terms are still checked
  inside code spans.
- **validate-pr gives glab users advice glab can follow** (#312). The
  refusal of a description it cannot read named gh's `--body` and
  `--body-file`, which glab does not have. For glab it now names
  `--description '...'` and the description file form below.
- **The force-push refusal names what to do instead** (#313). It said
  only "(force push)". It now names a normal push, a new branch, the
  forge's rebase (GitLab: `PUT /projects/:id/merge_requests/:iid/rebase`)
  and a human running the push, and the policy key below.
- **The git boundary says when it judged more than the commit** (#305).
  `pre-commit` runs the gates on the working tree, so an unstaged fix
  could let a broken commit pass and an untracked file could fail a clean
  one, while the hook and the README promised "if the git boundary
  passed, CI passes" without the condition. Both now state it: the
  promise holds when the working tree matches the commit. When it does
  not (tracked changes the commit leaves out, including for
  `git commit -a` and `git commit <paths>`, or untracked files that are
  not ignored), the hook prints one warning line with the counts.
- `project.sh` adds `output/` (the per-gate failure output,
  `.specify/gates/output/<gate>.log`) to `.specify/gates/.gitignore`, so
  `project.sh --check` reports pending work until you re-project.

### Fixed

- **The constitution check costs about half as much** (#334). It proved
  the CI pipelines again for every principle that names a CI step; it now
  proves them once per check, so `constitution.sh check` (and doctor's
  constitution section) takes about 0.4 s of CPU instead of 0.7 s here.
  This repository's own SC-004 budget is one second of CPU time again.
- **A later run no longer deletes a failed gate's kept output** (#331). Every run that held the gate lock removed all files in
  `.specify/gates/output/` first, so a Stop-hook run at the agent
  boundary deleted the output of a failed ci run, including that of gates
  it never ran (skipped by declaration). A gate's file now changes only
  when that gate runs: a pass removes it, a failure replaces it.
- **"Claude Code" wrapped across two lines passes the standalone-Claude
  rule** (#332). The product name was stripped line by
  line, so a body that wrapped it ("... inside Claude" / "Code and ...")
  was refused as a standalone "Claude". Only that pair is joined first;
  a parenthesis or code span spanning lines still hides nothing.
- **A memory plugin's state no longer fails an accept block** (#327). A
  Claude Code memory plugin writes `.claude/mind.*` (its store, locks and
  write-ahead log) in the background, and a block that ran meanwhile
  failed its read-only check for files it never wrote. Those files join
  the built-in snapshot excludes, next to the editor temporary files
  (#303); other files under `.claude/` stay checked.
- **The README says what `integration upgrade --force` also changes**
  (#328). Run after `specify extension add` to render the gates skills in
  the current format, it also re-renders the whole Spec Kit scaffold to
  the CLI's version (scripts, manifests, init options,
  `.specify/.gitignore`). The Upgrade section now says so, and to review
  and commit that diff apart from the gates upgrade.
- **A child on its way out no longer fails a passing block** (#294). An
  accept block or `hooks.local.d` rule that killed a child without
  waiting for it failed with "left a process running" when the child was
  still exiting half a second later, which a loaded machine can make
  happen. Every process a block or rule starts now holds a lease
  descriptor, and the end of the lease (its last holder exiting) decides,
  awaited for the rest of the time limit. A process that is still running
  at the limit fails the block or refuses the rule, as before; it is
  reported at the limit rather than half a second after the exit, and a
  detached child that finishes within the limit now passes.
- **A covering timeout is named** (#295). When a `spec.cover` script ran
  past its limit, the block ran and its reason showed only the block's
  own outcome. The block's reason in the report, the attestation and the
  timeline now begins with "covering timed out after Ns; block ran". A
  script that exits 124 by itself is not taken for a timeout. How it
  works documents `spec.cover.timeout_s` and its default next to
  `spec.timeout_s`.
- **Exit 141 names SIGPIPE** (#302). An accept block piping into
  `grep -q` or `head` failed with a bare `exit 141` when the writer kept
  printing after the reader had exited. The failure now reads "exit 141
  (SIGPIPE: a pipe reader exited early under pipefail)", doctor
  recommends the capture-first form for each such pipe in an accept
  block, and the README documents it.
- **Editor temporary files no longer fail an accept block** (#303). A vim
  swap file written while a block ran failed its read-only check, and a
  `.gitignore` entry did not help, since ignored files are checked too.
  `*.swp`, `*.swo`, `*~`, `.#*`, `#*#` and `4913` are now exempt at any
  depth; `spec.snapshot_exclude` covers other processes' files.
- **The projected `project.sh` takes every option** (#315).
  `.specify/gates/project.sh --keep-local <path>` or
  `--add-lint-ignores` exited 2 with "run the installed copy", and the
  command it printed dropped the options. Once the install checks pass,
  the projected copy now hands the whole invocation to the installed copy,
  as it already did for `--check`.
- **A hook that only calls the gates hook is gates-owned** (#298). A
  hand-written hook from a 0.3.x install whose only command is
  `exec "$(git rev-parse --show-toplevel)/.specify/gates/hooks/<hook>" "$@"`
  was reported as another tool's, and `project.sh` never replaced it.
  Ownership is now judged by what the file runs: such a delegate is probed
  like the stub, doctor recommends the upgrade, and `project.sh` replaces
  it with the stub, which runs the same hook and also fails closed.
- **A hook manager's config alone no longer keeps old gates hooks**
  (#314). With `.pre-commit-config.yaml` (or a lefthook config) tracked but
  the tool never installed, `project.sh` treated it as the hook owner: the
  0.3.x hook copies git still ran were not replaced, the missing
  `pre-merge-commit` hook was not installed, and the only fix offered was a
  config entry that does nothing without the tool. A config now counts only
  when the tool generated a hook or no gates hook is installed. Older gates
  hooks become the stub whatever the config says, and the summary names
  what git runs.
- **A worktree without `.specify/` is checked with the main worktree's
  runtime** (#316). In a linked worktree of a repository that keeps
  `.specify/` untracked, the stub skipped every git-boundary check with
  "this branch has no gates runtime" although the main worktree had one.
  The stub now finds the main worktree of the same repository
  (`git rev-parse --git-common-dir`) and runs its hook with
  `GATES_RUNTIME_DIR` pointing at its runtime. The pre-commit, commit-msg
  and pre-merge-commit hooks then load their libraries, `.runtime-version`
  and the main worktree's policy from there while judging the worktree's
  index: the secret scan, the forbidden files, the main-branch block and
  the message rules apply. A policy inside the worktree is never read,
  `GATES_POLICY_FILE` stays ignored, and any other `GATES_RUNTIME_DIR` is
  refused. `verify.sh` does not run there (it judges a projected tree),
  and says so. A main worktree projected by an older release is named, with
  why it cannot judge the worktree, and the commit proceeds.
- **doctor fails when no gates command is registered** (#311). A registry
  entry with an empty `registered_commands` loaded no `/speckit.gates.*`
  command, and doctor stayed healthy. It now fails on an entry that
  registers no command for any agent, and on a command the extension
  provides that is not registered for claude, naming the fix
  (`specify integration upgrade --force`). Gates skills with the old
  `source: gates:commands/...` registration, which Spec Kit no longer
  updates or removes, get a recommendation with the same fix.

## 0.5.1 — 2026-11-03

### Upgrading

- Upgrade as for 0.5.0 (README "Upgrade"): one `project.sh` run, then
  commit `.specify/gates/.projected.sha256` with the upgrade. No policy
  change is needed, and no new policy key exists.
- A custom command or project gate that reads the files being committed
  (`git diff --cached`) must read them through `GATES_GIT_INDEX_FILE`:
  `GIT_INDEX_FILE="$GATES_GIT_INDEX_FILE" git diff --cached --name-only`.
  Gate commands no longer inherit `GIT_INDEX_FILE`, so without it they
  read the repository's index, not the commit's (`git commit -a`,
  `git commit <paths>`). The same goes for anything else that reads the
  index: `git ls-files`, `git ls-files -s`, `git write-tree` and
  `git grep --cached` need the same prefix.
- `hooks.local.d` rules and the time limits of accept blocks and project
  gates now need `mkfifo` (POSIX; the accept-block lease already did).

### Fixed

- **No false timeouts** (#292). An accept block or project gate that
  finished in seconds could fail as "timeout after Ns", more often the
  higher the load (in 0.4.1 for accept blocks, in 0.5.0 also for project
  gates); raising the limit did not help. A timer process slept for the
  limit and then wrote a timeout marker, and stopping it after the command
  had ended could still let that write happen. Now the command reports its
  exit status on a FIFO and the gate decides with one wait of at most the
  limit: there is no timer process, and no sleep decides the outcome. The
  `hooks.local.d` rule limit works the same way.
- **Gate commands no longer reach the caller's repository from a linked
  worktree** (#293). In a linked worktree git runs its hooks with an
  absolute `GIT_DIR` and `GIT_INDEX_FILE`. The custom command, project
  gates and the `task` orchestrator's commands inherited them, so a
  command that built a throwaway repository acted on the real one: `git
init` set the main repository's `core.bare = true` and `git add -A`
  staged every tracked file as deleted. 0.4.0 cleared these variables for
  accept blocks and the canary only (#173). Every command the gates run,
  and the `contract.sh sync` fetch, now starts without git's
  per-repository variables; one list serves all of them.

### Changed

- **Gate commands read the commit's index through
  `GATES_GIT_INDEX_FILE`** (#293). They no longer inherit
  `GIT_INDEX_FILE`, and `git commit -a` or `git commit <paths>` hands the
  hook a temporary index, so a plain `git diff --cached` in a custom
  command or project gate now reads the repository's index, not the
  commit's (for `git commit <paths>` it names files the commit does not
  hold). `verify.sh` exports the absolute path of the index the commit
  uses as `GATES_GIT_INDEX_FILE` (outside a hook, the repository's own
  index): `GIT_INDEX_FILE="$GATES_GIT_INDEX_FILE" git diff --cached
--name-only` lists exactly what the commit holds. A command that read
  the staged files through the inherited variable switches to it.

## 0.5.0 — 2026-10-27

### Upgrading

- Upgrade as for 0.4.2 (README "Upgrade"): one `project.sh` run, then
  commit `.specify/gates/.projected.sha256` with the upgrade. The canary
  suite now has 18 canaries (new: `project`, `covered`); `project.sh`
  lists the new optional settings (`hooks.verify-quality.gates`,
  `gate_timeout_s`, `test_severity`, `spec.cover`). A 0.4.x runtime
  refuses a policy that sets any of them, so upgrade every branch and
  pipeline that shares the policy before you use them.
- The custom command now runs from the project root (#276). One that
  relied on the directory `verify.sh` was started in must change
  directory itself.
- A gate command, or the custom command, that starts a full `verify.sh`
  run of its own project, directly or through `git commit`, is now
  refused and fails (#243). Call `verify.sh --walk` for the built-in
  checks instead.
- The parity gate fails when two sources pin a tool at different
  versions, including `package-lock.json` against `.tool-versions` and
  the mise files (#260). The npm `shellcheck` downloader wrapper is no
  longer read as a shellcheck pin.
- The CI templates call `install-shellcheck.sh --pin`, which a 0.4.x
  runtime lacks: merge the new template steps into your pipeline only
  together with the re-projected runtime. A pipeline that installs
  shellcheck another way needs no change.
- A custom command that bundles several checks may stay as it is. To
  report each check as its own gate, move them to
  `hooks.verify-quality.gates`, keep slow ones out of the agent boundary
  with `skip_at`, and replace direct calls of
  `lib/formatter-dispatch.sh` with `verify.sh --walk`; doctor names
  such calls, one level down.
- Constitution 1.1.0 rewrites Principle III: an earlier boundary may
  skip what the policy declares, CI never. The shipped
  `one-policy-many-boundaries` fragment carries the new text; a
  constitution built from the old fragment keeps its text until you
  update it.
- Adopting the CI `pr` step on a repository with open branches: it
  checks every commit in the PR, so a protected-file commit made before
  the trailers existed fails until the PR description declares it
  (`Protected-Change: <path>` and `Approved-By: <name>`).

### Added

- **Tool pins are read from mise** (#260). The parity gate,
  `install-shellcheck.sh` and the CI templates take a pin from the
  `[tools]` table of `mise.toml` (and the other project configs mise
  documents), at the version `mise.lock` locks, between
  `package-lock.json` and `.tool-versions`. Two sources that pin a tool
  at different versions now fail the parity gate naming both, including
  `package-lock.json` against `.tool-versions`; a mise file that cannot
  be read fails it naming `file:line`. `package-lock.json` now pins only
  the node linters: the npm `shellcheck` downloader wrapper used to be
  read as a shellcheck pin, and no longer is. The CI templates ask
  `install-shellcheck.sh --pin` for the pin, so they need the runtime of
  the same release.

- **Project gates** (#243, feature 006). A project declares its own
  checks under `hooks.verify-quality.gates` (an object keyed by gate
  name: `command`, `severity`, `timeout_s`, `skip_at`), next to whatever
  the orchestrator runs. Each runs after the orchestrator's gates, from
  the project root, under a time limit (`timeout_s`, else
  `gate_timeout_s`, else 600 s; a timeout stops the gate's process
  group), and is reported as its own gate in the text report, `--json`
  and the attestation. A command that cannot start, or exceeds its
  limit, fails. Gate names may not take a built-in name. Every gate
  command sees `GATES_BOUNDARY`. An older runtime refuses the new keys.
- **Declared skips, never at CI** (#243). `skip_at: ["agent"]` (or
  `["agent", "git"]`) keeps a gate out of an earlier boundary; it starts
  no process and is reported as `skipped by declaration at <boundary>`,
  with `declared_skip` in the attestation. `ci` cannot be named
  (constitution 1.1.0, Principle III). The parity gate fails when a
  declared gate neither ran nor was skipped by a declaration naming the
  boundary, so at CI every declared gate must have run. Doctor lists
  each gate with its skips; the policy contract classifies removed
  gates, added skips and lowered severities as weakening. The canary
  suite has 17 canaries (new: `project`).
- **`verify.sh --walk`** (#243). Runs only the built-in walk, whatever
  the orchestrator, with no attestation: the stable way for a custom
  command to include the built-in checks. Doctor recommends it where a
  command calls `lib/formatter-dispatch.sh`, directly or one level down:
  in the `npm`, `pnpm` or `yarn` script it runs, or in a project file it
  or that script names, which the report shows as `(via <file>)`.
- **`test_severity`** (#243). With the `task` orchestrator,
  `"test_severity": "error"` makes a failing `task test` fail the run;
  the default stays warning.

- **Covered accept blocks** (#265, feature 007). `spec.cover` names a
  project script and the boundaries (`agent`, `git`) where it may vouch
  for accept blocks. The spec gate asks it per block
  (`<script> <feature> <task-id> <block-file>`, 30 s default); exit 0
  with one line covers the block, which is not run and is named with
  that line in the report, the summary and the attestation
  (`result: covered`, `declared_skip`). Anything else runs the block.
  Never at CI: `at: ["ci"]` is refused, the parity gate fails CI if
  anything was covered, and the new `covered` canary (the suite now has 18) proves it. The script is protected at every boundary like
  `policy.json`; a declared script that is missing refuses the run.
  Adding `spec.cover` is a weakening deviation under a policy contract.
- **Per-block timings, a timeline and progress** (#266). The attestation
  lists every evaluated accept block with its result and duration
  (`blocks`, `blocks_covered`; blocks are `<feature> <task-id>#<n>`).
  `GATES_TIMELINE=<file>` gets a tab-separated line per gate and block
  as each ends, and `GATES_PROGRESS=<file>` a line as each starts and
  ends; nested runs never write to the caller's files, and an
  unwritable file changes no outcome. A commit from a terminal shows the
  progress lines.

### Changed

- **A deferred agent run names what it defers** (#243). When the gate
  lock makes an agent-boundary run skip, its message and `--json` now
  list the gates it would have run (`deferred`) and those its policy
  skips at the agent boundary (`declared_skip`).
- **A gate cannot start the suite it belongs to** (#243). A full
  `verify.sh` run started from a gate command on the same project
  refuses with exit 1, and a `--walk` started inside a walk does the
  same, so the calling gate fails instead of recursing. A gate that runs
  `git commit` in its own project, and so triggers the pre-commit gate
  run, is refused this way.

### Fixed

- **The custom command runs from the project root** (#276). It ran from
  the directory verify.sh was started in, so a relative path such as
  `scripts/check.sh` worked from the hooks and CI and failed from a
  subdirectory. It now runs from the project root, as project gates do.
  A custom command that relied on the caller's directory must change
  directory itself.
- **A failing gate names its failure once in the detail** (#279). The
  `--json` detail of a failing file linter, or of a custom command that
  runs `verify.sh --walk`, held the first failure twice: once as printed,
  once from the marked line the text report's summary is read from. The
  detail now leaves out a marked line whose text another line already
  holds; a marked text found nowhere else stays.
- **The attested shellcheck version is the binary's** (#274). With the
  npm `shellcheck` downloader wrapper in `node_modules`, the gate ran it
  and attested its `package.json` version, so parity reported drift
  against a real pin that was not there. A shellcheck on PATH other than
  the wrapper now runs first, and the version attested is the one the
  binary that ran reports.
- **Two spec-gate cleanup tests no longer race the machine's load**
  (#281). They wait for the leftover child to exit instead of sleeping
  a fixed time.

## 0.4.2 — 2026-10-25

### Upgrading

- Upgrade as for 0.4.1 (README "Upgrade"): one `project.sh` run, then
  commit `.specify/gates/.projected.sha256` with the upgrade. In a script
  or an agent session, pipe `yes` into `specify extension add`, which
  otherwise aborts at its source prompt (#248).
- `project.sh` adds `.lock/` to `.specify/gates/.gitignore` (#263), so
  `project.sh --check` reports pending work until you re-project.
- Gate runs in one working tree no longer overlap (#263). A Stop-hook
  (agent boundary) run that finds another run in progress skips with
  exit 0, and `--json` prints a `skipped` result; a git or CI run waits
  up to `GATES_LOCK_WAIT_S` seconds (default 600), then fails naming the
  holder.
- The one-line summary of a failing gate changed (#262): it names the
  failing line, or a step's `##gates-fail##` line. Scripts that matched
  the old summary text may need adjusting; the `--json` detail is
  unchanged apart from dropping that marker.
- GitHub pipelines: merge the template's `GATES_PR_BODY` line into your
  pr step so Dependabot and Renovate PRs pass (#248). GitLab draft MRs
  pass without a pipeline change (#261).

### Fixed

- **Dependabot and Renovate PRs pass the GitHub pr step** (#248). Their
  descriptions quote upstream release notes, often with emoji, so every
  such PR failed the message rules. The GitHub template and the
  standalone `pr` snippet now hand `pr-check.sh` an empty description
  when the PR author is `dependabot[bot]` or `renovate[bot]`; the title,
  Protected-Change declarations in commits, and the secret scan still
  run. Declarations in such a PR's description no longer count. An
  existing pipeline keeps the old step until you merge the template's
  `GATES_PR_BODY` line into it.
- **validate-pr names an unset `--body-file` variable** (#248). A
  `--body-file $B` whose variable the agent hook cannot see (a shell
  variable set in an earlier command, not inherited by the hook) was
  refused with only the unexpanded path. The refusal now names the
  variable, says the hook resolves only the variables it inherits, and
  says to pass the path literally. Still refused, as before.
- **README Upgrade: unattended `add` and skill format** (#248).
  `specify extension add --from <url>` asks to confirm the source and
  aborts with exit 1 without a terminal; the Upgrade section says to
  pipe `yes` into it in scripts and agent sessions. It also says to run
  `specify integration upgrade --force` after the `add` when the skills
  use the integration format, which some Spec Kit CLI versions revert.
- **GitLab draft merge requests pass the pr step** (#261). GitLab marks
  a draft in the MR title (`Draft: feat: x`), so pr-check failed every
  draft on the conventional format, and on length near the limit. In
  GitLab jobs `pr-check.sh` now drops one `Draft:`, `[Draft]`, `(Draft)`,
  `WIP:` or `[WIP]` marker (any case, followed by a blank) at the start
  of the title before the message rules run, and says so in the log. A
  marker elsewhere, or a title that is only a marker, is checked as is.
- **An accept-block timeout names the machine load** (#264). On a loaded
  machine a timeout read like a hang. The detail now carries the
  1-minute load average where it can be read (`/proc/loadavg`,
  `sysctl -n vm.loadavg`, or `uptime`): `timeout after 90s at load 48.2`.
  Without a load source it reads as before; `spec.timeout_s` remains the
  knob.
- **A failing gate's summary line names the failure** (#262). The text
  report printed the first line of the step's last 2000 bytes of
  output, a line wherever the cut fell. A step's last
  `##gates-fail## <text>` line now wins; prettier, markdownlint and
  shellcheck mark their first finding so, and a task or custom step
  without one shows its last non-empty line. The marker never shows in
  the report or the `--json` detail.
- **Two gate runs in one working tree no longer fail each other** (#263).
  `verify.sh` holds `.specify/gates/.lock` for the run. A Stop-hook run
  that finds another run skips (exit 0); a git or CI run waits up to
  `GATES_LOCK_WAIT_S` seconds (default 600), then refuses naming the
  holder. A stale lock is taken over, nested runs share their parent's
  lock, and `project.sh` adds `.lock/` to `.specify/gates/.gitignore`.
  The accept-block read-only check also skips writes inside nested
  repositories and worktrees, such as `.claude/worktrees/`.

## 0.4.1 — 2026-10-07

### Upgrading

- Upgrade as for 0.4.0 (README "Upgrade"): one `project.sh` run, then
  commit `.specify/gates/.projected.sha256` with the upgrade. 0.4.0
  projections carry their manifest, so only real local edits stop the
  run.
- Accept blocks now run with errexit and pipefail (#236). A block that
  relied on an earlier failing line being ignored now fails, and a
  `!`-negated command that is not the block's last line is a parse error;
  use `test -z "$(...)"`, `if ...; then exit 1; fi` or `! cmd || exit 1`.
- The forbidden-file list is now one list for the agent hooks, pre-commit
  and pr-check (#221): the git and CI boundaries also refuse `*.jks`,
  `credentials`, `credentials.yml`/`.yaml`, `.netrc`, `.pypirc`,
  `gcloud-*.json` and top-level `.ssh/`, `.gnupg/`, `.aws/`, `.gcloud/`.
- A `ci:<step>` hold is reported as a `[rec]` naming what it gives up
  instead of `[ok]` (#235); `project.sh` prints a standalone `pr` step for
  GitHub, GitLab and Jenkins.
- A sensitive directory named without a trailing slash (`.ssh`, `.gnupg`,
  `.aws`, `.gcloud`) is refused like the slash form, so a file literally
  named `.aws` can no longer be committed (#238).
- The canary suite has 16 canaries (new: errexit).

### Fixed

- **A `ci:<step>` hold says what CI gives up** (#235). Doctor reported a
  held step as `[ok] ... omitted on purpose`; for `ci:pr` that hid that PR
  titles, descriptions and Protected-Change declarations were no longer
  checked in CI. Doctor and `project.sh` now report each held step as a
  `[rec]` naming the check it gives up (exit codes unchanged). The `pr`
  step can be adopted on its own: `project.sh` prints it for GitHub,
  GitLab or Jenkins when the step is missing or held, and
  `docs/how-it-works.md` documents it.
- **Every line of an accept block counts** (#236). Blocks ran as plain
  `bash`, so only the last command decided the result: `false` followed
  by `true` passed. Blocks now run under `bash -eo pipefail`, and a `!`
  command before the last command line is a parse error naming the forms
  that fail the block. Behavior change: a block that relied on an earlier
  line failing unnoticed now fails. A new `errexit` canary guards it.
- **A `!` command feeding a heredoc can end an accept block** (#237).
  The rule from #236 counted heredoc body and terminator lines as further
  commands, so `! grep -q x <<EOF`, its body and `EOF` as the last lines
  were refused. Heredoc lines (`<<`, `<<-`, quoted or not) no longer
  count; a command after the terminator still does.
- **Agent hooks: last quadratic paths and edge cases** (#238).
  validate-bash counted and removed quotes, cut `--opt=value` words and
  expanded the command's own assignments in ways that were quadratic in
  bash 3.2 or awk (minutes on a long quote-dense word or thousands of
  assignments, several only in a UTF-8 locale); they are linear now,
  with results unchanged. A command that reads every file under a
  sensitive directory (`grep -r . ~/.ssh/`, `rg`, `tar`, `zip`, `scp`,
  `xargs`) now asks; listings such as `ls -R` or `du` still run.
  validate-pr without python3 asks on `gh api -H "Accept: x" "$EP"`, and
  with it no longer refuses `gh api user -f title=$T`: fields are
  checked only on a pulls endpoint or one it cannot read.
- **Agent hooks read command text as bytes** (#238). In a UTF-8 locale a
  command holding bytes that are not UTF-8 aborted BWK awk or stopped
  BSD tr and sed, so in raw mode (no jq) every such command asked instead
  of being checked, and non-ASCII text such as `ÉNV=1` lowercased by GNU
  tr turned the protected-path check off. validate-bash and protect-files
  now run their text tools under `LC_ALL=C`, and the rules apply to such
  commands as to any other. A sensitive directory named without its
  trailing slash (`~/.ssh`, `.aws`) now counts like `~/.ssh/` at every
  boundary, and the symlink resolution of `ln` and of changed paths is
  linear on a long path component.
- **Doctor names the pending upgrade item** (#214). Whenever
  `project.sh --check` exited 1, doctor advised running `project.sh`,
  which reports "no changes" for pending hook-manager wiring, a pending
  `lefthook install`, stale or missing holds, missing git or a repository
  git refuses. Doctor now names each item and its command
  (`--wire-manager`, the manager's install command, the holds file,
  `safe.directory`) and still fails until it is done.
- **Upgrade notes are exact** (#215). `project.sh` no longer prints a
  stray space before the closing parenthesis of "the CI pipeline (...)
  lacks these template steps".
  The README Upgrade section says how the new `pre-merge-commit` stub
  behaves on a branch still on 0.3.x (it runs that branch's `pre-commit`
  hook) and that rolling back means removing that stub.
- **A parent directory in `.prettierignore` counts** (#217). `project.sh`
  reported `.specify/gates/`, `.specify/extensions/` and
  `.claude/hooks/gates/` as not excluded when `.prettierignore` already
  had `.specify/` and `.claude/`, and `--add-lint-ignores` appended
  redundant lines. An entry for the path or a parent directory (with `/`,
  `/*` or `/**`) now covers it. The README Upgrade step 3 says to run
  `specify extension remove` and `add` as two commands and to check the
  remove output first.
- **post-edit formats a tracked file that `.gitignore` lists** (#204).
  prettier skipped it in write mode while the gate checks it, so the
  agent hook left a file the gate then failed. Tracked files are now
  formatted with only `.prettierignore` applied; untracked ignored files
  are still left alone.
- **The first `git gc` in an accept block passes** (#213). gc writes
  `.git/info/refs`, the ref list for dumb transports, and the `.git/info/`
  check failed the block on it. That file is no longer compared;
  attributes, exclude, sparse-checkout and any other info file still are.
- **pr-check's protected-change check scales with the range** (#221). It
  started a dozen processes per commit and matched every changed path
  against the protected list; a 200-commit range of 300 files each took
  about 75 s. It now reads the range in a few git passes, builds the
  protected list once per distinct policy, and matches each distinct path
  once. The report is unchanged.
- **The PR hook reads PR commands behind keywords and wrappers** (#223).
  With python3, `if …; then gh pr create …; fi`, `env -i gh pr create`
  and `sudo -u bob gh pr create` passed unchecked; they are now checked,
  and `eval` or `xargs` before a PR command is refused. `gh api "$EP"`
  asks, since the endpoint may be a pulls endpoint. pr-check names the
  missing fetcher (curl or python3's urllib) instead of asking for
  `GATES_GITLAB_TOKEN` when no fetcher exists.
- **`sort -o` and `rg --pre` count as changes** (#205). validate-bash
  asks when `sort -o` writes a protected path, and when `rg --pre <cmd>`
  names one or runs inside the project, where its command reaches every
  file rg searches.
- **validate-bash follows existing links; raw mode reads a multi-line
  `extra`** (#211). With `pol.json -> .specify/gates/policy.json` in
  place, `echo x > pol.json` and `rm gdir/policy.json` were allowed; a
  redirect or change target is now resolved first, as protect-files
  does. Without jq, protect-files asked on every Write because it could
  not read the multi-line `protected_files.extra` that `policy-infer.sh`
  writes; it now reads it and asks only when it cannot.
- **One secret-file list at every boundary** (#221). protect-files and
  validate-bash kept their own copy of the forbidden names; they now read
  it from `lib/secrets.sh`, as `pre-commit` and `pr-check.sh` do. When it
  cannot load, `.env` files, private keys and certificates still block
  and every other edit asks. The list is the union of the old ones, so the git
  and CI boundaries now also refuse `*.jks`, `credentials`,
  `credentials.yml`/`.yaml`, `.netrc`, `.pypirc`, `gcloud-*.json` and a
  top-level `.ssh/`, `.gnupg/`, `.aws/` or `.gcloud/`.
- **validate-bash is fast on large commands with macOS awk** (#231). With
  BWK awk (`/usr/bin/awk`) a 200 KB command took minutes: a basename by
  `sub(/.*\//)`, the brace-expansion `match()` and appending output one
  word or character at a time were quadratic there. The passes now skip
  what cannot apply (no `<<`, no commit message or `gh` text), find a
  brace group before matching its word, and walk a character array once;
  their output is unchanged. In bash 3.2, `${file##*/}` in
  `gates_forbidden_path` and `${arg#["']}`-style quote stripping were
  quadratic on a long word too; they now use a regex and substrings.
- **pr-check's secret scan scales with the content a range adds** (#228).
  The scan matched every commit's tree against every changed path, so a
  208-commit, 300-file range took minutes. It now lists the range's
  changed paths and blobs in one `git diff-tree --stdin` pass, scans each
  distinct blob once per rule and maps hits back to the commits that added
  them: about 3 s for that range instead of about 2 minutes on the same
  machine. The report, per-commit attribution and merge handling are
  unchanged. A projected `lib/secrets.sh` older than `pr-check.sh` is a
  setup error (exit 2).
- **Small output and docs fixes** (#226). `verify.sh --accept <unknown>`
  lists the features without a stray space before the parenthesis.
  `project.sh` reads a `.prettierignore` with CRLF line endings. Doctor
  names a stale or missing hold once, in the holds check, and still
  fails (exit 1). The README rollback note for 0.3.x branches covers
  husky, lefthook and the pre-commit framework, whose `pre-merge-commit`
  entry lives in their own configuration.
- **Agent hooks: no false asks on reads, fewer false refusals** (#229).
  validate-bash no longer asks on a read-only command that only names a
  sensitive directory (`ls ~/.ssh/`, `cat ~/.aws/config`); a write there,
  a glob over it or a secret name in it still asks. Without python3,
  validate-pr now asks on `gh api "$EP"` as the parser does, and with it
  a non-PR `gh api` behind a wrapper option it cannot read
  (`sudo --odd bob gh api user`) runs instead of being refused. The hooks
  check and run local rules with the running bash (`$BASH`), so a
  restricted PATH without bash no longer turns them into refusals.
- **validate-bash is fast on large multi-line commands** (#233). The git
  scan read every line of a command in bash, so 200 KB of short lines or
  a large heredoc file write took 5-7 s under macOS bash 3.2; it now reads
  only the lines that change directory, run git or name a hook skip
  variable, about half the time. `${t%%[mFcCt]*}` on `git commit` option
  words, `${_t##*/}` for protected glob entries and the built-in secret
  check's basename were quadratic on a long word (up to two minutes on
  200 KB); they now use a regex and substrings. Results are unchanged.

## 0.4.0 — 2026-10-06

### Upgrading

- Upgrade with the README "Upgrade" steps; they end with one
  `project.sh` run. Commit `.specify/gates/.projected.sha256` and
  `.specify/gates/project.sh` with the upgrade, as `project.sh` lists.
- A 0.3.x projection has no manifest yet: the first `project.sh` run
  compares each file against what the 0.3.x releases shipped, so only
  real local edits stop it (exit 3). Resolve each with
  `--keep-local <path>` or `--take-upstream <path>`.
- A 0.3.x projection has no `.specify/gates/project.sh`; if
  `specify extension add` failed half-way, re-run it, then `project.sh`.
- With husky, lefthook or the pre-commit framework, run
  `project.sh --wire-manager` (gates writes only to that manager's own
  config) and check `doctor.sh --probe-git`.
- `verify.sh` without `--boundary` still runs, with a deprecation
  warning; `project.sh` and doctor name the scripts that call it so.
- The release is signed with sigstore (cosign); without cosign on the
  machine, verify the signature elsewhere and compare the sha256 here.

### Added

- **One-command projection: `project.sh`** (#72). `bash
.specify/extensions/gates/runtime/project.sh` does what init and upgrade
  used to do file by file: copy the runtime, set execute bits (including
  the installed extension's git hooks, which zip extraction leaves
  non-executable), merge the agent hook settings, install the git hook
  stubs, and run the canary suite. `--dry-run` shows the plan first, and a
  second run changes nothing. It never writes `policy.json`.
- **Local edits survive upgrades** (#72, #70). `project.sh` records a hash
  of every projected file in `.specify/gates/.projected.sha256`. A file
  changed since then stops the run (exit 3) until you pass
  `--keep-local <path>`, which holds it in `.specify/gates/.upgrade-holds`,
  or `--take-upstream <path>`.
- **Upgrading a 0.3.x projection reports only real edits** (#70). Those
  projections have no manifest yet, so `project.sh` compares each file
  against what the 0.3.x releases shipped
  (`runtime/lib/known-releases.sha256`); a file one of them shipped
  unchanged is updated without asking.
- **Doctor checks upgrade safety** (#70): whether the projection is
  current, local edits that are not held, holds that went stale (the held
  file now equals the installed copy), and CI pipelines missing a template
  step (`verify.sh --boundary ci`, `canary.sh`, `pr-check.sh`). Record a
  deliberate omission as `ci:<step>` in `.specify/gates/.upgrade-holds`.
  `project.sh` reports the same holds and CI drift.
- **Project rules that survive upgrades** (#71):
  `.specify/gates/hooks.local.d/<hook>/*.sh` for `protect-files`,
  `validate-bash`, `validate-pr`, `pre-commit` and `commit-msg`. They run
  after the shipped checks and can only add refusals.
- **Project rules and protected files are out of the agent's reach**
  (#95). Write/Edit under `hooks.local.d/` is refused, a Bash command that
  appears to modify a protected path (`rm`, `mv`, `sed -i`, a redirect,
  `tee`, `git rm`; `hooks.local.d`, `policy.json`, the constitution, any
  `protected_files.extra` entry) asks first, and committing a rule change
  needs `Protected-Change` and `Approved-By` trailers, also checked by
  `pr-check.sh` in CI.
- **`git.block_bulk_staging`** (default `false`, #71): refuses bulk `git
add` forms at the agent boundary. `project.sh` lists new settings like
  this one on the first upgrade that ships them and never writes
  `policy.json`.
- **Install hygiene** (#73). Doctor fails when a registered gates command's
  skill is a symlink (a `--dev` install), dangles, or is missing, and flags
  a `--dev` install and installed extension scripts without the execute
  bit. `project.sh` reports vendored paths missing from `.prettierignore`
  in repos that use prettier, and `--add-lint-ignores` appends them.
- **The git boundary is proven, not assumed** (#74). The projected git hooks
  answer `GATES_PROBE=1` with a marker before reading any policy. Doctor and
  `project.sh` run a gates-owned hook (the stub) with it and fail when the
  marker does not come back. A hook another tool owns is checked statically
  (the gates call-through in `.husky/<hook>`, `lefthook.yml` or
  `.pre-commit-config.yaml`) instead of being run, because running it would
  also run that tool's steps; `--probe-git` runs the full chain on request.
- **Hook-manager adapters** (#74). With husky, lefthook or the pre-commit
  framework, `project.sh` adds the gates entry to that tool's own
  configuration (`.husky/<hook>`, a `lefthook.yml` block, a `repo: local`
  item in `.pre-commit-config.yaml`) with `--wire-manager`, and only where
  the append is certainly valid; otherwise it prints the entry. It never
  edits the files those tools generate. Before 0.4.0, init appended a
  call-through to whatever file sat in the hooks directory, which the next
  `husky`, `lefthook install` or `pre-commit install` overwrote.
- **`doctor --installed-only`** (#74) checks the installed extension alone,
  for an install with nothing projected yet. Doctor also fails on a
  half-done upgrade (extension removed, runtime still projected) and on a
  registry that disagrees with the installed copy.
- **A half-done upgrade is detected.** If `specify extension remove` ran
  but `add` did not, `bash .specify/gates/project.sh --check` says so and
  prints the command that finishes it.

### Changed

- **The standalone "Claude" refusal names `git.ai_branding.allow_phrases`**,
  and the README documents the message rules, the agent attribution
  setting, and the `allow_phrases` entry for a repo that integrates a
  provider (#74).
- **The file hook asks instead of blocking on a name alone** (#71). A
  sensitive word in a file name (`secret`, `token`, `password`,
  `credentials`, `keystore`) now asks for confirmation; exact credential
  names, keys, certificates (now including `*.jks` and `*.keystore`) and
  `.env` files still block.

- **One documented upgrade path** (README "Upgrade", `/speckit.gates.upgrade`):
  verify the versioned zip (checksum and cosign), remove and add the
  extension, diff the install against the verified zip, then run
  `project.sh`. `specify extension add --from` verifies neither. Without
  cosign on the machine, the signature can be checked on another machine
  and tied to the local zip by its sha256; skipping it is only ever the
  maintainer's explicit choice.
- **The init self-test uses the canaries** for the agent hooks, so the
  live command hook no longer refuses the self-test's own probe.
- **Git hooks owned by another tool are left alone.** When
  `core.hooksPath` is set or a non-gates hook exists, `project.sh` prints
  the call-through line to add instead of editing that tool's files.
- **`extension.yml` declares every tool the runtime needs**: git is now
  required, and python3 and cmp are listed (doctor already checked them).
  The internal `MIGRATION-NOTES.md` (the extraction log from the
  predecessor project) is removed.

### Fixed

- **Without python3 the PR hook refuses only possible PR commands**
  (T050 container matrix). It refused every command whose text named a PR
  command, so `git commit -m "fix: handle gh pr create"` and any `gh api`
  call were blocked. It now lets through a command where `gh`/`glab` is
  not at a command start, and a `gh api` call that names no pulls
  endpoint; every PR command form is still refused.
- **A pattern after a leading `**/` matches top-level paths** (#220).
  The shared glob matcher compared the rest of a `**/` pattern as a
  literal, so `**/*.md` missed `README.md` and `**/.claude/mind.*` missed
  `.claude/mind.mv2`. `spec.snapshot_exclude`, `spec.exclude` and
  `protected_files.extra` in protect-files (an entry such as
  `**/secrets/*.json` did not protect a file at the repository root from
  the agent) now match as documented.
- **The rm guard ignores Markdown in a quoted heredoc** (#218).
  `cat > notes.md <<'EOF'` with an rm example in its body was refused,
  and a slash before the closing backtick of inline code was read as the
  root path.
  A quoted heredoc body, a literal `git commit -m` message and a literal
  `gh` `--body`, `--title` or `--notes` value are now data, and a backtick
  ends an rm segment. A heredoc fed to a shell or interpreter still counts.
- **`grep -n rm <path> > /dev/null` is no longer refused** (#205). A
  redirect target is not an rm argument, so `/dev/null` after `>` or `2>`
  no longer reads as an absolute rm target.
- **CI scans the pull request's commits for secrets and forbidden files**
  (#212). Commits made by `cherry-pick`, `rebase`, `am` or `revert` run no
  commit hook, and no boundary scanned them. `pr-check.sh` now runs the
  `pre-commit` scan, with the same rules (now `lib/secrets.sh`, shared by
  both), over the files each commit in the range adds or changes, renames
  included. A secret added and removed within the range still fails: it is
  in the pushed history.
- **`verify.sh` without `--boundary` warns instead of refusing** (#216).
  A 0.3.6 caller such as `"gates": "bash .specify/gates/verify.sh"` broke
  on upgrade. It now runs as in 0.3.6 (every gate, boundary
  `unspecified`) with a stderr deprecation warning naming
  `--boundary agent|git|ci`; `GATES_POLICY_FILE` is ignored for such a
  run. `project.sh` and doctor name callers in `package.json`, Taskfiles
  and Makefiles that omit `--boundary`.
- **A project rule's timeout covers what the rule started** (#189). A
  rule that exited after starting a background child (`(sleep 25) &`,
  `nohup … &`) made the hook wait for the child, past the timeout or
  forever, since the child held the captured stderr pipe. The rule's
  stderr now goes to a file, its process group is stopped when it exits
  or times out, and a rule that leaves a process running refuses, as an
  accept block does. A non-numeric `GATES_LOCAL_TIMEOUT` disabled the
  timeout; any value that is not a whole number above 0 now refuses.
- **`GATES_POLICY_FILE` no longer drops gates at the git and CI
  boundaries** (#196). Set on a commit it replaced the whole policy, so the
  lint gates vanished without a `skipped` line and the canaries passed
  unblocked. The git hooks, `verify.sh --boundary git|ci` and
  `pr-check.sh` now ignore it and say so; at the agent boundary it still
  applies and is reported in the text, `--json` and the attestation
  (`policy_override`). validate-bash asks before a command sets
  `GATES_POLICY_FILE`, `GATES_SKIP`, `GATES_ALLOW_MAIN_COMMIT`,
  `GATES_RUNTIME_DIR` or `GATES_TEST`, and `GATES_SKIP=1` now prints that
  the quality gate did not run.
- **Renamed and typechanged files are scanned for secrets** (#186).
  `pre-commit` (and `pre-merge-commit`) listed staged files without
  renames or typechanges, so `git mv settings.txt .env`, a rename with a
  small edit adding a key, or a symlink replaced by a file holding one
  was committed unscanned. Renames now count as their new name, and
  typechanges are scanned.
- **An unstaged policy edit no longer lifts the trailer-off refusal**
  (#188). The hooks turned `git.protected_change_trailer` on when the
  working-tree policy had it on, so re-enabling it without staging that
  edit let a refused protected commit through. The switch is now read
  from the staged policy and `HEAD`'s (the working tree only when neither
  carries a policy).
- **The PR hook checks `gh pr new`, `glab mr new` and a leading `-R`**
  (#192). `validate-pr.sh` matched only `gh pr create|edit` and
  `glab mr create|update` spelled exactly, so the `new` alias and a
  `-R`/`--repo` flag before the subcommand (`gh -R o/r pr create`) let an
  unchecked title and body through. Both are now recognized.
- **Agent hooks: a missing prettier is a skip, and fewer false asks**
  (#195). With `post-edit.severity: error` and prettier not installed,
  every `.md` edit failed as a tool failure (bare `npx` fails without
  prettier) while `verify.sh` reported `[skipped]`; the formatter now
  resolves prettier as `verify.sh` does and skips with a note.
  `grep -n rm <protected path>` and a commit message naming a protected
  path no longer ask. The docs now say that the Stop hook lets the stop
  right after a refusal through (`stop_hook_active`).
- **Symlinks inside the project no longer bypass the file hook** (#193).
  `protect-files` compared only the path as written, so a link such as
  `gdir -> .specify/gates` or `pol.json -> policy.json` made a protected
  file editable. Every rule now also judges the fully resolved real path
  (file and parents, with and without jq), hard links to protected files
  are recognized, and `validate-bash` asks for an `ln` that links to or
  through a protected path.
- **A Write or Edit to the constitution asks instead of being refused**
  (#200). `/speckit-constitution` and `/speckit.gates.constitution` write
  `.specify/memory/constitution.md` as one of their steps, and the file
  hook refused that write with no way through. It now asks, under any
  policy; `policy.json`, `hooks.local.d` and the contract artifacts stay
  refused.
- **validate-bash catches more command variants** (#194). A `>|`
  redirect, `sed --in-place`, split quotes (`pol""icy.json`), a variable
  in front of the file name, `--out` to a protected path and a glob
  `extra` entry with no literal prefix (`**/*.lock.md`) now ask. Force
  pushes with a `+ref` refspec, `--force-with-lease` or `--mirror`,
  `git checkout -f`, `git switch -f`/`--discard-changes`, `git rm` of the
  whole tree and `git stash clear` are refused; a remote branch deletion
  and a hook manager's skip variable (`HUSKY=0`, `LEFTHOOK=0`, `SKIP=`)
  ask. The docs now call the Bash checks heuristics, with the git hooks
  and CI as the backstop.
- **validate-bash resolves relative protected paths against `cwd`**
  (#191). Claude Code keeps the Bash working directory between calls, so
  after `cd .specify/gates` a later `rm policy.json` changed the policy
  without an ask (jq and raw mode alike). The hook now reads protected
  paths relative to the input `cwd` too, also under another spelling of
  the project root, and asks for any change made from inside a protected
  directory.
- **Emoji are checked in the whole commit message** (#190). commit-msg
  checked emoji in the subject only; it now checks the body too, after
  dropping comment lines and the scissors section. The docs now say
  which forms `git.block_bulk_staging` refuses; `git add -u`,
  `--renormalize` and `git commit -a` stay allowed, since they stage
  only tracked changes.
- **Commits made without commit hooks ask first** (#187). Like
  `git revert`, the only one documented, `git cherry-pick`, `git rebase`
  and `git am` create commits without running `pre-commit` or
  `commit-msg`; validate-bash allowed all four. It now asks before each
  (also `--continue` and `--skip`), naming the CI boundary as the only
  check, and the docs list all four.
- **Small gates findings from RC3** (#199). `verify.sh --accept ""` is a
  usage error (exit 1) instead of a full run. `--dry-run` lists the `parity` gate. prettier checks a
  tracked file even when `.gitignore` lists it. In `spec.snapshot_exclude`,
  `cache/` now covers the directory like `cache/**`, and a pattern of only
  `*`, `?` and `/` makes the policy invalid. `constitution.sh align` no
  longer proposes values below the schema minimum, `align` and `check`
  refuse an invalid policy instead of reporting principles active against
  it, and a heading or marker inside a fenced code block is not a
  principle.
- **An accept block can no longer leave a detached process behind**
  (#197). A child that left the block's process group (`set -m`,
  `setsid`, a double fork) kept running after a passing block and could
  switch `core.hooksPath` off seconds later. Blocks now inherit a lease
  descriptor and a `GATES_SPEC_BLOCK` marker; a process still holding
  either after the block exits is stopped and fails it. The read-only
  check also covers skip-worktree and assume-unchanged flags (with a
  content hash of flagged files), `.git/info/` and linked worktrees.
- **Work in another worktree no longer fails an accept block** (#206). The
  read-only check compared every ref and every linked worktree, so a
  commit, a branch switch, or a worktree added or removed in a sibling
  worktree while a block ran failed it. Refs of branches other worktrees
  have checked out, and other worktrees' entries, are now left out; `HEAD`,
  this worktree's branch, tags and branches checked out nowhere still
  count.
- **The CI gates step must be proven, not merely found** (#198). Doctor
  and the constitution `ci` surface still accepted steps that cannot fail
  the pipeline: `verify.sh --boundary ci; exit 0`, `&`, `true || ...`,
  `if ...; then`, a second `--boundary`, `GATES_SPEC_EXEC` in the step
  env, a `workflow_call`-only trigger, GitLab `only: [tags]`,
  `except: [branches]` or workflow `rules: - when: never`, and Jenkins
  `catchError` or `try`. A step now counts only as the bare command (or
  the last line of its script), on a push or pull request trigger,
  without those variables and outside those wrappers; anything else fails
  with what to change. `verify.sh` refuses a repeated `--boundary`.
- **A hook-manager call-through counts only where it can refuse** (#202).
  husky `|| true`, `&`, `echo`, `:` or `true ||`, a lefthook `run:` with
  the call in a shell comment or excluded by `exclude_tags:`, and a
  pre-commit `entry: echo ...` all passed the static check. It now counts
  only the gates hook as a whole command whose status reaches git, and
  `--probe-git` also requires the hook git runs to exit non-zero, so it
  proves a refusal reaches git, not only that the hook was reached.
- **`pre-commit install` after projection no longer blocks every commit**
  (#201). The pre-commit framework moves the gates stub to
  `.git/hooks/<hook>.legacy` and runs it first; the stub looked for
  `.specify/gates/hooks/<hook>.legacy` and refused, while doctor and
  `--probe-git` stayed green. The stub now runs the gates `<hook>` under
  that name, `project.sh` refreshes an older moved stub, and doctor
  reports the layout: an older moved stub fails, and a double run (the
  config calls gates too) is named.
- **An unknown `--accept` feature is refused before any gate runs**
  (#179). `verify.sh --accept <name>` with a name that is not a feature
  ran the lint and quality gates first and refused only at the spec gate,
  and under `--dry-run` it was not refused at all. It is now an argument
  error, refused up front (exit 1, and the refusal object under `--json`).
- **Gate sandboxes no longer touch the caller's repository** (#173). Git
  runs hooks with `GIT_DIR` and `GIT_INDEX_FILE` set (absolute in a linked
  worktree); the canary sandboxes and accept blocks that build their own
  git repository then staged, committed, tagged and even set `core.bare`
  in the caller's repository, so no commit could be made from a linked
  worktree. The canary suite clears those variables, and accept blocks run
  without them.
- **A deletion can no longer be held** (#168). `--keep-local` on a
  deleted projected file recorded a hold, which left the hook, library or
  gate that needed it off (a missing agent hook exits 127, which Claude
  Code does not treat as a block) while doctor reported it as kept on
  purpose. Every projected file is needed by a hook, a gate, the canary
  suite or CI, so `project.sh` now refuses the hold, and a held file that
  is missing (from an older holds file) fails `project.sh`, its `--check`
  and doctor (also `--ci`), naming `--take-upstream <path>` to restore
  it. Doctor recommends `doctor.sh --canary` while files are held.
- **The lint gates no longer slow down with every file in the tree**
  (#169). Collecting the files to check started a jq process per file
  per tool, gitignored and unmatched files included, so a few thousand
  build or note files added minutes to every commit and Stop hook. Each
  tool's globs are now read once, git lists the files (tracked files
  plus untracked ones it does not ignore), and matching stays in bash.
  The same files are checked as before.
- **CI wiring checks no longer accept steps that enforce nothing** (#171).
  Doctor's CI drift check and the constitution `ci` surface took
  `echo bash .specify/gates/verify.sh ...`, `|| true`,
  `continue-on-error: true`, `--dry-run`, an earlier `exit 0`, a
  `workflow_dispatch`-only workflow, hidden, manual or `when: never`
  GitLab jobs and Jenkins `when { expression { false } }` stages as live,
  and reported a job under `if: false` or `verify.sh --boundary git` as a
  `[rec]` only. These are now not live, and a pipeline that calls
  `verify.sh` without a live `--boundary ci` step fails. What a text check
  cannot see (heredocs, wrapper scripts, computed conditions) is listed in
  how-it-works; the CI run's log is the proof.
- **Constitution `policy` markers on lists and objects work** (#171). A
  list or object value always reported `missing`, and `align` proposed
  `set ... = non-false`, which never converged. A non-empty list or object
  is now present, `expect` on a list means it contains that entry (on an
  object, that key), and proposals follow `policy.schema.json`; a marker
  no valid policy can satisfy is reported as an annotation to fix.
- **`policy.json` and the constitution are built-in agent protection**
  (#165). With jq, both hooks protected them only through
  `protected_files.extra`, so a policy with an empty or missing `extra`
  let the agent delete or rewrite them. protect-files now refuses edits to
  both and validate-bash asks before changing them, with and without jq,
  whatever `extra` says. A malformed or invalid policy makes validate-bash
  ask before any change, as protect-files does. `extra` entries are now
  matched under any spelling of the project root (`/tmp` and
  `/private/tmp`, a symlinked checkout, `../proj/...`).
- **The agent hooks catch common command variants** (#170). validate-pr
  refuses a title or body it cannot read literally (a variable, a command
  substitution other than the `cat <<'EOF'` heredoc, `-tfeat`, a repeated
  `--body`) and reads `--body=x` and unquoted words; it now also checks
  `gh api` calls on a pulls endpoint. validate-bash refuses
  `git checkout -- .`, `git restore :/`, `git clean --force` and similar
  spellings, asks for `/bin/rm`, `\rm`, brace and backslash spellings,
  `sh -c`, `eval`, `xargs rm` and interpreter one-liners on a protected
  path, and treats backticks, `xargs git add` and `cd dir; git add sub`
  as bulk staging. commit-msg exempts `fixup!`/`squash!`/`amend!` only
  before the subject of an existing commit, and the PR rules refuse
  "Made with", "Generated by" and re-spaced variants of the Claude Code
  footer.
- **Accept blocks no longer act on the repository being committed**
  (#164). The git boundary ran them with git's hook environment
  (`GIT_DIR`, `GIT_INDEX_FILE`), absolute in a linked worktree, so a
  block's `git init` in a temp directory reinitialized the main repository
  as bare and its `git add` overwrote the commit's index. Blocks now run
  without those variables.
- **`pr-check.sh` no longer passes on a broken base policy, and CI runs
  the base's copy** (#166). An invalid base policy read as an empty rule
  set, so an undeclared constitution change passed; it now fails the step
  (exit 2) and names the problem. A base with no policy (the adoption PR)
  is checked against the PR's own policy with `policy.json`, the
  constitution, `hooks.local.d` and the contract artifacts protected
  regardless. The CI templates extract `pr-check.sh` and `lib/` from the
  base revision and run them against the PR checkout through the new
  `GATES_RUNTIME_DIR`, so a PR that replaces `pr-check.sh` is still
  judged by the base's copy. Re-project the CI template to pick this up.
- **Accept blocks can no longer switch off the git boundary** (#164). The
  read-only check saw only the working tree, so a block could set
  `core.hooksPath`, rewrite a hook, commit, tag or write gitignored files
  and still pass. It now also covers git config, the hooks directory,
  `HEAD` and refs, and ignored files, naming what changed. The block's
  process group is stopped after every block, and a block that leaves a
  process running fails. `GATES_SPEC_EXEC` no longer drops the spec gate
  silently: it is reported as `skipped` with the reason, and validate-bash
  asks before a command that sets it. New `spec.snapshot_exclude` exempts
  untracked or ignored paths another process writes during the run.
- **Hook-manager wiring is checked per hook** (#167). The static check
  counted a gates call-through anywhere in any manager's config: under
  lefthook's `pre-push:` or a skipped job, in a pre-commit item staged for
  another hook, or in a stale config of a manager that does not own the
  hooks. It now reads only the owning manager's config, where it runs for
  that hook. lefthook's `pre-commit` entry now runs with nothing staged,
  so empty commits and amends on `main` are refused (an entry written
  before this is reported until it gets `files:` and `{files}`); `--wire-manager` no
  longer creates `lefthook.yml` next to a `lefthook.toml`/`.json`/`.jsonc`;
  doctor fails when a manager config calls gates but git runs no hook for
  it; `--probe-git` runs only lefthook's gates job, without `--force`; and
  a husky line after `exec <command>` or `if ...; then exit` no longer
  counts.
- **The git hooks refuse a branch whose runtime was never projected**
  (#159). In a clone that tracks `policy.json` but gitignores the runtime,
  commit-msg took the missing `.runtime-version` for a pre-0.3.4 runtime
  and let a non-conventional message through with a warning, and
  pre-commit skipped the protected-file check. Both hooks now refuse when
  `.specify/gates` is tracked and their libraries are missing, and name
  `bash .specify/extensions/gates/runtime/project.sh`. A runtime whose
  `.runtime-version` is older than 0.3.4 still commits with the warning;
  a branch from before adoption is still skipped.
- **`sync --update` no longer fails on the committer's name** (#159). A
  name the message rules refuse (a branding term, or a standalone
  "Claude") went into the `Approved-By` trailer, so commit-msg refused the
  update. The approver is now the first value the rules accept: the
  committer name, the local part of the committer email, or
  `the committer of this commit`.
- **Degraded hosts get messages that name the cause** (#122). Without jq,
  doctor reported an interrupted install because it could not read the
  registry; it now says the install state was not checked. Without
  python3, the PR-hook canary names python3 instead of calling the hook
  broken. Without git, `project.sh` says git is not installed instead of
  asking for `git init`, and doctor and `pr-check.sh` give an install
  hint. Without `sha256sum` or `shasum`, the contract canary names the
  tool instead of reporting a sandbox setup failure. Doctor now checks
  `cmp` and a SHA-256 tool, which `project.sh` needs. With a read-only
  `.specify/gates/`, `verify.sh` prints one warning that the run left no
  evidence instead of a shell `Permission denied` line, and doctor fails
  because attestations cannot be written. README "Requirements" says
  what a missing policy-enabled linter does: every boundary passes with
  that gate `[skipped]`, while doctor and the canary suite (and so a CI
  job from the templates) fail.
- **Doctor can run as a CI step** (#148). A CI checkout has no git hook
  stubs, so doctor reported the projection as not current. `doctor.sh
--ci` leaves out the git hook wiring and the git boundary section and
  runs every other check.
- **CI and test follow-ups from the 0.4.0 fixes** (#148). The GitLab
  template ran `node:22-slim`; it now runs `node:26-slim`, the major the
  GitHub template and this repository's CI use, and a parity test keeps
  them aligned. This repository's CI ran its own copy of the shellcheck
  installer with its own checksum file; it now runs the shipped
  `extension/runtime/install-shellcheck.sh` and `shellcheck.sha256`, and
  the copy is gone. `tests/test-doctor.sh` no longer fails two
  constitution cases on a host without `node_modules` (doctor now always
  runs; only the exit-code case skips), and `tests/test-hooks.sh` projects
  the runtime its PR-hook and commit-msg cases need into a fixture, so a
  fresh clone passes without projecting first. The bulk-staging docs in
  `docs/how-it-works.md` and `/speckit.gates.init` list every form the
  hook refuses.
- **The test suite passes on a host without python3** (#120). The GitLab
  "no curl" case assumed python3's `urllib` as the fallback fetcher; it
  now skips visibly without it, and a new case checks that with neither
  curl nor python3 a truncated description fails closed.
- **A fresh init no longer fails before the user does anything wrong**
  (#119). `/speckit.gates.init` installs the pinned linters before it
  projects, so the canaries no longer report a missing prettier as a
  broken gate, and the report gives the `Protected-Change` and
  `Approved-By` trailers the adoption commit needs (README "Install" says
  so too). The README upgrade steps download into a temp directory instead
  of the project root, and `policy-infer.sh` prefixes its summary with its
  own name.
- **Installing no longer warns about `policy.json`** (#118). The manifest
  declared `policy.json` as a config template, which Spec Kit 1.x refuses
  to scaffold (it keeps only `<id>-config.yml` files), so every install
  printed "Config templates not scaffolded". The policy lives at
  `.specify/gates/policy.json` and `/speckit.gates.init` seeds it; the
  manifest no longer declares a config file.
- **The CI templates install the pinned shellcheck, and Jenkins installs
  its linters** (#138). The GitHub and GitLab templates installed the
  distro shellcheck (0.9.0), which the parity gate rejects against a
  `.tool-versions` pin. They now run `.specify/gates/install-shellcheck.sh`,
  projected with the runtime, which installs the pinned version for the
  runner's OS and architecture and refuses a download that does not match
  `shellcheck.sha256` (`--update` pins another version in
  `shellcheck.local.sha256`); without a pin they fall back to the distro
  package. The Jenkins fragment ran no `npm ci` and installed nothing, so
  on a bare agent it passed having linted nothing; it now installs both.
  A new `markdown` canary proves the markdownlint gate blocks and, like
  the format and shell canaries, fails the run when the policy enables
  markdownlint but it is not installed, so every template's canary step
  is red when a policy-enabled linter is missing.
- **Accept blocks can no longer write to dirty files unnoticed or outlive
  their timeout** (#136). The read-only check compared `git status` lines,
  which do not change when a block writes to a file that is already
  modified or untracked, the usual state at the agent boundary. It now
  also hashes the content of every such file, so any write fails the block
  naming the path. Outside a git work tree a block now fails closed
  (`cannot check for mutations: not a git work tree`) instead of running
  unchecked. A timed-out block runs in its own process group, and the
  watchdog stops the whole group (TERM, then KILL), so a child process can
  no longer keep running and writing after verify has returned.
- **A PR can no longer relax the rules its own text is judged by**
  (#147). `pr-check.sh` read the message rules (AI-isms, branding,
  conventional title) from the PR head, so a commit in the PR could turn
  them off for its own title and description. With a range, they now come
  from the base's policy, like the protected-change check.
- **`pr-check.sh` can no longer be switched off by the PR it checks**
  (#123). The protected-change check read the policy from the PR head, so
  a `--no-verify` commit setting `git.protected_change_trailer` to `false`
  passed its own undeclared `policy.json` change, and it skipped merge
  commits entirely. The rules now come from the policy at the base;
  `policy.json` and `hooks.local.d/**` are always checked; and a merge
  commit is checked for the paths it changes against every parent.
- **The PR message rules refuse the agent attribution line** (#140). The
  README promised that Claude Code's default PR line is refused, but only
  its emoji was: "Generated with Claude Code", plain or as a markdown
  link, passed. PR text (the agent's PR hook and `pr-check.sh`) now
  refuses it, matching the commit-side `Co-Authored-By` rule.
- **Holds and project rules behave as documented** (#132).
  `--take-upstream` on a held file replaces it and releases the hold;
  paths with spaces or a
  leading `./` work, and naming one path for both flags is refused. The
  plan names each lost execute bit and what a wrong `.runtime-version`
  said. Doctor flags a held file whose upstream copy changed since the
  hold. A `hooks.local.d` rule that is a dangling symlink refuses, a rule
  still running after 10 seconds (`GATES_LOCAL_TIMEOUT`) is killed with
  everything it started and refuses, and a rule that ignores a large tool
  call on stdin no longer turns it into a refusal. On Linux, a tool call
  over 128 KB no longer makes every local rule refuse: it was exported into
  the rules' environment, which the kernel rejects.
- **An invalid policy no longer makes every boundary pass** (#124).
  `verify.sh` validates the policy it enforces (`policy.json`, or
  `policy.effective.json` in a contract repo) before any gate runs and
  refuses a malformed or schema-invalid one with exit 1 and the
  validator's errors, as it does a missing policy. Before, `{}`, a
  severity of `Error`, a `spec.timeout_s` of `"abc"` or an
  `attestation.max_records` of `0` silently dropped or weakened gates and
  commits landed. The Stop hook still lets the session stop and names the
  errors; protect-files asks, the format hooks format nothing, doctor
  reports `[MISSING] policy is invalid` instead of linters "not enabled",
  and `project.sh` refuses to project (exit 2). The validator now runs in
  one jq pass and also rejects what the schema already did: a hook that is
  not an object, non-array `include`/`exclude`, unknown top-level fields,
  an empty file, and more than one JSON document. `verify.sh --boundary`
  accepts only `agent`, `git` or `ci`, and `--boundary` or `--accept`
  without a value is a usage error instead of a raw bash error.
- **`sync --update` builds a branch that passes its own gates** (#135).
  The update branch moved the pin but left `extends.version` in
  `policy.json` at the old version, so the branch's pre-commit refused the
  commit ("extends declaration changed since the last sync"), the command
  exited 2 and left an empty `gates/baseline-<v>` branch that blocked
  every retry. The branch now sets `extends.version` (that value only)
  together with the three artifacts, the commit carries its own
  `Protected-Change` trailers (`Approved-By` is the git committer running
  the update), and a refused commit removes both the worktree and the
  branch. The commit body's delta now classifies every change: added
  include globs and raised severities as strengthened, added exclude globs
  and lowered severities as weakened, hooks added or removed as one line
  each. Turning off `git.block_main_commits`, `protected_change_trailer`,
  `conventional_commits`, `forbid_ai_isms` or `block_bulk_staging` is a
  weakened deviation, and `hooks.<name>: null` is one "removed" deviation
  instead of one per field. An overlay that is only `extends`, or a hook
  overlay that sets only the fields it changes, is accepted: the overlay
  is checked for shape and values, the merged effective policy strictly.
  A non-object hook entry is now named instead of silently skipping the
  validation of every hook. `propose` keeps the upstream file's key order
  and indentation, so the proposal diff shows only the deviating values.
- **The policy-contract artifacts are protected files** (#137).
  `baseline.json`, `baseline.lock.json` and `policy.effective.json` decide
  what is enforced, like `policy.json`, but nothing protected them: a
  consistent hand edit (lock digest and effective policy recomputed) passed
  pre-commit, the contract gate, `pr-check` and doctor. All three are now
  built-in protected paths: the agent cannot write them, a Bash command
  that appears to modify one asks, and a commit that changes one needs
  `Protected-Change` and `Approved-By` trailers, checked again by
  `pr-check`. Commit a sync with one `Protected-Change` line per artifact.
- **`sync --update` commits when the delta touches branding terms, and in
  repos with the trailer rule off** (#154). The commit body quoted the
  changed values, so a baseline adding "Copilot" to
  `git.ai_branding.terms` (or any value holding an AI-ism or a
  `Co-Authored-By:` line) made the branch's commit-msg refuse the update.
  Delta lines now name the path with a summary instead of values (`2
added, 1 removed` for lists, `from -> to` for booleans, numbers and
  severities, `value changed` for text); a message that still trips the
  rules falls back to counts only. With `git.protected_change_trailer:
false`, pre-commit refused the protected artifacts outright; it now
  lets through exactly the update commit (on `gates/baseline-<v>`,
  `policy.json` changing `extends.version` alone plus the three
  artifacts, consistent with the pin), and the update always carries
  the `Protected-Change` trailers that `pr-check` requires.
- **Checks no longer miss matches on large input** (#117). Under
  `pipefail`, `echo "$x" | grep -q` read a match as a miss once the input
  outgrew the pipe buffer, so the pre-commit secret scan let a key through
  in any staged file over 64 KB (since v0.1.0), and a large commit touching
  a protected path could not be committed at all. Every such check now
  reads from a here-string, and a package test refuses the pipe form.
  Under the stock macOS bash 3.2 the commit-message checks also no longer
  hang on long messages, and the agent hooks without jq ask on a command
  too long to decode instead of stalling.
- **Commented-out CI steps no longer count as wiring** (#139). Doctor's
  CI drift check and the constitution `ci` surface read a pipeline without
  its comments (`#` in YAML, `//` and `/* */` in a Jenkinsfile) and
  without GitHub steps or jobs under `if: false`, so `# - bash
.specify/gates/canary.sh` or `run: "true"  # bash ...` is a missing
  step. A `ci` principle is enforced only by a pipeline with a live
  `verify.sh --boundary ci` step, plus the named step for `ref=gates`,
  `canary` or `pr` (any other ref must appear in that pipeline), not by
  the word anywhere in a workflow. A `ci:<step>` hold for a step the
  pipeline runs is now a stale hold that fails, and an unknown id gets a
  recommendation to remove it. Policy refs resolve as full dotted paths
  (`hooks.markdownlint.severity`; `markdownlint.severity` still means the
  hook key), and `align` proposes the full path.
- **The format hooks no longer format without a policy** (#111). When
  `policy.json` is missing or the policy loader cannot load, post-edit and
  format-changed print one line saying so and format nothing, instead of
  formatting with no exclude lists under a "legacy mode" notice that
  promised removal at v0.2.0.
- **`on_missing_runner` and `on_missing_tests` are marked deprecated**
  (#112). No gate has read them since the per-language walk was removed.
  They still validate, so existing policies keep working; the schema marks
  them deprecated and doctor recommends removing them.
- **Only `###` headings under `## Core Principles` are principles** (#82).
  Sub-headings under Additional Constraints, Governance and other sections
  are no longer reported as unannotated principles. A `gates:enforce`
  marker outside Core Principles is now malformed (doctor and
  `constitution.sh check` fail and name the line), and a constitution
  without the section is reported as declaring no principles.
- **Branches from before adoption can commit again** (#125). The git hook
  stub treated the `.specify/gates` directory as proof of adoption, but the
  gitignored `attestations.jsonl` survives a branch switch, so every commit
  on an older branch was refused for a missing hook. The stub now asks git
  whether anything under `.specify/gates` is tracked, in `HEAD` or in the
  index.
- **Commit hooks handle empty commits, merges and fixups** (#129). An
  empty or delete-only commit on `main` skipped `git.block_main_commits`,
  because pre-commit exited on "nothing staged" before the branch check; the
  check now comes first. A merge commit (recognized by `MERGE_HEAD`) and
  `fixup!`, `squash!` and `amend!` subjects skip the Conventional Commits
  rule, so `git merge --no-edit` and `git commit --fixup` work; every other
  message rule still applies. A merge needs a `Protected-Change` trailer only
  for a protected path that differs from every merged parent. An amend that
  drops a commit's trailers is caught by `pr-check.sh`, and `git revert`
  runs no commit hooks; both are now documented as covered in CI.
- **The git hooks are fast on large commits** (#133). Protected-path
  matching forked a `basename` per staged path and pattern, and the secret
  scan ran one `git show` plus six `grep` processes per file, so a
  1500-file commit took tens of seconds per hook. Matching now runs in one
  pass without subprocesses, and the scan reads the staged content with one
  `git grep --cached` per rule. Same rules, same one-line-per-file report.
  File names with spaces are now scanned as one file (they were split into
  words and skipped), and a scan that cannot read the index refuses the
  commit instead of passing it.

- **The file and command hooks never silently allow** (#83). Without jq,
  or for input that isn't valid JSON, `protect-files.sh` and
  `validate-bash.sh` read the path or command in raw mode, and every
  built-in block rule still applies. When a hook can't decide, it returns
  a PreToolUse "ask", so you confirm the call. That covers
  `protected_files.extra` without jq, an unparseable `policy.json`, a
  policy library that won't load, an encoded command, a missing
  grep/sed/tr, and an internal error. They used to allow everything in
  those states. A benign command is still allowed without jq, so the
  agent can install it. Doctor keeps failing until jq is installed, and
  the `bash` and `protect` canaries now also run without jq.
- **The Bash hook catches more ways around its checks** (#130). A project
  rule in `hooks.local.d/validate-bash` now runs before a shipped "ask",
  so its refusal wins. A protected path changed through a parent
  directory (`rm -rf .specify/gates`, `find … -delete`), after a `cd` or
  `git -C` into one, or spelled with `./`, `//`, `/./`, `"$PWD"`, the
  absolute project path or other letter case now asks. Under
  `git.block_bulk_staging`, `git stage`, `env`/`command`/`GIT_DIR=…`
  prefixes, `git --no-pager add`, quoted or escaped directory names,
  `"$PWD"`, quoted globs and pathspec magic (`':(top)'`) are refused, and
  an argument the check cannot resolve asks. A command that names a
  secret file the file hook refuses (`cat .env`) asks, and so do hook
  bypasses (`--no-verify`, `git commit -n`, a `core.hooksPath` setting).
  `git.ai_branding.allow_phrases` now ignore case, as the terms always
  did.
- **A missing jq or git no longer lets a violation through** (#121).
  `pr-check.sh` without jq read an empty protected list and passed an
  undeclared protected change; it now exits 2 and names the missing tool.
  `verify.sh` without git skipped the spec gate's check that an accept
  block left the tree unchanged; it now refuses (exit 1, as without jq).
  Without jq, the Bash hook now checks `policy.json` and the constitution
  as well as the project's rules, reads a plain `protected_files.extra`
  list, and asks on any change when it cannot read that list. It also
  asks, instead of guessing, when the input holds more than one `command`
  field or none. The README now says plainly that the Stop hook lets the
  session end when `verify.sh` cannot run, and what still enforces.
- **The file hook sees through path spellings** (#131). `protect-files.sh`
  matched the raw path, so `.specify/gates/./policy.json`,
  `.specify//gates/policy.json`, `.specify/gates/lib/../policy.json` and,
  on case-insensitive APFS, `.specify/gates/POLICY.json`, `.ENV` or
  `Package-Lock.json` were written. It now resolves `.`, `..` and `//`
  before matching, makes a path under the project relative to it, and
  compares ignoring case.
- **Generated hook files no longer fail the lint gates** (#126). With
  husky v9 every commit failed: the shellcheck gate linted husky's
  generated, gitignored `.husky/_/husky.sh`, which CI never sees. The
  `none` orchestrator now skips untracked files git ignores, so the local
  gates check what CI checks; a tracked file is still checked when an
  ignore pattern matches it. New policies also seed `.husky/_/**` in
  `shellcheck.exclude`.
- **`doctor --probe-git` works with the pre-commit framework and
  lefthook** (#127). The probe passed the message file to both hooks, and
  the pre-commit framework's `pre-commit` hook refuses any argument; now
  only `commit-msg` gets it. lefthook skips its jobs while nothing is
  staged, so the probe calls its hook with `--force`. A skip that still
  happens is reported as such instead of "no probe answer".
- **Hook-manager wiring no longer breaks configs or reports a dead
  call-through as wired** (#128). `--wire-manager` treats a quoted
  lefthook key (`"pre-commit":`) as an existing block instead of adding a
  duplicate, prints the pre-commit item instead of appending it when
  `repos:` is a flow list (`repos: []`), and no longer appends to a husky
  script with a top-level `exit`. The static check (doctor and
  `project.sh`) ignores commented lines and lines after a top-level
  `exit`, and the printed call-through says to put it before any `exit`.
  The summary lists only entries actually appended, and the by-hand text
  says to merge into an existing block. Doctor's hook check reports a
  hook as delegating only when it calls `.specify/gates/hooks/<name>`, not
  when it mentions "gates". The full `doctor.sh` on a dormant install now
  fails and says the runtime is not projected, instead of reporting the
  policy's linters as not enabled.
- **A local `git merge` runs the pre-commit checks** (#148). git runs
  `pre-merge-commit` and `commit-msg` for a merge commit, never
  `pre-commit`, so a merge into `main` skipped the protected-branch block
  and the secret scan. The stub is now installed as `pre-merge-commit`
  too, and the projected `pre-merge-commit` hook runs the pre-commit
  checks. A branch whose runtime predates it falls back to its
  `pre-commit` hook. `--wire-manager` adds the entry for husky, lefthook
  and the pre-commit framework, and doctor says when git is older than
  2.24, which never calls the hook.
- **protect-files asks when raw mode cannot tell which file is edited**
  (#148). Without jq, an input with two `file_path` keys was judged by the
  last one and an input with none was allowed. Both now ask, as
  validate-bash does for its command.
- **`--wire-manager` reports a hook awaiting its install command as
  pending** (#148). After adding a lefthook or pre-commit framework entry,
  `project.sh` probed `.git/hooks/<hook>`, which only that tool's install
  command creates, and printed `FAILED: git probe: ... does not exist`. It
  now says the hook is pending until `lefthook install` or
  `pre-commit install --hook-type <hook>` runs (exit 1: wiring needs the
  maintainer), and doctor names that command until the hook exists.
- **husky 8 hooks created by `--wire-manager` run, and the shellcheck pins
  stay in the project** (#159). Under husky 8 (`core.hooksPath=.husky`)
  git runs `.husky/<hook>` itself, and `--wire-manager` created that
  script without the execute bit, so git skipped it while `project.sh`'s
  static check passed. A created script is now executable; an existing
  one without the bit keeps its mode, and the git check fails naming the
  `chmod +x` fix. `install-shellcheck.sh --update` wrote
  `shellcheck.local.sha256` next to itself, which in the spec-gates
  source tree is the packaging source `extension/runtime/`; it now always
  writes the project's `.specify/gates/shellcheck.local.sha256`, with the
  project root taken from the script's own work tree, not the working
  directory. CONTRIBUTING.md describes how a maintainer bumps the shipped
  pin. The coverage CI job installs the pinned, checksum-verified
  shellcheck instead of the distro package.
- **Small RC2 findings** (#172). `verify.sh --json` prints one
  `{"result":"refused",...}` object when it refuses to run (bad
  arguments, no jq or git, a missing or invalid policy) instead of
  nothing. `policy-infer` reports the synthesized policy only after
  writing it and exits 5 when the write fails. `install-shellcheck.sh`
  takes an unknown flag as a usage error, not an install directory. The
  contract gate names a missing SHA-256 tool instead of claiming
  tampering; doctor without jq no longer lists every linter as "not
  enabled" and says that no gate runs; canary without git names git;
  `project.sh --check` exits 1 when git is missing. The commit that turns
  `git.protected_change_trailer` off passes with its trailers. In
  `sync --update`, the update commit's gate sees the project's
  `node_modules`, added `ai_branding.terms` count as strengthened,
  `_`-prefixed keys are not an enforcement delta, and no `Source:` line
  exceeds 100 characters. The release workflow probes the git hooks and
  the shellcheck installer.
- **Small install findings** (#203). doctor refuses an unknown option
  (exit 2) instead of running a plain check, and takes its options in any
  order; `--canary` passes the rest to `canary.sh` and refuses doctor's
  own options. `project.sh --check` now fails, as the full run does, on a
  hook manager whose hooks were never installed, and both fail on a stale
  hold. A held file emptied to 0 bytes is treated like a held deletion. A
  repository git refuses for dubious ownership is named as such, with the
  `safe.directory` fix, and fails. Under lefthook adopted after the gates
  stubs, `project.sh` names the hooks whose stub still runs apart from
  those that run no gates. For a 0.3.x projection, which has no
  `.specify/gates/project.sh`, the half-done-upgrade advice names the add
  command. `install-shellcheck.sh --update` cannot pin releases before
  v0.11.0 (they carry no GitHub digests); this limit is documented, and
  the refusal names the by-hand pin file.

## 0.3.6 — 2026-10-02

### Fixed

- **The PR hook fails closed** once a command is recognized as a PR
  command (`gh pr create|edit`, `glab mr create|update`). A missing jq,
  missing python3 (with `json`), a missing runtime, invalid input, or an
  internal error now blocks the command instead of letting it through
  unchecked (#66).
- **A `--body-file` the PR hook can't read is refused.** That covers stdin
  (`-`) and a file created later in the same command. A leading `~`, `$VAR`
  or `${VAR}` is resolved from the hook's environment first (#65).
- **The emoji rule falls back to perl** when python3 is missing. It refuses
  the message only when neither is usable; it used to skip silently (#66).
- **GitLab: `pr-check.sh` checks the full MR description.** When GitLab
  truncates it, or doesn't expose it (before 16.7), pr-check fetches the
  full text from the API with `GATES_GITLAB_TOKEN` or `CI_JOB_TOKEN`. A
  truncated description it can't fetch fails the job (#67).
- **GitLab: the description fetch works without curl.** It falls back to
  python3's `urllib`, and the GitLab template installs curl. Slim CI images
  have no curl, so a truncated description could never be fetched there.
- **The `rm` guard is narrowed to real root, home and system-path deletes.**
  `echo brainstorm /` and `rm -rf /tmp/<dir>` are no longer blocked. Root
  as a later argument (`rm -rf ./build /`) now is (#68).
- `.specify/gates/attestations.jsonl` is gitignored, as documented: init
  and upgrade write `.specify/gates/.gitignore` while projecting, so the
  entry lands in the upgrade commit, and the runtime adds it on any later
  run that finds it missing (#69).

### Added

- doctor lists python3 (`json`, `re`) as required, and python3 or perl for
  the emoji rule (#66).
- Releases publish `SHA256SUMS`, which works behind proxies such as
  Artifactory that treat a `.sha256` suffix as a checksum query. The ZIP
  ships this `CHANGELOG.md` (#69).

## 0.3.5 — 2026-10-02

### Fixed

- **macOS:** `validate-pr.sh` parses under the stock `/bin/bash` 3.2 again.
  In 0.3.4, every agent `gh pr create` or `gh pr edit` on a Mac was blocked
  with `syntax error near unexpected token` (#63).

### Added

- Tests and canaries run hooks by path, through their shebang, as Claude
  Code and git do.
- A new `prhook` canary requires a clean PR to be allowed and a bad one
  refused (12 canaries).
- A bash 3.2 parse check, and a macOS CI job.

## 0.3.4 — 2026-10-01 (withdrawn)

Withdrawn because of the macOS defect fixed in 0.3.5; its assets have been
removed. Everything below ships in 0.3.5.

### Added

- **Protected files commit through the git boundary with trailers**: one
  `Protected-Change: <path>` per staged protected path, plus
  `Approved-By: <name>` (#47). The trailer is a self-attested declaration;
  real approval needs CODEOWNERS plus branch protection. New key:
  `git.protected_change_trailer`, **default `true`**. Set `false` to keep
  refusing protected files outright.
- **Configurable AI-branding rule** (#52). New keys:
  `git.ai_branding.terms` (default: Anthropic, GPT, OpenAI, Copilot) and
  `git.ai_branding.allow_phrases`. Note that the default refuses Claude
  Code's `Co-Authored-By: … <noreply@anthropic.com>` attribution.
- **PR/MR text** goes through the commit-message rules at every boundary,
  via the shared `lib/message.sh`. `validate-pr.sh` covers `--body-file`,
  `gh pr edit` and `glab mr` (#56).
- **`pr-check.sh`**, a new CI step: it checks the PR/MR title and
  description, and re-checks Protected-Change declarations across the PR's
  commits, including declarations in the description (#53). Re-run
  `/speckit.gates.ci` to add it.
- **Git hooks are installed as stubs** that run the checked-out branch's
  `.specify/gates/hooks/<name>` (#59). Upgrade replaces copied hooks.
- New canaries: `credential`, `protected`, `branding` and `pr`.
- **Runtime dependency:** python3 (with `json`) for the PR hook.

### Changed

- **Hardened CI templates:** read-only token, no persisted credentials,
  concurrency, timeouts, and `npm ci` from the lockfile.
  `/speckit.gates.ci` merges into an existing pipeline (#62).
- Linked worktrees resolve the shared hooks directory everywhere.

### Fixed

- The secret scan no longer flags the runtime itself (#50).
- commit-msg ignores editor comments and the scissors section.
- Branches on an older runtime stay committable under newer hooks (#60).

## 0.3.3 — 2026-07-26

### Fixed

- Projected and vendored files stay out of a consumer's own lint scope
  (#44).
