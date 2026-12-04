# Apex Mutation Testing

[![NPM](https://img.shields.io/npm/v/apex-mutation-testing.svg?label=apex-mutation-testing)](https://www.npmjs.com/package/apex-mutation-testing) [![Downloads/week](https://img.shields.io/npm/dw/apex-mutation-testing.svg)](https://npmjs.org/package/apex-mutation-testing) [![License](https://img.shields.io/badge/license-MIT-blue.svg)](https://raw.githubusercontent.com/scolladon/apex-mutation-testing/main/LICENSE.md)
[![Performance](https://img.shields.io/badge/Performance-Dashboard-58a6ff)](https://scolladon.github.io/apex-mutation-testing/dev/bench/runtime/)
![GitHub Sponsors](https://img.shields.io/github/sponsors/scolladon)

## Disclaimer

This project is in its early stages and requires further development.
It provides a solid foundation for implementing additional features and improvements.
You are welcome to contribute by logging issue, proposing enhancements or pull requests.

## TL;DR

```sh
sf plugins install apex-mutation-testing
```

```sh
sf apex mutation test run --apex-class MyClass --test-class MyClassTest
```

## What is it mutation testing ?

Mutation testing is a software testing technique that evaluates the quality of your test suite by introducing small changes (mutations) to your code and checking if your tests can detect these changes. It helps identify weaknesses in your test coverage by measuring how effectively your tests can catch intentional bugs. cf [wikipedia](https://en.wikipedia.org/wiki/Mutation_testing) 

The apex-mutation-testing plugin implements this technique for Salesforce Apex code by:

1. Parsing your Apex class to identify potential mutation points
2. Generating mutated versions of your code with specific changes
3. Deploying each mutated version to a Salesforce org
4. Running your test class(es) against each mutation
5. Analyzing the results to determine if your tests:
   - Detected the mutation (killed the mutant)
   - Failed to detect the mutation (created a zombie)
   - Caused a test failure unrelated to the mutation
6. Generating a detailed report showing mutation coverage and test effectiveness

This process helps you identify areas where your tests may be insufficient and provides insights into improving your test quality.

cf this [idea](https://ideas.salesforce.com/s/idea/a0B8W00000GdmxmUAB/use-mutation-testing-to-stop-developers-from-cheating-on-apex-tests) for more information about the community appetit

## How to use it?

Fast unit tests are crucial for mutation testing as each detected mutation is deployed and tested individually. The plugin generates numerous mutations, and having quick-running tests allows for:

1. Efficient execution of the mutation testing process
2. Faster feedback on test coverage quality
3. Ability to test more mutations within time constraints
4. Reduced resource consumption during testing
5. More iterations and improvements in test quality

The more the test interacts with the database (dml or soql) the more times the test will take

**It never runs against a production org.** Each mutant replaces the class under test on the target org and is the code that org runs while its tests execute; the original is only put back when the run ends. Both commands therefore refuse any org that is not a sandbox, a scratch org or a Developer Edition org — dry runs included, with no flag to override it.

### Test Coverage Requirements

To maximize the benefits of mutation testing, your test class(es) should have very high code coverage (ideally 100%) **AND** meaningful assert. Here's why:

1. **Accurate Metrics**: High coverage ensures the mutation score accurately reflects your test suite's effectiveness.

2. **Meaningful Results**: With high coverage, the mutation test results provide actionable insights about your test quality.

3. **Mutation Detection**: Mutations detection can be optimized by being scoped to code that is executed by your tests. Uncovered code means not relevant mutations for your tests.

Before running mutation testing:

- Ensure your test class(es) achieve maximum coverage
- Verify all critical paths are tested
- Include edge case scenarios
- Validate test assertions are comprehensive

Remember, mutation testing complements but doesn't replace good test coverage. It helps identify weaknesses in your existing tests, but only for the code they already cover.

#### Aggregated Code Coverage Orgs

Some orgs enable **"Store Only Aggregated Code Coverage"** (Setup → Apex Test Execution → Options). With this setting on, Salesforce discards per-test coverage and only retains an org-wide, cumulative coverage rollup.

The plugin detects this automatically by querying `ApexSettings.IsAggregateCodeCoverageOnlyEnabled` via the Tooling API, and switches to aggregate coverage without requiring any flag. Two caveats apply when this mode is active:

- **Slower**: without per-test coverage, every test method runs for every mutant, instead of only the tests that cover the mutated line.
- **Score may be understated**: the aggregate coverage is a cumulative org-wide rollup, so lines covered only by other test classes still count as "covered" but their mutants can never be killed by your test class(es) alone, surfacing as unkillable surviving mutants.
- **Coarser report attribution**: without per-test coverage, the report's `coveredBy`/`killedBy` are class-level rather than method-level — every test class in the perimeter is listed against every mutant it could have run, not the specific method responsible.

**Tip**: use "Clear test data" in Apex Test Execution before running mutation testing to reset the aggregate coverage rollup and get a truer score.

### Dry Run

Before running the full mutation testing process, you can preview the mutations that would be generated using the `--dry-run` flag:

```sh
sf apex mutation test run --apex-class MyClass --test-class MyClassTest --dry-run
```

This runs your test class(es) once to collect coverage data, then lists all mutations that would be generated without deploying any of them. Use it to estimate the scope of mutation testing for your class and verify that relevant mutations are being generated for your code patterns.

In both normal and dry-run modes, the plugin displays a time estimate before starting the mutation loop, showing the estimated total duration along with a per-mutant breakdown of deployment and test execution time.

### Compilability Verification

Before running mutation tests, the plugin deploys the target class to verify it compiles correctly. This step is necessary because Salesforce only validates compilation of the element being deployed, not its dependents. A class can exist on the org in a broken state if one of its dependencies was modified after it was last deployed.

Without this check, all mutants would result in `CompileError`, producing a misleading 100% mutation score. If the target class fails to compile, the process stops early with a clear error message with its compilation details.

This verification also serves as a baseline to measure deployment time, which is used to estimate the total mutation testing duration.

The test-class perimeter is not pre-verified this way: the plugin no longer deploys it up front to prove it compiles. That your test classes compile is a prerequisite you're expected to satisfy — a class that doesn't is instead reported by the baseline test run itself and skipped, rather than aborting the whole command. See [Unusable Test Classes](#unusable-test-classes).

### Multiple Test Classes

A single Apex class is often covered by more than one test class. Pass `--test-class` (`-t`) multiple times, as a comma-delimited list, or mix both — the perimeter is the union either way:

```sh
sf apex mutation test run --apex-class MyClass --test-class MyClassTest --test-class MyClassTest2
sf apex mutation test run --apex-class MyClass --test-class MyClassTest,MyClassTest2
```

Names are trimmed, blank entries are rejected, and duplicates are removed case-insensitively (keeping the first spelling you used) before the org is contacted.

Coverage is the union of every class in the perimeter: a mutation only runs the test methods — from any class — that actually cover its line, and kill/survive results are attributed correctly even when two classes declare a method with the same name. A class in the perimeter that can't be used is named in a warning and dropped rather than aborting the run — see [Unusable Test Classes](#unusable-test-classes).

### Test Suites

A class can also be covered by an Apex test suite. Pass `--test-suite` multiple times, as a comma-delimited list, or mix both — like `--test-class`, the perimeter is the union either way:

```sh
sf apex mutation test run --apex-class MyClass --test-suite MyTestSuite
sf apex mutation test run --apex-class MyClass --test-class MyClassTest --test-suite MyTestSuite
```

`--test-class` and `--test-suite` union into one perimeter, and at least one of them is required — passing neither is an error naming both flags. Unlike class names, suite names are case-sensitive: the org matches them exactly, so a wrong-case name fails as "not found". An empty suite (no member classes) and an unknown suite are told apart, and both fail before any deploy or test run. Perimeter order is the `--test-class` entries first, then the suites in the order you named them, each suite's members ordered by class name. A suite member that can't be used goes through the same reduction as a `--test-class` entry — see [Unusable Test Classes](#unusable-test-classes) — and its warning additionally names the contributing suite(s).

### Namespaced Orgs

`--apex-class` and `--test-class` each accept a bare class name (`MyClass`) or one
namespace-qualified with a dot (`ns.MyClass`). A bare name reaches only the namespace that
owns it — no namespace, in a non-namespaced org; that org's own namespace, in a namespaced
one — so a class in a foreign namespace must be named explicitly with its qualified
spelling. The object-record convention `ns__MyClass` is rejected with a message pointing at
the dotted form instead.

Whether a class can be mutated depends on its manageability, not its namespace: a
namespaced class in an editable or unlocked-package state is still mutable, while a
bare-named class in a closed managed package is not. See [Unusable Test
Classes](#unusable-test-classes) below for how the plugin reports a test class it can't use
for either reason.

### Unusable Test Classes

A perimeter test class that can't be used doesn't abort the run: it's named in a warning and dropped from the perimeter, and the run proceeds with whatever remains. Five reasons are told apart:

| Reason                             | Discovered by                                   |
| ----------------------------------- | ------------------------------------------------ |
| it could not be found on this org   | one batched pre-run query                        |
| it is accessible on this org only under a qualified spelling — re-run naming the qualified spelling | the same pre-run query |
| it is not accessible on this org    | the same pre-run query                           |
| it does not compile                 | the baseline test run                            |
| it contributed no covered lines     | the baseline test run (per-test coverage only)   |

The middle two are easy to conflate but mean opposite things: "only under a qualified
spelling" means the class exists and is usable — you just have to rerun naming it
`ns.ClassName`. "Not accessible" means the class exists but isn't modifiable at all (e.g. a
managed package this org doesn't own) — no rerun fixes it.

Each warning names the class, the reason, and — when the class was contributed by `--test-suite` rather than typed directly via `--test-class` — the suite(s) it came from.

<!-- cspell:ignore MyClasTest -- a deliberately misspelled class name; it is the example -->
This means a mistyped `--test-class` or `--test-suite` member no longer fails the command by itself: `-t NotATestClass`, or a typo like `-t MyClasTest`, now warns and continues instead of aborting. The run fails only once the reduction leaves no usable test class at all, and that failure restates every class that was skipped and why — so a perimeter that's entirely mistyped still surfaces as a clear error rather than a confusing "no coverage" message.

### Test Setup Methods

A `@TestSetup` method can't be re-run on its own — Salesforce only executes it as part of a full test class run — so the plugin never targets it as an individually re-runnable test. It's excluded from the baseline's test-method inventory and never receives its own coverage or mutant attribution; its side effects still run normally as part of every other test method's setup.

### Synchronous Test Execution

Asynchronous test runs draw on the org's `DailyAsyncApexTests` limit (500 per rolling 24h). A mutation testing campaign is inherently test-run-heavy — one run per mutation group, plus the baseline — so a perimeter scoped to a single Apex class can exhaust that limit within a single run. There is no synchronous counterpart limit, and while the async limit is exhausted, `sf apex run test` fails **org-wide**, for every class, with `UNKNOWN_EXCEPTION` — a failure mode that reads as a plugin bug, not a quota.

To avoid that, a run whose payload names exactly one Apex class — including the baseline, whenever the mutation perimeter resolves to a single class — goes through the synchronous Tooling resource instead of the asynchronous one, always. There's no method-count cap and no flag to turn this on or off.

A mutant covered by tests from several classes is run as one synchronous call per class, one after the other, when the baseline timed those tests at one second or less in total; the run stops at the first class that fails. Longer test sets, and the baseline of a perimeter naming two or more classes, stay on one asynchronous run: it executes its classes in parallel, which the synchronous resource cannot do — it takes one class per call and refuses a second run while one is in flight. Measured on a scratch org, such a mutant's run went from about 11 s to about 1 s.

On a class covered by a single test class, this means the **entire** run — baseline and every mutant — costs **zero** `DailyAsyncApexTests` units. Measured against a real org: 12 synchronous runs consumed zero async units, while 3 asynchronous runs consumed exactly 3.

Synchronous execution requires the **View Setup** user permission, which the asynchronous path never needed. If your org user permanently lacks it, the plugin pays exactly one wasted synchronous round-trip for the whole campaign, then skips the synchronous attempt for every later run — the baseline and each mutant — falling back straight to the asynchronous transport. A transient failure (a lock contention, a momentary 503) is retried on the synchronous transport on the next call instead, since it can recover on its own. Either way, the plugin reports the reason only once, the first time it happens, rather than on every fallback.

### Deploy Routes

Each mutant has to be saved on the org before its tests run. The plugin tries three ways of doing that, fastest first, and uses the first one the org serves:

1. **Direct compilation.** One synchronous call to the Apex SOAP API's `compileClasses`, which compiles and saves the class and reports a compile error with the same line, column and message. Measured on a Developer Edition org, a deploy went from 2.5 s and nine API calls to 0.8 s and one; on a scratch org, whose container deploys are quicker, from 1.3 s to 0.9 s.
2. **A metadata container deploy submitted in one request.** The container, the class and the deploy request are created together, then the deploy is polled until it completes.
3. **A metadata container deploy submitted one record per request.** What every version of the plugin has done, and what every backend serves.

A compile error is the answer about that mutant, whichever route it came from: no other route is tried. A route is only given up when the org cannot be reached that way at all (a backend without the Apex SOAP API or without the composite resource, a refused request). The plugin then says so once and skips that route for the rest of the run.

Direct compilation is passed over in two cases, which go straight to a container deploy:

- **The class under test belongs to another namespace than the org's own** (an unlocked package with a namespace, for instance). A direct compile names its class by the source alone, which the org resolves in its own namespace, so such a class is always deployed by its Id.
- **The final rollback**, which names whether the tests should run.

The compile check before the baseline takes the same route as the mutants, so the time estimate reflects it.

Every route saves the class at the API version it already has, whatever version the connection uses: a class saved at 66.0 stays at 66.0 through the compile check, each mutant and the rollback. `--api-version` sets the version of the plugin's requests, not the class's. A class saved at a version the Apex SOAP API no longer serves (31.0 is the oldest it serves today) cannot be compiled directly; the plugin says so once and deploys it through a metadata container, which keeps its version.

### Local Execution With aer

Mutation testing is the worst case for a Salesforce org: one deployment and one test run **per mutant**, hundreds of times, against a remote system with governor limits and API quotas. [aer](https://aertest.com) is a local Apex runtime from October Swimmer, and `aer server` exposes a Salesforce-compatible API — so the plugin can run against it with **no flag and no change in how you invoke it**.

Requires apex-mutation-testing **2.0.0** or later. Versions 1.9.0 to 1.10.0 refuse every class on aer, because aer does not report `ManageableState`.

Point `-o` at a local server instead of an org:

```bash
# 1. Serve your local source (in its own terminal)
aer server force-app/

# 2. Authenticate to it once, like any other org (browser-based; see CI variant below)
sf org login web -r http://127.0.0.1:8080 -a aer-local

# 3. Run mutation testing against that alias
sf apex mutation test run -o aer-local -c MyClass -t MyClass_Test
```

Two things make this worth doing:

**It is dramatically faster.** A 57-mutant campaign that takes minutes against an org completes in about **13 seconds** locally — roughly 0s per deployment and 1s per test run. Nothing is queued, nothing is throttled, and no `DailyAsyncApexTests` units are consumed.

**It mutates your working tree.** Org mode can only mutate what the org already has, so code you have not deployed cannot be tested. `aer server` loads your local source, which means work in progress is testable — and because mutations are applied through the API into the server's own state, **your files are never modified**. Interrupting a run cannot leave a mutated class on disk.

#### Authenticating without a browser

`sf org login web` opens a browser. That is fine on your machine, and impossible in CI. `aer server` can seed a session token at startup, which reduces authentication to two non-interactive commands:

```bash
# 1. Serve your source with a known session token
export AER_SEED_SESSION_TOKEN='00D000000000000!ci'
aer server force-app/

# 2. Store it as an org alias — no browser, no prompt
SF_ACCESS_TOKEN="$AER_SEED_SESSION_TOKEN" \
  sf org login access-token -r http://127.0.0.1:8080 -a aer-local --no-prompt

# 3. Run mutation testing against that alias
sf apex mutation test run -o aer-local -c MyClass -t MyClass_Test
```

The token must be `00D000000000000!` followed by letters, digits, underscores or periods. Both tools read it from the environment — `aer server` from `AER_SEED_SESSION_TOKEN` (or its `--seed-session-token` flag), `sf` from `SF_ACCESS_TOKEN` — so the value never has to appear on a command line or in a process list.

It is a throwaway credential for a server bound to `127.0.0.1`: there is nothing to protect and nothing to rotate. `sf` will warn that `http:` is an insecure protocol, which is expected for a loopback address.

#### Compiler parity

aer's compiler is an independent implementation of Salesforce's, and mutation testing exercises it unusually hard: a mutation tool deliberately generates invalid code, so every mutant is a compiler strictness test. Divergence lands straight in the score, because `CompileError` mutants are excluded from the denominator.

The plugin targets the behaviour of a Salesforce org. Supported backends are an org and the **latest** aer release; older aer releases are not supported. Any divergence found in aer is reported upstream, and a workaround in the plugin is temporary: it is removed once the latest aer release closes the gap.

CI runs the E2E fixture against the latest aer release on every pull request, status for status against the org snapshot. Parity is not guaranteed for every Apex construct. The number you publish or gate on should still come from an org, and a local run that disagrees with an org run on a mutant's status is [an aer bug worth reporting](https://github.com/octoberswimmer/aer-dist/issues).

#### Known divergences

Observed with aer against an org on the same source:

- aer does not enforce `final` on `++` and `--`: the org throws `System.FinalException`, aer runs the statement.
- aer compiles code the org rejects as ill-typed, such as `return new List<T>()` where a `T` is expected, or `String * String`.
- A mutant hot-deployed into a running `aer server` can be reported killed when its tests pass under `aer test` and on a freshly started server.
- Mutant generation differs on private inner classes.

#### Namespaces

aer reports `ManageableState`, and mutability is decided by it exactly as on an org.

#### Licensing

`aer server` requires an aer licence. A trial is available by registering an email address at [octoberswimmer.com](https://www.octoberswimmer.com/tools/aer/subscribe/); without one the server stops after five minutes.

Note this is separate from `aer test`, whose free tier allows 100 test methods per iteration with an unlimited number of iterations.

### Flows

`sf apex mutation flow run` (beta) mutates a record-triggered or autolaunched Flow and scores it with the Flow's FlowTests:

```sh
sf apex mutation flow run -f Account_After -o MySandbox
sf apex mutation flow run -f Account_After -t Sets_Rating --lines 40-60 --threshold 80 -o MySandbox
```

- **Sandboxes, scratch orgs and Developer Edition orgs only.** The command deploys and activates Flow versions, so it accepts an org only when `Organization.IsSandbox` is `true` or `Organization.OrganizationType` is `Developer Edition` (Trailhead playgrounds are Developer Edition orgs). Every other org is refused, dry runs included, and there is no flag to bypass the check. An org with a namespace prefix is refused too: FlowTests cannot be run by name there.
- **API 66.0 or later**, for Test Discovery and for the FlowTest version fields.
- **The org is the source.** The Flow and its FlowTests are read from the org, in their latest version — deploy local changes first; nothing in the local project is read or written, except the optional configuration file. `--lines` therefore refers to the lines of the Flow's XML as retrieved from the org: run with `--dry-run` first to see each mutant's line in the report.
- **Permissions.** The running user must be able to deploy metadata, activate Flow versions, run FlowTests and read `FlowTestResult`. Without the View Setup permission, FlowTests run through the asynchronous test API instead of the synchronous one.
- **API usage.** Each mutant costs about 20 API calls (deploy and its polling, version listings, two activations, a delete, the FlowTest run and two `FlowTestResult` reads): measured on a sandbox, 67 calls for the baseline and two mutants, preparation and restore included. On an org with a 15,000-call daily limit (Developer Edition), that is a few hundred mutants a day.
- **Mutants are live while their FlowTests run.** FlowTests only ever run against the Active version of a Flow, or its latest version when none is Active. So when the latest version is Active, each mutant is deployed as a temporary version and **activated** for the duration of its FlowTests; then the original version is activated again and the temporary one deleted. Like the Apex command, which replaces the class under test, this means a mutant is the live automation in the sandbox for a few seconds at a time. It needs one free slot below the 50-version limit. When no version is Active and the latest is a Draft, the run overwrites that Draft and deploys its original content back. A Draft beside an Active version is refused: it could not be tested without activating it.
- **Every verdict is checked against the org.** FlowTests are detached from their flow versions for the run (and restored after), and after each FlowTest run the version recorded in `FlowTestResult` must be the one under test; the versions themselves are re-checked after every deploy and activation. A mutant only counts as surviving when every selected FlowTest reported a pass. A deploy whose outcome is unknown (a timeout, a cancellation) is cancelled and waited for. Any mismatch stops the run.
- **The org is restored exactly.** Between two mutants the org is back at its snapshot; at the end, the FlowTests are restored too. If the restore fails, the command fails and says so.
- **Changes made by others are left alone.** Before every write the run checks that the Flow's versions and FlowTests are still those it left. If somebody saved, added, removed or (de)activated a version, or edited a FlowTest, meanwhile, the run stops without writing over it; it only ever deletes the versions it created itself, recognized by a token unique to each of its deploys. One window cannot be closed: the Metadata API has no conditional deploy, so a new version a colleague saves in the seconds between the run's check and its own deploy landing is overwritten by that deploy (the run then stops).
- **An interrupted run is recognized.** Every version the run deploys carries `[apex-mutation-testing]` in its description, and every FlowTest it detaches carries `[apex-mutation-testing pins=…]` with the versions it was associated with. If a run is interrupted before its restore, the next run refuses while a marked version or FlowTest is left, and says how to put it back. When the latest version is a Draft (no version Active), the run overwrites that Draft: a run killed outright (`kill -9`, a cancelled CI job) leaves a mutant there, and the Draft's original content has to come back from source control. As in the Apex command, Ctrl+C is not intercepted.
- **Scheduled and Async Paths.** A Flow with a Scheduled Path gets a warning: actions already scheduled may run against a mutant while it is Active. FlowTests do not run the Async Path, so the elements only it reaches, and the formulas only they use, get no mutant. A record saved while a temporary version is Active can start an interview on it (a Scheduled Path waiting, a paused interview); the org then refuses to delete that version, the restore fails naming it, and the next run refuses until it is removed.
- **Supported Flows.** Delete-triggered, platform event-triggered and schedule-triggered Flows, and Flows with Pause or Screen elements, are refused: FlowTests cannot run them.
- **Mutators and configuration.** `--include-mutators` / `--exclude-mutators` select the Flow mutators by name (`RecordTriggerType`, `FormulaExpression`, `ConnectorBypass`, `DecisionOperator`, `Assignment`, with or without the `Mutator` suffix). As in the Apex command, an unknown name is warned about and skipped, and a filter that leaves no mutator is an error. In the configuration file, the Flow command reads its own `flow` section and the top-level `threshold` as its default (see [Configuration](#configuration)); a mutator flag replaces both mutator lists of the file.
- A FlowTest run that fails on transport (a network error, a timeout) scores the mutant **RuntimeError**, which is left out of the Flow score rather than counted as a kill.

### Configuration

The plugin supports configuration through a JSON file and CLI flags. CLI flags always take precedence over config file values.

#### Config File

By default, the plugin looks for a `.mutation-testing.json` file at the root of your project. Use `--config-file` to specify a custom path.

The config file supports the following attributes:

```json
{
  "mutators": {
    "include": ["ArithmeticOperator", "BoundaryCondition"],
    "exclude": ["Increment", "InlineConstant"]
  },
  "testMethods": {
    "include": ["testCalculateTotal", "testEdgeCases"],
    "exclude": ["slowIntegrationTest"]
  },
  "threshold": 80,
  "skipPatterns": ["System\\.debug", "Logger\\."],
  "lines": ["1-10", "25-30", "42"],
  "mutationGrouping": true
}
```

| Attribute             | Type       | Description                                                                                                       |
| --------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------- |
| `mutators.include`    | `string[]` | Only apply these mutation operators (see [Supported Mutation Operators](#supported-mutation-operators) for names) |
| `mutators.exclude`    | `string[]` | Apply all operators except these                                                                                  |
| `testMethods.include` | `string[]` | Only use these test methods to evaluate mutations                                                                 |
| `testMethods.exclude` | `string[]` | Use all test methods except these                                                                                 |
| `threshold`           | `number`   | Minimum mutation score (0–100) required for the command to succeed; not applied when no mutant is scored          |
| `skipPatterns`        | `string[]` | RE2 regex patterns to skip lines from mutation (e.g., `System\\.debug`)                                           |
| `lines`               | `string[]` | Line ranges to restrict mutation to (e.g., `1-10`, `42`)                                                          |
| `mutationGrouping`    | `boolean`  | Pack mutations with disjoint tests into one deploy + run (clique → DSATUR → exact coloring). Off by default.      |

**Mutual exclusivity:** You cannot specify both `include` and `exclude` within the same group.
For example, setting both `mutators.include` and `mutators.exclude` will result in an error.
The same applies to `testMethods.include` and `testMethods.exclude`.
This constraint is enforced across both the config file and CLI flags —
if `--include-mutators` is passed via CLI and `mutators.exclude` is set in the config file,
the CLI value takes precedence and the config file value is ignored.

**Precedence:** CLI flags always override config file values. If both provide a value for the same attribute, the CLI flag wins.

**Flows:** `sf apex mutation flow run` reads only a `flow` section of the same file, plus the top-level `threshold` as the default for its own; the other top-level attributes describe an Apex class and are ignored for Flows:

```json
{
  "threshold": 80,
  "flow": {
    "mutators": { "exclude": ["ConnectorBypass"] },
    "threshold": 70
  }
}
```

```sh
# Use a custom config file
sf apex mutation test run --apex-class MyClass --test-class MyClassTest --config-file config/mutation.json
```

#### Mutator Filtering

Restrict which mutation operators are applied using include or exclude lists. Names are case-insensitive and match the operator names from the [Supported Mutation Operators](#supported-mutation-operators) table. Unknown names print a warning (name sanitized) and are skipped.

```sh
# Only apply arithmetic and boundary mutations
sf apex mutation test run --apex-class MyClass --test-class MyClassTest \
  --include-mutators ArithmeticOperator --include-mutators BoundaryCondition

# Apply all mutations except increment
sf apex mutation test run --apex-class MyClass --test-class MyClassTest \
  --exclude-mutators Increment
```

#### Test Method Filtering

Restrict which test methods are used to evaluate mutations using include or exclude lists. A bare method name applies to that method in every test class in the perimeter; qualify it as `ClassName.methodName` to target one class only, or `ns.ClassName.methodName` when that class is namespaced. Matching is case-insensitive.

```sh
# Only run those test methods
sf apex mutation test run --apex-class MyClass --test-class MyClassTest \
  --include-test-methods testCalculateTotal --include-test-methods testEdgeCases

# Don't run those test methods
sf apex mutation test run --apex-class MyClass --test-class MyClassTest \
  --exclude-test-methods slowIntegrationTest --exclude-test-methods anotherSlowTest
```

#### Threshold

Set a minimum mutation score (0–100). The command fails with a non-zero exit code if the score falls below the threshold:

```sh
sf apex mutation test run --apex-class MyClass --test-class MyClassTest --threshold 80
```

When no mutant is scored the score is n/a (`null` in `--json`) and the threshold is not applied.

#### Skip Patterns

Skip lines matching specific patterns from mutation using RE2 regular expressions. Any line whose source text matches at least one pattern is excluded from mutation generation. This is useful for skipping logging, debug, or assertion statements that don't need mutation testing.

```sh
# Skip mutations on logging and debug statements
sf apex mutation test run --apex-class MyClass --test-class MyClassTest \
  --skip-patterns 'System\.debug' \
  --skip-patterns 'System\.assert' \
  --skip-patterns 'Logger\.'
```

Config file equivalent:

```json
{
  "skipPatterns": ["System\\.debug", "System\\.assert", "Logger\\."]
}
```

#### Line Ranges

Restrict mutation testing to specific line ranges using `--lines`. Only lines within the specified ranges (and covered by tests) are eligible for mutation. Each value is either a single line number or a start-end range.

```sh
# Mutate only specific line ranges
sf apex mutation test run --apex-class MyClass --test-class MyClassTest \
  --lines 1-10 \
  --lines 25-30 \
  --lines 42
```

Config file equivalent:

```json
{
  "lines": ["1-10", "25-30", "42"]
}
```

#### Disabling Mutants With Comments

Mark mutants as `Ignored` straight from the Apex source, with a `//` or `/* */` comment:

```text
// apex-mutation-testing <disable|restore> [next-line] <all|Mutator[,Mutator…]>[: reason]
/* apex-mutation-testing <disable|restore> [next-line] <all|Mutator[,Mutator…]>[: reason] */
```

- The keyword, the verb and the mutator names are case-insensitive.
- `next-line` targets the first line after the comment that holds code. Blank lines and comment-only lines are skipped, and stacked `next-line` comments all apply to that same line.
- Without `next-line`, `disable` applies to every line after the comment, until a matching `restore` or the end of the class. `restore` takes the named mutators out again from the line after its own line. A `restore` with nothing disabled does nothing.
- The mutator list is required: `all`, or comma-separated names, the same names `--include-mutators` accepts (for example `BoundaryCondition`), spaces allowed around the commas. `all` mixed with names behaves as `all`.
- The optional text after the first `:` is the mutant's `statusReason` in the report. Without it, the reason is `Disabled by an apex-mutation-testing comment at line <n>`.
- A mutant is matched on its start line.
- When several comments disable the same mutant, the most specific wins: `next-line` beats a range, and a later range beats an earlier one. `restore next-line X` re-enables X for one line inside a disabled range.

```text
 line  source                                             BoundaryCondition  others
 ────  ─────────────────────────────────────────────────  ─────────────────  ───────
  10   // apex-mutation-testing disable BoundaryCondition
  11   if (a < b) {                                        Ignored            run
  12     // apex-mutation-testing disable next-line all
  13                                                       (blank line skipped)
  14     return a <= b;                                      Ignored            Ignored
  15   }
  16   // apex-mutation-testing restore BoundaryCondition
  17   return b > a;                                       run                run
```

```apex
public Boolean isAdult(Integer age) {
    // apex-mutation-testing disable next-line BoundaryCondition: 18 is the legal cut-off
    return age >= 18;
}

// apex-mutation-testing disable VoidMethodCall, NullReturn: generated audit hooks
public void audit() { /* … */ }
// apex-mutation-testing restore all
```

Ignored mutants are never deployed and never run. They are listed in the HTML report with their reason, appear in the `--dry-run` report, and are left out of the [Mutation Score](#mutation-score). When at least one mutant is disabled, the generation line reads `N mutations generated (K disabled by comments)`.

Things to know:

- A range starts on the line **after** its comment, so a trailing comment (`code; // apex-mutation-testing disable all`) does not cover its own line. A multi-line `/* */` comment anchors on the line where it ends.
- Text inside a string literal is never read, and neither is an ApexDoc `/** */` comment.
- An unknown mutator name, or a comment that carries the keyword but does not follow the grammar, prints a warning with the class and the line. The run goes on: the known names of a list still apply, and a malformed comment is ignored.
- Comments are applied **after** `--skip-patterns`, `--lines` and the mutator filter. Those filters remove a mutant before it exists, so a line they exclude never shows up as `Ignored`. Where `--skip-patterns` and `--lines` are run-wide options, a comment sits next to the code it explains and carries a reason.
- When every generated mutant is disabled, the command stops with an error before any deploy, in a dry run too.

#### Mutation Grouping

Run multiple independent mutations in a single deployment + test run by passing `--mutation-grouping`. The flag turns on a three-stage pipeline:

1. **Lower-bound clique** — for every test method, gather the mutations it covers; the largest such set is a clique in the conflict graph and a free lower bound on the chromatic number.
2. **DSATUR** — pre-color the witness clique, then partition the remaining mutations with the strongest polynomial-time graph-coloring heuristic (Brélaz 1979). Two mutations share a group iff their covering tests are pairwise disjoint.
3. **Exact backtracking coloring** — binary-search for the chromatic number using DSATUR-style backtracking, seeded by the witness clique. Confirms DSATUR was already optimal or finds a strictly smaller partition. The search is capped by a fixed work budget: when it runs out, the best grouping found so far is used and the plan line says so. No external solver, no runtime dependency — pure TypeScript.

Each group is then deployed once and its union of covering tests run once; per-method test outcomes are reverse-mapped back to individual mutations. This reduces the number of Tooling-API class updates and async test-run kickoffs (the network-bound dominant cost) without changing test execution time. Off by default.

```sh
# Enable mutation grouping
sf apex mutation test run --apex-class MyClass --test-class MyClassTest --mutation-grouping
```

Config file equivalent:

```json
{
  "mutationGrouping": true
}
```

If a batched deploy or test run fails, the affected group automatically falls back to per-mutant evaluation — so worst case is identical to today's behavior plus one wasted batch attempt.

##### Diff-Based Mutation Testing with Git

You can derive line ranges from `git diff` to focus mutation testing on recently changed code. This is particularly useful in CI pipelines to only test mutations on lines affected by a pull request.

```sh
# Get changed line ranges from git diff
git diff --unified=0 <commit-sha> -- path/to/MyClass.cls \
  | grep '^@@' \
  | sed 's/.*+\([0-9]*\),\?\([0-9]*\).*/\1-\2/'

# Example output:
# 12-15
# 42-42
# 78-85

# Use the output directly with the CLI
sf apex mutation test run \
  -c MyClass -t MyClassTest -o myOrg \
  $(git diff --unified=0 HEAD~1 -- path/to/MyClass.cls \
    | grep '^@@' \
    | sed 's/.*+\([0-9]*\),\?\([0-9]*\).*/--lines \1-\2/')
```

### Supported Mutation Operators

The plugin currently supports the following mutation operators. If your code doesn't contain any of these patterns on covered lines, no mutations will be generated. The operator names in the first column are the values to use with `--include-mutators` and `--exclude-mutators` flags:

| Operator                       | Description                                       | Example                                  |
| ------------------------------ | ------------------------------------------------- | ---------------------------------------- |
| **ArgumentPropagation**        | Replaces method call with matching argument       | `obj.method(arg)` → `arg`                |
| **ArithmeticOperator**         | Swaps arithmetic operators                        | `a + b` → `a - b`                        |
| **ArithmeticOperatorDeletion** | Removes operator, keeps one operand               | `a + b` → `a`                            |
| **BitwiseOperator**            | Swaps bitwise operators                           | `a & b` → `a \| b`                       |
| **BoundaryCondition**          | Modifies comparison boundaries                    | `<` → `<=`, `>` → `>=`                   |
| **ConstructorCall**            | Replaces object instantiation with null           | `new Account()` → `null`                 |
| **EmptyReturn**                | Replaces return with type-appropriate empty value | `return list` → `return new List<T>()`   |
| **EqualityCondition**          | Swaps equality operators                          | `==` → `!=`, `!=` → `==`                 |
| **ExperimentalSwitch**         | Modifies switch/when structure                    | Removes else, swaps adjacent when values |
| **FalseReturn**                | Replaces boolean return with false                | `return condition` → `return false`      |
| **Increment**                  | Swaps increment/decrement                         | `i++` → `i--`, `--i` → `++i`             |
| **InlineConstant**             | Mutates literal values                            | `5` → `0`, `true` → `false`              |
| **InvertNegatives**            | Removes unary negation                            | `-x` → `x`                               |
| **LogicalOperator**            | Swaps logical operators                           | `a && b` → `a \|\| b`                    |
| **LogicalOperatorDeletion**    | Removes operator, keeps one operand               | `a && b` → `a`                           |
| **MemberVariable**             | Removes field initializer                         | `Integer x = 5` → `Integer x`            |
| **NakedReceiver**              | Replaces method call with receiver                | `receiver.method()` → `receiver`         |
| **Negation**                   | Adds negation to numeric returns                  | `return 5` → `return -5`                 |
| **NonVoidMethodCall**          | Replaces method call with type default            | `x = obj.get()` → `x = null`             |
| **NullReturn**                 | Replaces return with null                         | `return obj` → `return null`             |
| **RemoveConditionals**         | Replaces if conditions with constant              | `if (cond)` → `if (true)`                |
| **RemoveIncrements**           | Removes increment/decrement entirely              | `i++` → `i`, `++i` → `i`                 |
| **Switch**                     | Empties switch/when blocks                        | `when 1 { code }` → `when 1 {}`          |
| **TrueReturn**                 | Replaces boolean return with true                 | `return condition` → `return true`       |
| **UnaryOperatorInsertion**     | Inserts increment/decrement operators             | `variable` → `variable++`                |
| **VoidMethodCall**             | Removes void method call entirely                 | `obj.doSomething()` → (removed)          |

### Mutation Result Statuses

Each mutant is assigned a status after evaluation:

#### Killed

A **Killed** mutant means your tests detected the mutation and failed as a result. This is the ideal outcome. It proves your tests are actively verifying the behavior that was changed. For example, if `subTotal + tax` is mutated to `subTotal - tax` and your test fails, the mutant is killed.

A governor-limit exception (e.g. too many SOQL queries) is also reported as Killed. The org reports it as an ordinary failing test row rather than throwing, so it is scored through the same attribution as any other failing test — no special-casing needed.

**What to look for:** A high number of killed mutants indicates strong, assertion-rich tests that validate actual logic and branch coverage rather than just executing code paths.

#### Survived

A **Survived** mutant means the mutation was introduced, your tests ran against it, and they all still passed. This is the most actionable status. It reveals a gap in your test assertions. The code was changed, but no test noticed.

**What to look for:** Survived mutants highlight areas where you need stronger assertions. Common causes include:

- Missing assertions on return values or side effects
- Tests that only check happy-path structure without verifying computed values
- Assertions that are too broad (e.g. checking not-null instead of checking the exact value)

#### CompileError

A **CompileError** mutant means the mutated code failed to compile during deployment, so no tests were run against it. This typically happens when a mutation tool produces syntactically invalid Apex code. You may ignore these and report them as an issue to us.

**What to look for:** Compile errors are excluded from the score entirely. They do not indicate a problem with your tests. The mutation simply wasn't valid for that code.

#### RuntimeError

A **RuntimeError** means an unexpected error occurred during the mutation evaluation. These errors are the result of networking issues, authorization issues, or other issues not directly related to your code. Any thrown error the plugin can't specifically recognize as a compile failure falls into this status; it is left out of the score (see [Mutation Score](#mutation-score) below) because it says nothing about your tests, but the report keeps the status.

**What to look for:** A high number of runtime errors may indicate connectivity or org stability issues. If you see many runtime errors, consider re-running the mutation test when the environment is more stable to get more accurate results.

#### NoCoverage

A **NoCoverage** mutant means the mutated line is not covered by any of your test methods. Since the test never executes that line, the mutation cannot be detected. These mutants count against your score the same way survived mutants do.

**What to look for:** NoCoverage mutants point to lines your tests never reach. Adding tests that exercise those code paths will both improve your code coverage and your mutation score.

#### Ignored

An **Ignored** mutant was disabled by an `apex-mutation-testing` comment in the source (see [Disabling Mutants With Comments](#disabling-mutants-with-comments)). It is never deployed and no test runs against it. The report shows the reason given in the comment, or the default one naming the comment's line.

**What to look for:** Ignored mutants are excluded from the score. Review them from time to time: a reason that no longer holds is a gap you chose to hide.

#### Mutation Score

The mutation score measures how effective your tests are at detecting code changes:

```text
Score = Killed / (Killed + Survived + NoCoverage) * 100
```

- **CompileError** mutants are excluded from the total since they represent invalid mutations, not test gaps.
- **RuntimeError** mutants are excluded from the total too: the evaluation failed before the tests gave a verdict.
- **Ignored** mutants are excluded from the total like CompileError: they were disabled by a comment and never run.
- **Survived** and **NoCoverage** mutants lower your score because they represent undetected changes.

When every mutant is excluded (CompileError, RuntimeError, Ignored) there is no score: the log reads `Mutation score: n/a (no mutant was scored)` and the HTML report shows N/A.

A higher score means your tests are better at catching real bugs. Aim to reduce survived mutants by adding targeted assertions for the specific logic each surviving mutation affected.

<!-- markdownlint-disable MD040 -->
<!-- commands -->
* [`sf apex mutation flow run`](#sf-apex-mutation-flow-run)
* [`sf apex mutation test run`](#sf-apex-mutation-test-run)

## `sf apex mutation flow run`

Evaluate FlowTest quality by injecting mutations into a Flow and checking whether its FlowTests detect them

```
USAGE
  $ sf apex mutation flow run -f <value> -o <value> [--json] [--flags-dir <value>] [-t <value>...] [-r <value>] [-d]
    [--include-mutators <value>... | --exclude-mutators <value>...] [-l <value>...] [--threshold <value>] [--config-file
    <value>] [--api-version <value>]

FLAGS
  -d, --dry-run                      Preview mutations without deploying or running tests
  -f, --flow=<value>                 (required) API name of the Flow to mutate (e.g. Account_After)
  -l, --lines=<value>...             Line ranges of the Flow's XML as retrieved from the org (e.g., 1-10, 42), which may
                                     differ from a local copy. Only mutants on these lines are evaluated; run with
                                     --dry-run first to see each mutant's line in the report.
  -o, --target-org=<value>           (required) Username or alias of the target org. Not required if the `target-org`
                                     configuration variable is already set.
  -r, --report-dir=<value>           [default: mutations] Path to the directory where mutation test reports will be
                                     generated
  -t, --flow-test=<value>...         FlowTests to run, by API name (e.g. Should_set_Rating,
                                     Account_After.Should_set_Rating or FlowTesting.Account_After.Should_set_Rating).
                                     Defaults to every FlowTest of the Flow. Repeat the flag or pass a comma-separated
                                     list.
      --api-version=<value>          Override the api version used for api requests made by this command
      --config-file=<value>          Path to mutation testing configuration file; the Flow command reads its "flow"
                                     section and its top-level "threshold"
      --exclude-mutators=<value>...  Mutator names to exclude
      --include-mutators=<value>...  Mutator names to include (e.g. DecisionOperator, ConnectorBypass)
      --threshold=<value>            Minimum mutation score (0-100) required for the command to succeed; not applied
                                     when no mutant is scored

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Evaluate FlowTest quality by injecting mutations into a Flow and checking whether its FlowTests detect them

  Reads the Flow and its FlowTests from the org, deploys each mutant, runs the FlowTests against it, and restores the
  org to exactly the state the run started from. Nothing in the local project is read or written, except the optional
  configuration file.

  Only record-triggered and autolaunched Flows without Pause or Screen elements can be tested, and the target org must
  be a sandbox, a scratch org or a Developer Edition org (Trailhead playgrounds included): the command refuses any other
  org, and any org with a namespace, dry runs included. Requires API version 66.0 or later.

  FlowTests only run against the Flow's Active version, or its latest version when none is Active. When the latest
  version is Active, each mutant is deployed as a temporary version that is activated for the duration of its FlowTests
  — so the mutant is live in the sandbox meanwhile — after which the original version is activated again and the
  temporary version deleted. A Flow has room for 50 versions; the run needs one free slot for its temporary version.
  When no version is Active and the latest is a Draft, the run overwrites that Draft and restores its original content
  at the end. A Draft beside an Active version is refused: it cannot be tested without activating it. FlowTests are
  detached from their flow versions for the run and restored at the end, and the version every FlowTest ran against is
  checked after each run. A version or FlowTest somebody else changes during the run is never written over: the run
  stops instead.

EXAMPLES
  Preview the mutations of a Flow:

    $ sf apex mutation flow run -f Account_Before -o MySandbox --dry-run

  Run mutation testing for a Flow with every one of its FlowTests:

    $ sf apex mutation flow run -f Account_After -o MySandbox

  Run mutation testing with one FlowTest, on a line range:

    $ sf apex mutation flow run -f Account_Before -t Should_set_Rating_from_Parent --lines 45-65 -o MySandbox
```

_See code: [src/commands/apex/mutation/flow/run.ts](https://github.com/scolladon/apex-mutation-testing/blob/v1.9.1/src/commands/apex/mutation/flow/run.ts)_

## `sf apex mutation test run`

Evaluate test coverage quality by injecting mutations and measuring test detection rates

```
USAGE
  $ sf apex mutation test run -c <value> -o <value> [--json] [--flags-dir <value>] [-t <value>...] [--test-suite <value>...]
    [-r <value>] [-d] [--include-mutators <value>... | --exclude-mutators <value>...] [--include-test-methods <value>...
    | --exclude-test-methods <value>...] [--threshold <value>] [-s <value>...] [-l <value>...] [--config-file <value>]
    [--mutation-grouping] [--api-version <value>]

FLAGS
  -c, --apex-class=<value>               (required) Apex class name to mutate. A bare name reaches only the namespace
                                         that owns it; name a class from another namespace as `namespace.ClassName`.
  -d, --dry-run                          Preview mutations without deploying or running tests
  -l, --lines=<value>...                 Line ranges to mutate (e.g., 1-10, 42). Only these lines are eligible for
                                         mutation.
  -o, --target-org=<value>               (required) Username or alias of the target org. Not required if the
                                         `target-org` configuration variable is already set.
  -r, --report-dir=<value>               [default: mutations] Path to the directory where mutation test reports will be
                                         generated
  -s, --skip-patterns=<value>...         RE2 regex patterns to skip lines from mutation (e.g., System\.debug)
  -t, --test-class=<value>...            Apex test class name(s) to validate mutations. Repeat the flag or pass a
                                         comma-delimited list to cover a class with multiple test classes. A bare name
                                         reaches only the namespace that owns it; name a class from another namespace as
                                         `namespace.ClassName`.
      --api-version=<value>              Override the api version used for api requests made by this command
      --config-file=<value>              Path to mutation testing configuration file
      --exclude-mutators=<value>...      Mutator names to exclude
      --exclude-test-methods=<value>...  Test method names to exclude. Bare `methodName` applies to that method in every
                                         test class in the perimeter; qualified `ClassName.methodName` applies to that
                                         one class only; `namespace.ClassName.methodName` names a class from another
                                         namespace. Matching ignores case.
      --include-mutators=<value>...      Mutator names to include (e.g. ArithmeticOperator, BoundaryCondition)
      --include-test-methods=<value>...  Test method names to include. Bare `methodName` applies to that method in every
                                         test class in the perimeter; qualified `ClassName.methodName` applies to that
                                         one class only; `namespace.ClassName.methodName` names a class from another
                                         namespace. Matching ignores case.
      --mutation-grouping                Group mutations whose covering tests are disjoint into a single deploy + test
                                         run. Reduces deployments and async test-run kickoffs at the cost of larger
                                         blast radius on compile errors. Runs the full pipeline: test-induced clique
                                         lower bound → DSATUR heuristic → exact backtracking coloring. Off by default.
      --test-suite=<value>...            Apex test suite name(s) whose classes define the mutation perimeter. Repeat the
                                         flag or pass a comma-delimited list. Suite names are case-sensitive.
      --threshold=<value>                Minimum mutation score (0-100) required for the command to succeed; not applied
                                         when no mutant is scored

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Evaluate test coverage quality by injecting mutations and measuring test detection rates

  The Apex Mutation Testing plugin helps evaluate the effectiveness of your Apex test classes by introducing mutations
  into your code and checking if your tests can detect these changes:

  The plugin provides insights into how trustworthy your test suite is by measuring its ability to catch intentional
  code changes.

  The command refuses to run against a production org: each mutant replaces the class under test on the target org while
  its tests run, and the original is only put back when the run ends. Target a sandbox, a scratch org or a Developer
  Edition org.

EXAMPLES
  Run mutation testing on a class with its test file:

    $ sf apex mutation test run --apex-class MyClass --test-class MyClassTest

  Preview mutations without running them:

    $ sf apex mutation test run --apex-class MyClass --test-class MyClassTest --dry-run

  Run mutation testing on a class covered by multiple test classes:

    $ sf apex mutation test run --apex-class MyClass --test-class MyClassTest,MyClassTest2

  Run mutation testing on a class covered by an Apex test suite:

    $ sf apex mutation test run --apex-class MyClass --test-suite MyTestSuite
```

_See code: [src/commands/apex/mutation/test/run.ts](https://github.com/scolladon/apex-mutation-testing/blob/v1.9.1/src/commands/apex/mutation/test/run.ts)_
<!-- commandsstop -->
<!-- markdownlint-enable MD040 -->

## Changelog

[changelog.md](CHANGELOG.md) is available for consultation.

## Versioning

Versioning follows [SemVer](http://semver.org/) specification.

## Authors

- **Sebastien Colladon** - Developer - [scolladon](https://github.com/scolladon)
- **Saman Attar** - Developer - [saman](https://github.com/SamanAttar)

Special thanks to **Sara Sali** for her [presentation at Dreamforce](https://www.youtube.com/watch?v=8PjzrTaNNns) about apex mutation testing
This repository is basically a port of her idea / repo to a sf plugin.

## Contributing

Contributions are what make the trailblazer community such an amazing place. I regard this component as a way to inspire and learn from others. Any contributions you make are **appreciated**.

See [contributing.md](CONTRIBUTING.md) for sgd contribution principles.

## License

This project license is MIT - see the [LICENSE.md](LICENSE.md) file for details
