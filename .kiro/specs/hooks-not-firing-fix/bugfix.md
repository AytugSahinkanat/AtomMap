# Bugfix Requirements Document

## Introduction

The project has three Kiro hooks in `.kiro/hooks/`. Only one of them has ever logged a run to `.kiro/hooks/hook-runs.log`.

- `run-fast-tests.json` ("Run fast engine tests on save", PostFileSave, engine `.py` files): 62 runs logged (47 PASS, 15 FAIL), the last on 1 Dec 2026 at 15:47. It may have stopped too: the fix round of commit b1085d4 (3 Dec 2026) edited `engine/src/atommap/code/errors.py`, `limits.py` and `__init__.py` and logged nothing. It is not yet known whether it still fires at all, or whether edits made by the agent count as a file save or only saves made in the editor.
- `run-tutor-tests.json` ("Run tutor tests on save", PostFileSave, matcher `^.*web[/\\]src[/\\]tutor[/\\].*$`): never logged a run. E58 and later rounds edited `web/src/tutor` and nothing was logged.
- `run-web-tests.json` ("Run web tests after a spec task", trigger `PostTaskExecution`): never logged a run. E59 and later spec tasks ran and nothing was logged.

Findings so far, before any fix:

- The Kiro docs list the v1 trigger names `PostFileSave` and `PostTaskExec` (the legacy name `postTaskExecution` maps to `PostTaskExec`). `run-web-tests.json` uses `PostTaskExecution`, which is not a v1 trigger name. This is the likely cause for the web hook.
- The docs describe PostFileSave as firing when a file is "saved/modified by the agent", with the matcher a regex against the file path. The tutor matcher has the same shape as the working engine matcher, so no cause is found for the tutor hook yet. It must be found by evidence (compare with the engine hook, check the paths the IDE passes, check the hook loads).
- `scripts/hook_tests.py tutor` and `... web`, run by hand on 3 Dec 2026, both work: tutor 95 passed, web 911 passed. Each appended one log line (`file=unknown`, from the hand runs, not from the IDE). The script and the test targets are not the defect. Those two lines are hand runs and must not be counted as hook fires.

Evidence from Kiro's own logs and code (read by the user), added after the findings above:

- Web hook root cause, confirmed. At every Kiro start the IDE log had "[hooks] Hook trigger is not a recognized name ... trigger: PostTaskExecution", so the hook was never registered. Kiro's trigger list has `PostTaskExec` (label "Post Task Execution"). After the rename to `PostTaskExec`, the IDE log at 23:39:48 says "hooks.reload.loaded read 3, registered 3". The rename is the fix.
- Proof attempt for the web hook. Task 3.2 was stuck in progress: `PostTaskExec` fires when a task is marked done, and the sub-agent left the task in progress while waiting for the hook. The task was then marked completed through the task tool. After about 130 s no `atommap-web-tests` line had appeared in `hook-runs.log`, which still had 62 lines. So the IDE log shows the registration, but a logged run of the web hook is not yet proven.
- File hooks root cause. In Kiro's code, `PostFileSave` is fired by the agent's own file edit tool after a write. Shell commands do not fire it, and (per the description) the earlier checks did not reliably fire it either. Today's edits (commit b1085d4 and the L2/L3 checks) went through PowerShell `WriteAllText`, so no file hook fired. The 62 engine runs came from normal file-tool edits. The tutor hook config (trigger `PostFileSave`, matcher tested on three path forms) is not broken. That the earlier rounds' tutor edits did not log is explained by the same mechanism, or it is still open, depending on the tutor proof. Tutor proof result: no line was logged after one sub-agent str_replace edit (add and remove a blank line in facts.ts); the cause is still open.
- The two hand-run `file=unknown` lines were removed from `hook-runs.log` at 23:40:41 at the user's request. The 62-line log is the baseline of real hook runs.

Constraints from the bug report:

- Fix only what is broken.
- Keep the engine hook exactly as it is.
- Prove each fix with one real trigger, from inside the IDE. No faked log line, and no log line written by hand.
- If a trigger cannot be made to fire from inside the IDE, stop and tell the user what was tried.
- Do not commit.
- Project rules apply: `honesty.md` (numbers come from real runs, none invented), `tech` and `structure` (logic in `engine/`, build-time scripts in `scripts/`, run by hand).
- Budget: about 60 credits.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a spec task finishes THEN the system does not run `run-web-tests.json` and logs no `atommap-web-tests` line, because the hook declares the trigger `PostTaskExecution`, which is not a v1 trigger name (E59 and later tasks logged nothing)

1.2 WHEN a file under `web/src/tutor` is edited and saved THEN the system does not run `run-tutor-tests.json` and logs no `atommap-tutor-tests` line (E58 and later rounds logged nothing); the cause is not yet known

1.3 WHEN the agent edits engine Python files (for example `errors.py`, `limits.py`, `__init__.py` in commit b1085d4) THEN the system logged no `atommap-engine-fast-tests` line, and the last logged run is from 1 Dec 2026; it is not known whether the engine hook still fires or whether agent edits count as a file save

1.4 WHEN the hooks are described in the README "Built with Kiro" section THEN the hooks line does not match the real counts in `hook-runs.log`

### Expected Behavior (Correct)

2.1 WHEN a spec task finishes THEN the system SHALL run `run-web-tests.json` through a valid v1 trigger name (`PostTaskExec`) and append an `atommap-web-tests` line to `hook-runs.log`; this SHALL be proven by one real trigger: a one-line spec task in the `hooks-not-firing-fix` spec itself that changes nothing in the app, followed by the new log line

2.2 WHEN a file under `web/src/tutor` is saved THEN the system SHALL run `run-tutor-tests.json` and append an `atommap-tutor-tests` line to `hook-runs.log`; this SHALL be proven by one real trigger: a harmless save under `web/src/tutor` (add then remove a blank line, so `git diff` ends up empty there), followed by the new log line

2.3 WHEN the engine hook's behavior is investigated THEN the system SHALL give evidence whether `run-fast-tests.json` still fires, and whether agent edits count as a file save or only editor saves do, and SHALL leave `run-fast-tests.json` byte-for-byte unchanged

2.4 WHEN the trigger names, matcher format and file paths are checked THEN the system SHALL compare the two broken hooks with the engine hook, check the Kiro hook docs (trigger names, regex matcher tested against the file path, paths the IDE passes), and run `scripts/hook_tests.py` by hand with the `tutor` and `web` targets first, recording whether each logs

2.5 WHEN a trigger cannot be made to fire from inside the IDE THEN the system SHALL stop and report to the user what was tried, and SHALL NOT fake a log line or write one by hand

2.6 WHEN the fixes are finished THEN the system SHALL update the hooks line of the README "Built with Kiro" section with the real counts from `hook-runs.log` (per hook, with hand runs and IDE-fired runs told apart), and SHALL NOT commit

### Unchanged Behavior (Regression Prevention)

3.1 WHEN an engine `.py` file is saved and the engine hook fires THEN the system SHALL CONTINUE TO run the fast pytest suite (`-m "not slow"`) and log it as `atommap-engine-fast-tests`, with `run-fast-tests.json` unchanged

3.2 WHEN `scripts/hook_tests.py` is run with `engine`, `tutor` or `web` THEN the system SHALL CONTINUE TO run that suite, print one summary line, append one line to `hook-runs.log` and exit with the test exit code

3.3 WHEN the existing 62 engine log lines are read THEN the system SHALL CONTINUE TO have them intact, with nothing rewritten, deleted or added by hand

3.4 WHEN the harmless save under `web/src/tutor` is done THEN the system SHALL CONTINUE TO leave `git diff` for `web/src/tutor` empty, and the one-line proof task SHALL CONTINUE TO leave the app code unchanged

3.5 WHEN anything outside the hook files and the README hooks line is considered THEN the system SHALL CONTINUE TO be unchanged (no engine, web, worker or fixture changes), and nothing is committed
