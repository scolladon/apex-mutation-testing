# Design Document

## Overview

Salesforce CLI plugin implementing **mutation testing** for Apex code. It evaluates test suite quality by introducing intentional code mutations into a deployed Apex class, running the associated tests against each mutation, and reporting which mutants were **killed** (detected) versus **survived** (undetected).

```shell
sf apex mutation test run -c <ApexClass> -t <TestClass> -o <TargetOrg>
sf apex mutation test run -c <ApexClass> -t <TestClass> -o <TargetOrg> --dry-run
sf apex mutation test run -c <ApexClass> -t <TestClass> -o <TargetOrg> --include-mutators ArithmeticOperator --threshold 80
sf apex mutation test run -c <ApexClass> -t <TestClass> -o <TargetOrg> --skip-patterns "System\\.debug" --lines 10-50 100-120
sf apex mutation test run -c <ApexClass> -t <TestClass> -o <TargetOrg> --config-file .mutation-testing.json
sf apex mutation test run -c <ApexClass> --test-suite <TestSuite> -o <TargetOrg>
```

A second command applies the same idea to Flows, with FlowTests as the tests — see [Flow Engine](#flow-engine):

```shell
sf apex mutation flow run -f <FlowApiName> -o <Sandbox>
sf apex mutation flow run -f <FlowApiName> -t <FlowTest> -o <Sandbox> --lines 40-60 --threshold 80
```

**Runtime:** requires Node 22, 24, or 26 (`engines.node` = `^22.22 || ^24.15 || >=26`).

---

## Doctrine — Never Against Production

A mutation testing run never targets a production org. A mutant is not a simulation: it replaces the class under test in the org — or becomes the Active version of the Flow — and it is the code that org runs, for every user and every integration, until its tests have run and the original is put back. A run that is interrupted leaves it there. So the rule is enforced by the engine, not left to the documentation:

- **One guard, both commands.** `readAllowedOrganization` (`src/adapter/org/orgEngine.ts`) is the first org round-trip of `createOrgEngine` and of `createOrgFlowEngine`. It reads `IsSandbox`, `OrganizationType` and `NamespacePrefix` from `Organization` and raises `ProductionOrgError` (`src/port/organizationErrors.ts`) unless the org is a sandbox — a scratch org is one — or a Developer Edition org, which a Trailhead playground is. Each command renders it through its own bundle (`error.productionOrg`).
- **An allow-list, not a deny-list.** Nothing tries to recognize production. An org is admitted for what it positively reports: `IsSandbox` exactly `true`, or an edition spelled exactly `Developer Edition`. An org that reports nothing is refused.
- **Before any port exists.** The engine is not built for a refused org, so no code path can reach a write: the command gets no test bed, no source, no schema. Dry runs are refused too — the Apex dry run deploys the class back to check that it compiles, and a dry run has no use on production that a sandbox does not serve.
- **Fails closed.** A read that fails proves nothing about the org, so its rejection ends the run as it is.
- **No bypass.** No flag, no environment variable, no config key.

The local aer server reports itself as a Developer Edition org (checked with aer v1.6.28), so it is admitted like any other.

The guard costs the Apex command no extra round-trip: its engine already began by reading the org namespace, and the same query now returns what the org is as well — 0.14 s at the median on a scratch org and 0.24 s on a Developer Edition org (0.1 to 0.45 s over six runs). What changed is that this read can no longer fail quietly: it used to degrade to "no namespace", and it now ends the run.

---

## Architecture Layers

```text
┌──────────────────────────────────────────────────────────┐
│                    Presentation Layer                     │
│              commands/apex/mutation/test/run.ts           │
│           (CLI flags, progress UI, score output,         │
│            config resolution, threshold gating;          │
│            builds the EngineBundle via createOrgEngine    │
│            before constructing the service)               │
├──────────────────────────────────────────────────────────┤
│                  Configuration Layer                      │
│              service/configReader.ts                      │
│     (JSON config file + CLI flag merging)                │
├──────────────────────────────────────────────────────────┤
│                   Orchestration Layer                     │
│            service/mutationTestingService.ts              │
│     (workflow coordination via named sub-methods,        │
│      error classification, score calculation,            │
│      result assembly — depends only on the three         │
│      src/port/ interfaces, via EngineBundle)              │
├──────────────────────────────────────────────────────────┤
│                      Domain Layer                         │
│  ┌─────────────────────┐  ┌────────────────────────────┐ │
│  │  Mutation Engine     │  │     Type System            │ │
│  │  mutantGenerator.ts  │  │  typeDiscoverer.ts         │ │
│  │  mutationListener.ts │  │  typeMatcher.ts            │ │
│  │  baseListener.ts     │  │  TypeRegistry.ts           │ │
│  │  astUtils.ts         │  │  ApexMethod.ts             │ │
│  │  [26 mutators]       │  │                            │ │
│  └─────────────────────┘  └────────────────────────────┘ │
├──────────────────────────────────────────────────────────┤
│                       Port Layer                           │
│   src/port/ — interfaces only; zero outbound imports       │
│   beyond sibling ports and Connection's type (ADR 084)     │
│                                                            │
│   executionEngine.ts      EngineContext · EngineBundle ·    │
│                           EngineNotice                      │
│   apexSourceProvider.ts   ApexSourceProvider ·              │
│                           TypeDependencies · TypeName       │
│   sObjectSchemaProvider.ts  SObjectSchemaProvider           │
│   mutationTestBed.ts      MutationTestBed · MutantVerdict · │
│                           Baseline · RestorePolicy          │
├──────────────────────────────────────────────────────────┤
│           Infrastructure Layer — src/adapter/org/          │
│   orgEngine.ts (createOrgEngine) reads what the org is     │
│   (never production — see Doctrine) and its namespace,    │
│   once, then builds the port implementations below and    │
│   hands them to the caller as one EngineBundle:            │
│                                                            │
│     OrgApexSourceProvider    implements ApexSourceProvider │
│     OrgMutationTestBed       implements MutationTestBed    │
│     OrgSObjectSchemaProvider implements SObjectSchemaProvider│
│       (both take `notify` + the org namespace — a failed   │
│        describe or an unresolved type is reported via      │
│        EngineNotice, never swallowed)                      │
│                                                            │
│   The first two wrap internal repositories — nothing      │
│   outside this directory imports them directly:           │
│  ┌───────────────────┐ ┌─────────────┐ ┌──────────────┐ │
│  │ApexClassRepository│ │ApexTestRunner│ │ApexSettings   │ │
│  │  (Tooling API)    │ │ (apex-node) │ │Repository     │ │
│  │                   │ │             │ │(Tooling API)  │ │
│  └───────────────────┘ └─────────────┘ └──────────────┘ │
│  ┌──────────────────────┐ ┌──────────────────────────┐  │
│  │ApexTestSuiteRepository│ │EntityDefinitionRepository│  │
│  │  (Tooling API)        │ │  (Tooling API)           │  │
│  └──────────────────────┘ └──────────────────────────┘  │
│  ┌────────────────────────┐                               │
│  │OrganizationRepository   │  read once by orgEngine.ts,  │
│  │  (plain query)          │  not wrapped by a provider    │
│  └────────────────────────┘                               │
├──────────────────────────────────────────────────────────┤
│                    Reporting Layer                        │
│  ┌───────────────────────────────────────────────────────┐│
│  │  HTMLReporter.ts                                      ││
│  │ (Stryker schema, mutation-test-elements,              ││
│  │  used for both normal and dry-run paths)              ││
│  └───────────────────────────────────────────────────────┘│
└──────────────────────────────────────────────────────────┘
```

`OrgSObjectSchemaProvider` has no separate internal repository behind it — it is the
renamed `SObjectDescribeRepository`, implementing `SObjectSchemaProvider` directly against
`Connection.describe` (see [Repository Pattern — Adapter Layer](#repository-pattern--adapter-layer)).
It now also takes `notify` and the org's namespace: a failed `describe()` is collected,
grouped by cause, and announced through `EngineNotice` after the batch resolves rather than
swallowed, and the namespace lets it alias a namespaced field to the bare spelling source
may legally write inside the org's own namespace (see [Type Classification](#type-classification)).

Three more `src/adapter/org/` modules carry no port implementation of their own.
`orgTypeNames.ts` — module-private, extracted from `OrgApexSourceProvider` — derives every
`TypeName { apiName, aliases }` from a dependency row, an `EntityDefinition` row, or a bare
identity, plus the org namespace threaded in from `orgEngine.ts`. `queryChunking.ts` holds
the `chunk()` helper both `ApexClassRepository` and `EntityDefinitionRepository` batch their
`IN`-clause reads through. `soqlLiteral.ts` owns the one question every query in this layer
has to answer — how a value becomes query text — and is described under
[SOQL Literal Safety](#soql-literal-safety).

Three `src/service/` modules, outside the boxes above, carry the comment directives of
[Disable Comments](#disable-comments): `disableComment.ts` (the text grammar, free of
ANTLR), `disabledMutations.ts` (the token and line engine, which maps each mutation to the
comment that disables it) and `disableCommentMessage.ts` (the warning sentences).

---

## Mutation Testing Lifecycle

```text
sf apex mutation test run -c MyClass -t MyClassTest -o myOrg
│
├─ 0. REPORT DIRECTORY, THEN ENGINE
│     ApexMutationHTMLReporter.assertReportDirAllowed(--report-dir)
│       → a directory outside the working directory, or a symlink
│         leading out of it, is refused before the org is reached:
│         the same check that guards the write, which used to run
│         only once the whole campaign was over
│     createOrgEngine(ctx)
│       reads Organization once: not IsSandbox = true and not
│       OrganizationType = 'Developer Edition'
│         → ProductionOrgError (an allow-list with no bypass;
│           dry runs included; a failed read fails closed —
│           see Doctrine)
│       the same read gives the org namespace
│
├─ 1. RESOLVE CONFIGURATION
│     ConfigReader.resolve(cliFlags)
│       ├─ validate: -c names an Apex identifier
│       ├─ read .mutation-testing.json (if exists)
│       ├─ merge: CLI flags override config file
│       ├─ validate: threshold 0-100
│       └─ validate: lines format (N or N-M, start ≤ end)
│     Precedence: CLI flags > config file > defaults
│
├─ 2. RESOLVE TEST SUITES
│     TestSuiteResolver.resolve(parameter)
│       → no-op when --test-suite is not provided
│     ApexTestSuiteRepository.readMembers(suiteNames)
│       → one Tooling API join on TestSuiteMembership,
│         ordered by ApexClass.Name
│       ├─ a suite name absent from the results is
│       │    unresolved: readExistingSuiteNames() tells
│       │    an empty suite from an unknown one, then
│       │    throws — before any deploy or test run
│       └─ otherwise: union every resolved member class
│            name with the -t classes via
│            ConfigReader.normalizeClassPerimeter (trim,
│            dedupe case-insensitively, reject blanks,
│            reject non-identifier names) —
│            CLI classes first, then the suites in flag
│            order, each suite's members by class name
│
├─ 3. VALIDATE + REDUCE THE PERIMETER
│     ApexClassValidator.validate(MyClass)
│       → engine.source.assessTargetClass(MyClass), a discriminated
│         verdict over every row the bare name returns across every
│         namespace — mutability (ManageableState), not namespace,
│         is what it decides on. A null, absent, unknown or
│         installed state is refused:
│         ├─ mutable                           → proceed
│         ├─ not-mutable (every row is a closed
│         │    managed package, or reports an
│         │    absent/unrecognized state — fail
│         │    closed, never inferred mutable)  → fatal, names the
│         │                                        observed states
│         ├─ ambiguous (two+ mutable rows, none
│         │    this org's own namespace)        → fatal, names every
│         │                                        qualified spelling
│         ├─ unqualified (the one mutable row is
│         │    a foreign namespace's)           → fatal, names the
│         │                                        qualified spelling
│         │                                        to re-run with
│         └─ not-found                          → fatal
│     ApexClassValidator.assessPerimeter(-t perimeter)
│       → ONE batched Tooling query, Name IN (…), projecting
│         Id + Name + NamespacePrefix + ManageableState — no
│         perimeter class body is ever fetched
│       ├─ name absent from the query result             → "not-found"     · drop
│       ├─ name resolves only to a mutable row this org
│       │    doesn't own — reachable, just not under its
│       │    bare spelling                                → "not-qualified" · drop
│       └─ name resolves to a row that exists but isn't
│            mutable (e.g. a closed managed package)      → "not-accessible" · drop
│     Each drop renders as a warning naming the class, the reason, and
│       the contributing test suite when the class arrived via
│       --test-suite
│     GUARD: perimeter empty after this reduction?
│       → error.noUsableTestClass, before any org write, restating
│         every dropped class and its reason
│
├─ 4. FETCH SOURCE
│     engine.source.readClass(MyClass) → { Id, Body }
│       (OrgApexSourceProvider reuses the rows step 3 already read through
│        ApexClassRepository.readBodyCandidates — one query per class per
│        run — and runs them through the same mutable-candidate selection;
│        a class read without having been assessed fails through the same
│        typed error vocabulary, not a raw internal-verdict Error)
│
├─ 5. DISCOVER DEPENDENCIES
│     engine.source.listDependencies(apexClass)
│       (OrgApexSourceProvider → ApexClassRepository.getApexClassDependencies)
│       → TypeDependencies { apexClasses: TypeName[], sObjects: TypeName[] }
│       → sObjects already merges StandardEntity ∪ CustomObject
│       → each TypeName { apiName, aliases } pairs the org's one true name
│         — what describe() will receive, what the schema map is keyed by —
│         with every spelling source may legally write for it. A
│         StandardEntity or an own-namespace ApexClass is identity-mapped;
│         a CustomObject's apiName comes from a targeted EntityDefinition
│         read, joined in memory on (DeveloperName, NamespacePrefix); a
│         bare (unqualified) alias is minted only when the row's namespace
│         is the org's own — a bare spelling is not legal source for a
│         foreign namespace's type
│       → a row that does not resolve — no matching EntityDefinition, or
│         an ambiguous one (two suffix families sharing a developer name) —
│         is dropped from sObjects and reported through EngineNotice,
│         never silently passed through as the unresolved developer name
│
├─ 6. BUILD TYPE SYSTEM
│     engine.schema.describe(sObjectTypes)
│       (OrgSObjectSchemaProvider.describe — no repository behind it;
│        it is the renamed SObjectDescribeRepository)
│       → parallel Describe API calls (max 25 concurrent)
│       → a describe that fails is collected, grouped by cause, and
│         reported through EngineNotice once the batch resolves — it
│         does not abort the run and it is never silently swallowed
│     TypeDiscoverer.analyzeFull(Body)
│       → single ANTLR parse, returns
│         { typeRegistry, tree, tokenStream }
│         (methodTypeTable keyed by name+arity AND name-only,
│          variableScopes, classFields)
│       → tree + tokenStream are threaded into step 9 so
│         MutantGenerator skips its own parse (see Perf-3).
│
├─ 7-8. VERIFY COMPILATION + BASELINE TEST RUN (fused behind one port call)
│     engine.testBed.prepare(apexClass, perimeter, hooks)
│       (OrgMutationTestBed.prepare — src/adapter/org/orgMutationTestBed.ts)
│     The bed never touches UI (ADR 086): it fires hooks.onVerifying() /
│       onVerified() / onBaselineStarting() in order, and
│       MutationTestingService.prepareBaseline() renders the exact spinner
│       text the two formerly-separate service methods used to render —
│       one fewer bed responsibility, same on-screen behaviour.
│
│     7. Compilability verification (target class only)
│       Deploy main class back to org via
│         ApexClassDeployer.deploy(apexClass) — the same route the
│         mutants take (see Deployment Mechanism), so applyMs prices
│         the loop that follows
│         → wrapped in timeExecution() → applyMs
│         → validates class compiles (catches broken deps)
│         → on failure: throw CompilationCheckFailedError, which
│           prepareBaseline() re-renders as error.compilabilityCheckFailed
│           with the Salesforce error details
│       Rationale: Salesforce only checks compilation of
│         the deployed element, not its dependents. A class
│         can be broken if a dependency changed after last
│         deploy. Without this check, all mutants would get
│         CompileError → misleading 100% score.
│       The test-class perimeter is NOT deployed here to prove it
│         compiles — that pre-flight is deleted. Compilation of the
│         perimeter is a documented prerequisite; a class that fails
│         to compile is instead reported by the baseline test run
│         below and dropped with a warning, rather than aborting the
│         whole command
│
│     8. Baseline test run
│       selects the coverage strategy up front, inside the bed —
│         ApexSettingsRepository.isAggregateCoverageOnly()
│         (Tooling API: ApexSettings.IsAggregateCodeCoverageOnlyEnabled),
│         read while the compile-check deploy of step 7 runs, not after it
│         → knowledge, not inference: picks PerTestCoverageStrategy
│           or AggregateCoverageStrategy (see Strategy
│           Pattern — Coverage Fidelity)
│       ApexTestRunner.getTestMethodsPerLines(perimeter[], coverageStrategy)
│         → wrapped in timeExecution() → runMs
│         → obeys the same transport predicate as every other run in
│           this lifecycle (see Transport Selection): a single-class
│           perimeter runs synchronously, at zero DailyAsyncApexTests
│           cost; two or more classes run asynchronously. Either way
│           apex-node's tests: TestItem[] takes every class natively,
│           so an N-class perimeter costs no extra deploy or run cycle
│         → a @TestSetup row is excluded before any classification
│           runs — cross-referenced against the async transport's own
│           `TestResult.setup` array (the synchronous transport never
│           reports a setup row at all) rather than trusted by its
│           absence from `tests` — so it never becomes a TestMethodId,
│           never contributes coverage, and is never re-run per mutant
│         → partitions the returned rows: a CompileFail row names its
│           class and the platform's own message and is excluded from
│           coverage extraction — before the coverage strategy above
│           ever sees the row — while any other non-Pass row aborts
│           the run exactly as before ("Original tests failed! Cannot
│           proceed with mutation testing.")
│         → testMethodsPerLine: Map<line, Set<TestMethodId>>
│           (TestMethodId = "classId.methodName" — the declaring
│            class's org Id, not its name — minted here via
│            qualifyTestMethod; shaped by the selected
│            coverageStrategy; union across the perimeter under
│            PerTestCoverageStrategy; CompileFail rows never reach
│            it. Id-qualified, not name-qualified, so two perimeter
│            classes that share a bare name across namespaces —
│            e.g. `-t Foo -t pkg.Foo` — never merge; the report
│            translates each Id back to its resolved display
│            spelling via TestClassResolutions, see HTML Report
│            Generation)
│         ✓ Every executed test must pass (green baseline) — a class
│           that never executed a test contributes nothing to that
│           evidence
│       prepare() returns a Baseline: { outcome, testsRan,
│         compileFailures, otherFailureCount, testMethodsPerLine,
│         fidelity, cost: { applyMs, runMs } }
│
│     Back in the service, MutationTestingService.runBaselineTests()
│       reduces the perimeter from that Baseline:
│     A class reported CompileFail is named in a warning ("it does
│       not compile", with the platform's diagnosis) and dropped
│       from the perimeter; the run proceeds on the remainder
│     GUARD: perimeter empty after the compile drops?
│       → error.noUsableTestClass, before coverage is extracted,
│         restating every compile-failed class
│     Any remaining perimeter class contributing zero covered lines
│       is named in a non-fatal warning and dropped — per-test
│       fidelity only, since AggregateCoverageStrategy has no
│       per-test attribution to compute it from
│
├─ 8b. FILTER TEST METHODS (if configured)
│     buildTestMethodFilter() → predicate (or undefined)
│     filterTestMethods(testMethodsPerLine, predicate)
│       → filter testMethodsPerLine in-place
│       → a filter entry matches a bare methodName (applies to
│         that method in every perimeter class) or, resolving the
│         TestMethodId's classId outward through
│         TestClassResolutions.lookupKeys, a qualified
│         ClassName.methodName (one own-namespace/local class) or
│         ns.ClassName.methodName (one foreign-namespace class) —
│         matching is case-insensitive throughout
│       → lines with zero remaining methods are deleted
│       → coveredLines derived after filtering
│     Rationale: filtering early reduces both the number
│       of mutations generated AND test executions per mutant.
│
├─ 9. GENERATE MUTATIONS
│     MutantGenerator.compute(Body, coveredLines, typeRegistry,
│       mutatorFilter, skipPatterns, allowedLines, preParsed?)
│       → when preParsed is supplied (from step 6), the lexer
│         and parser are SKIPPED — tree + tokenStream are reused
│       → otherwise a fresh parse happens (legacy call sites)
│       → filter mutator registry by include/exclude
│         (case-insensitive name matching)
│       → ParseTreeWalker fires enter*/exit* on filtered mutators
│         (filtered by isLineEligible() via Proxy —
│          intersects coverage, line ranges, skip patterns)
│       → returns { mutations: RegisteredMutation[], tokenStream }
│         so step 11 can reuse the stream across mutate() calls.
│         Each mutation carries its registry name (see Mutator
│         Registry), stamped after the walk.
│     findDisabledMutations(mutations, tokenStream, registeredNames)
│       → reads the apex-mutation-testing comments off the same
│         token stream (no extra parse), after every filter above
│       → returns { disabled: Map<mutation, DisablingComment>,
│         problems } — unknown names and malformed comments become
│         warnings (spinner sentences), never a stop
│       → generation line: "N mutations generated", or
│         "N mutations generated (K disabled by comments)" when K > 0
│     GUARD: every generated mutation disabled?
│       → error.allMutationsDisabled, real run AND dry run, before
│         any deploy (same contract as the empty set: generateMutations
│         throws before the dry-run branch)
│
├─ 10. TIME ESTIMATION
│     estimate = (deployTime + testTime) × active mutantCount
│     (mutants disabled by comments are not counted)
│     Display: "Estimated time: ~Xm Ys"
│     Breakdown: "Deploy: ~Xs/mutant | Test: ~Xs/mutant"
│
│     ── DRY-RUN EXIT POINT ──────────────────────────
│     If --dry-run: return ApexMutationTestResult
│       with every active mutant Pending and every disabled
│       mutant Ignored (with its reason), and stop.
│       No deployment, no test execution, no rollback.
│       Compilability + estimate ARE displayed.
│       Command generates HTML report (same as normal
│       path) and returns { score: null }.
│     ────────────────────────────────────────────────
│
├─ 11. MUTATION TESTING LOOP (for each active mutation)
│     Planning (grouping), the estimate, the progress total and the
│     loop see the active list only. Once the loop resolves, the
│     disabled mutants are merged back as Ignored, in generation order.
│     ┌─────────────────────────────────────────────┐
│     │ a. MutantGenerator.mutate(mutation, tokens)  │
│     │    → TokenStreamRewriter → mutated source    │
│     │    (tokens passed from step 9, never cached  │
│     │     on the generator instance)               │
│     │                                              │
│     │ b-c. engine.testBed.evaluate(mutated, tests)  │
│     │      (OrgMutationTestBed.evaluate)             │
│     │    → deploy: ApexClassDeployer.deploy —       │
│     │      one direct compile call where the org    │
│     │      allows it; otherwise try { container     │
│     │      deploy + poll (exponential backoff,      │
│     │      5-min timeout → PollTimeoutError)        │
│     │      } finally { fire-and-forget              │
│     │        deleteContainer(id) — non-blocking so N │
│     │        mutants don't pay N extra round-trips }  │
│     │    → a deploy failure is CAUGHT inside evaluate │
│     │      and returned as a MutantVerdict rather     │
│     │      than thrown: { kind: 'not-compilable',     │
│     │      detail } — data crossing the port, not an  │
│     │      exception (ADR 087)                        │
│     │    → on successful deploy: ApexTestRunner.      │
│     │      runTestMethods(testMethodIds), only tests  │
│     │      covering the mutated line, folded back per │
│     │      class Id (toTestItems) and enqueued by    │
│     │      class Id; outcomes matched by qualified    │
│     │      id, so a same-named method in two          │
│     │      perimeter classes is never conflated;      │
│     │      returned as { kind: 'executed', result }   │
│     │                                                │
│     │ d. GroupExecutor.evaluateGroup classifies the  │
│     │    MutantVerdict (or the caught 'threw' outcome│
│     │    for an infrastructure failure — see          │
│     │    Structured Error Classification):            │
│     │    Tests failed        → Killed                │
│     │    Tests passed        → Survived               │
│     │    kind: not-compilable → CompileError          │
│     │    Limit error          → Killed (ordinary      │
│     │                            failing test row)    │
│     │    Other thrown error   → RuntimeError          │
│     │                                                │
│     │ e. Update progress bar with remaining time     │
│     │    rolling avg = elapsed / completed           │
│     │    remaining = avg × (total - completed)       │
│     │    "Remaining: ~Xm Ys | <result>"               │
│     └─────────────────────────────────────────────┘
│
├─ 12. ROLLBACK
│      engine.testBed.restore(policy)
│      (OrgMutationTestBed.restore → ApexClassDeployer.deploy(original,
│       policy) — naming a policy keeps it off the direct compile, on
│       the first container route still in use;
│       RUN_TESTS on the success path, SKIP_TESTS on the failure path;
│       both live in src/port/mutationTestBed.ts)
│      On failure: spinner shows "Rollback FAILED …"
│      and the error is RE-THROWN so CI / scripts observe
│      a non-zero exit when a class is left mutated.
│
├─ 13. REPORT
│      HTMLReporter →
│        ├─ path.resolve(outputDir) + realpath(outputDir)
│        │  both must live inside process.cwd(). The directory
│        │  itself is pre-validated by the CLI flag
│        │  (`Flags.directory({ exists: true })`); the reporter
│        │  never creates it.
│        ├─ inline mutation-testing-elements bundle
│        │  (vendored from node_modules, not a CDN dep)
│        └─ emit Stryker JSON inside a
│           <script type="application/json"> data island,
│           with </, <!--, -->, <script, U+2028/2029 escaped
│
├─ 14. SCORE
│      score = Killed / (total - CompileError - Ignored - RuntimeError) × 100
│      An empty denominator yields no score (null, "n/a" log line)
│
└─ 15. THRESHOLD GATING (if configured)
│      If score < threshold → throw SfError (exit code 1)
│      Message: "Mutation score X% is below threshold Y%"
│      Skipped in dry-run mode and when there is no score (n/a)
```

### `process()` Method Decomposition

The `process()` method is a thin orchestrator that delegates each lifecycle step to a named
private method. `MutationTestingService` no longer builds its own org collaborators — it
receives a ready-made `EngineBundle` (`{ source, schema, testBed }`) through its constructor,
built once by `createOrgEngine` in `run.ts` — so `createAdapters()` is gone entirely:

```text
process()
├── fetchApexClass()                  → step 4, via engine.source.readClass
├── discoverTypes()                   → steps 5-6, via engine.source.listDependencies
│                                        + engine.schema
├── runBaselineTests()                → steps 7+8 (compile verify + baseline, fused)
│   ├── prepareBaseline()                 → engine.testBed.prepare(original, perimeter,
│   │                                        hooks) — hooks render the spinner; the bed
│   │                                        itself never touches UI (ADR 086)
│   ├── assertUsableBaseline()            → guards: failing tests / zero tests ran
│   └── reducePerimeterFromBaseline()     → drops compile-failed / zero-coverage classes
├── extractCoveredLines()             → step 8b guard
├── generateMutations()               → step 9
│   ├── computeMutations()                → MutantGenerator.compute(); throws on an empty set
│   └── applyDisableComments()            → findDisabledMutations(), generation line,
│       │                                    directive warnings
│       └── assertSomeMutationActive()        → error.allMutationsDisabled when every
│                                              mutation is disabled
├── buildCampaign()                   → splits the generated set: the active list feeds
│                                        planning and the loop, the disabled map is kept
├── runDryCampaign()                  → step 10 + dry-run exit point
│   └── buildDryRunResult()               → Pending (active) / Ignored (disabled) mutants,
│                                            via toPendingMutant() / toIgnoredMutant()
└── runCampaign()                     → the real run
    ├── planGroups()                      → mutation-grouping plan (DSATUR + exact coloring)
    ├── displayTimeEstimate()             → step 10
    ├── executeMutationLoopWithRollback() → steps 11-12
    │   ├── executeMutationLoop()             → step 11, delegates each group to
    │   │   └── GroupExecutor.evaluate()          GroupExecutor, which calls
    │   │       └── evaluateGroup()               engine.testBed.evaluate() and classifies
    │   │                                          the returned MutantVerdict
    │   ├── rollback()                    → step 12 (loop resolves): testBed.restore(RUN_TESTS)
    │   ├── stopProgress()                → tears down the progress bar before a failure-path
    │   │                                    rollback
    │   └── rollbackAfterLoopFailure()    → step 12 (loop rejects): testBed.restore(SKIP_TESTS),
    │                                          composes the combined error
    └── mergeIgnored()                    → interleaves the Ignored mutants back in generation
                                             order; the loop's result is returned untouched
                                             when nothing is disabled
```

`verifyCompilation()` and `selectCoverageStrategy()` are gone as separate service methods:
both are folded into the single `engine.testBed.prepare(original, perimeter, hooks)` call —
the org bed verifies compilation, picks the coverage strategy, and runs the baseline test in
one port call, firing `hooks.onVerifying` / `onVerified` / `onBaselineStarting` so
`prepareBaseline()` can render the exact spinner text the two separate methods used to render,
without the bed knowing what a spinner is. `evaluateMutation()` no longer exists under that
name either: its former responsibility — deploy one mutation, run its tests, classify the
outcome — is `GroupExecutor.evaluateGroup` (`src/service/groupExecutor.ts`; see
[Mutation Grouping](#mutation-grouping-opt-in)), which classifies the `MutantVerdict`
`engine.testBed.evaluate()` returns instead of catching a thrown compile error. `rollback()`
now calls `engine.testBed.restore(policy)` instead of a bare repository update.

Each method encapsulates one logical concern. `formatRemainingTime()` extracts the time
estimation math from the progress update. `rollback()` throws on failure instead of
swallowing so that `process()`'s caller observes a non-zero exit whenever the target org is
left in a mutated state.

The restore now runs on every exit of `executeMutationLoop()`, not only when it resolves:
`executeMutationLoopWithRollback()` wraps the loop call in a `catch` that restores and
rethrows — deliberately not a `finally`, since a rejecting `finally` replaces the pending
rejection and would destroy the original failure. When the loop fails and the restore also
fails, the loop failure leads the thrown message and the restore failure is appended to it,
with the loop error kept as the `cause`. This is the same discipline the test bed's own
disposal contract follows — see
[Execution Ports](#execution-ports).

---

## Core Design Patterns

### Execution Ports

The plugin talks to Salesforce through exactly three ports (`src/port/`), each an interface
with zero outbound imports beyond sibling ports and `Connection`'s type (ADR 084):

- `ApexSourceProvider` (`apexSourceProvider.ts`) — class existence/read, dependency
  discovery, perimeter assessment, and test-suite resolution.
- `SObjectSchemaProvider` (`sObjectSchemaProvider.ts`) — SObject field type resolution for
  the type system.
- `MutationTestBed` (`mutationTestBed.ts`) — `prepare` (compile verification and the
  baseline test run, fused behind one call), `evaluate` (deploy one mutant, run its covering
  tests, and return a `MutantVerdict` rather than throw on a compile failure — ADR 087), and
  `restore`.

`executionEngine.ts` holds the wiring types shared by any implementation of the three ports —
`EngineContext` (the `Connection`, the target class name, and a `notify` callback for
cross-cutting notices) and `EngineBundle` (`{ source, schema, testBed }`) — but declares no
implementation itself.

`src/adapter/org/orgEngine.ts` exposes `createOrgEngine(ctx)`, which first checks that the
org may be targeted at all (see [Doctrine](#doctrine--never-against-production)), then builds
the three implementations over one shared `ApexClassRepository` and returns them as a single
`EngineBundle`. `run.ts` calls it once, before constructing `MutationTestingService`, so the
service only ever sees the three ports through `EngineBundle` — it holds no adapter import of
its own.

**Why there is no engine factory.** An earlier draft of this refactor added an `EngineId`
union and a `Record<EngineId, …>` dispatch table, anticipating a second engine that would run
Apex locally instead of against an org. That engine turned out to be unnecessary: `aer server`
presents a Salesforce-compatible API, so a local runtime is reached as an ordinary org alias
and every adapter here works against it unchanged. aer reports `ManageableState` and accepts `classId`, and the plugin targets the org's behaviour, with aer gaps patched only until the latest aer release closes them. Dispatch over a set of one is not dispatch,
so the factory, the `EngineId` union and the `AsyncDisposable` teardown contract were all
removed before this work merged (ADRs 085, 089 and 091, superseded).

The ports themselves stay, because their value was never engine-swapping — it is that
`MutationTestingService` no longer imports `@salesforce/core` or `jsforce`, and can be tested
against fakes instead of a mocked SDK.

The Flow engine follows the same arrangement with two ports of its own,
`FlowSourceProvider` and `FlowTestBed`, bundled as `FlowEngineBundle` and built by
`createOrgFlowEngine` in the same `orgEngine.ts` — see [Flow Engine](#flow-engine).

### Mutation Grouping (opt-in)

When `--mutation-grouping` (or `mutationGrouping: true` in config) is enabled, mutations whose covering tests are pairwise disjoint are deployed and tested as a batch — turning N deploys + N test-runs into G deploys + G test-runs (where G = chromatic number of the conflict graph).

The feature is split across three small modules:

```text
  src/service/mutationGrouper.ts     (groupMutations function)
  src/service/groupExecutor.ts       (GroupExecutor class)
  src/service/mutationLocation.ts    (calculateMutationPosition, extractMutationOriginalText)
```

**Planning.** `MutationTestingService.planGroups` calls `groupMutations(mutations, testMethodsPerLine)` — DSATUR (Brélaz 1979), the strongest polynomial-time graph-coloring heuristic, applied to the conflict graph (edge ⇔ two mutations share at least one covering test).
The conflict graph is the intersection graph of per-mutation test sets, so the largest test-induced clique is a free lower bound on the chromatic number; `groupMutations` returns this `lowerBound` alongside the partition and pre-colors the witness clique to seed DSATUR with a maximally-constrained start.
The grouping telemetry line surfaces the lower bound, so users see when `groups.length === lowerBound` certifies the partition as provably optimal.
When grouping is disabled, `planGroups` builds singleton groups inline, skipping the conflict graph entirely.

**Execution.** `MutationTestingService.executeMutationLoop` constructs one `GroupExecutor` per session (with all session-scoped collaborators: apex class, token stream, coverage map, repo, test runner, generator, progress, messages) and iterates `executor.evaluate(group, completedSoFar, loopStartTime, totalMutations)` for each group. The executor owns all per-iteration concerns:

- `MutantGenerator.mutateMany` applies all replacements on a single `TokenStreamRewriter`.
- `ApexTestRunner.runTestMethods` runs the union of covering test methods: synchronously for one class, class by class for several classes the baseline timed short, asynchronously otherwise (see Transport Selection). The per-mutant run groups the methods by class Id (`toTestItems`), then enqueues each class by its class Id, on every transport.
- For `k = 1`, status comes from `testResult.outcome` (legacy semantics).
- For `k > 1`, per-method outcomes from `testResult.tests[]` are reverse-mapped to mutations via `testMethodsPerLine`: a mutation is `Killed` iff at least one of its covering test methods has outcome ≠ `Pass`. The grouping invariant (no test covers two mutations in the same group) makes this attribution unambiguous.
- Every throw is a `RuntimeError`.
- On a deploy or runtime error: for `k = 1`, classify the error directly (`CompileError` / `RuntimeError`); for `k > 1`, fall back by recursing — each mutation becomes its own `k = 1` singleton group, and the leaf path classifies any error. A governor-limit exception never reaches this classification: the org reports it as an ordinary failing test row rather than throwing, so it is scored `Killed` through the normal per-method attribution above.

**Splitting the responsibilities** keeps `MutationTestingService` as a lifecycle orchestrator (~560 lines: setup, baseline, plan, loop, rollback) while per-iteration evaluation (~270 lines: deploy, run, classify, build mutant result) lives in its own collaborator. Pure position/text utilities are shared between the executor's runtime path and the service's dry-run path via `mutationLocation.ts`.

**Exact coloring.** With `--mutation-grouping`, the planner unconditionally runs an exact graph-coloring step *after* DSATUR — `solveColoring` in `src/service/exactColoring.ts` binary-searches `k` between the lower bound and DSATUR's color count, calling `tryKColoring` (DSATUR-style backtracking) at each step.
The witness clique surfaced by D2 is pre-colored at the most-constrained vertices, which settles the easy graphs at once.
Refuting a `k`-coloring is exponential in the worst case, though, and a coverage-shaped graph of about a hundred mutations already reaches it (a 104-mutation graph searched for six minutes without an answer). The whole binary search therefore shares one `SearchBudget`, counted in visited nodes — not wall time, so the same input always yields the same grouping — and sized from the graph as `SEARCH_WORK_BUDGET / adjacency entries`. An unfinished search refutes nothing: `lo` is only raised by a refutation that completed.
The result is **never worse than DSATUR alone**: when DSATUR is already at the lower bound, the binary search short-circuits and the DSATUR coloring is returned with a "confirmed optimal" certificate; when DSATUR overshoots, the search returns a strictly smaller coloring; when the budget runs out, the best coloring found so far stands and `exhausted` is set on the result.
The chosen path is reported through the existing `info.groupingPlan` line via a trailing `exact: …` suffix (`confirmed optimal`, `improved by N deploy(s)`, or one of the two `search budget reached` variants). No external SAT solver, no runtime dependency.

### Proxy-Based Listener Aggregation

The central architectural pattern. `MutationListener` uses a JavaScript `Proxy` to dynamically dispatch ANTLR parse tree callbacks to all 26 registered mutators without explicit delegation.

```text
                        ┌──────────────────────┐
  ParseTreeWalker       │   MutationListener   │
  ─── enter*(ctx) ────► │      (Proxy)         │
                        │                      │
                        │  1. isLineEligible()  │
                        │     ├ coveredLines?   │
                        │     ├ allowedLines?   │
                        │     └ skipPatterns?   │
                        │                      │
                        │  2. Dispatch to all   │
                        │     sub-listeners     │
                        └──────┬───┬───┬───────┘
                               │   │   │
                 ┌─────────────┘   │   └─────────────┐
                 ▼                 ▼                  ▼
          ┌────────────┐  ┌────────────┐    ┌────────────┐
          │ Mutator A  │  │ Mutator B  │    │ Mutator N  │
          │enter*(ctx) │  │enter*(ctx) │    │enter*(ctx) │
          └─────┬──────┘  └─────┬──────┘    └─────┬──────┘
                │               │                  │
                └───────────────┼──────────────────┘
                                ▼
                    shared _mutations: ApexMutation[]
```

**How it works:**
- All `BaseListener` instances share the **same `_mutations` array** by reference assignment
- When any mutator calls `createMutation()`, it pushes to the shared array
- The Proxy intercepts every property access: if the property name matches an ANTLR `enter*`/`exit*` method, it creates a dispatcher function that calls the method on every sub-listener that implements it
- **Line eligibility filtering** happens once at the Proxy level via `isLineEligible(ctx.start.line)`, which encapsulates all line-level filters (see [Pertinent Mutant Detection](#pertinent-mutant-detection))

Line eligibility filtering is applied uniformly to all mutators — no exceptions.

### Structured Error Classification

A non-compiling mutant is **data returned by the port, not an exception thrown across it**
(ADR 087). `OrgMutationTestBed.evaluate` (`src/adapter/org/orgMutationTestBed.ts`) catches
`DeploymentFailedError` from the mutated deploy and returns a `MutantVerdict`:

```typescript
if (error instanceof DeploymentFailedError) {
  return { kind: 'not-compilable', detail: error.message }
}
throw error
```

`GroupExecutor.evaluateGroup` (`src/service/groupExecutor.ts`) reads that verdict directly —
`outcome.kind === 'not-compilable'` builds the `CompileError` mutant result — with no
`instanceof` check of its own, because the classification already happened at the port
boundary. `classifyRuntimeError` in the same file handles only what still *throws*: an
infrastructure failure (a network error, a poll timeout) that `GroupExecutor.runGroup`
catches as `unknown` and folds into the same `GroupOutcome` union as the port's own verdict
(`{ kind: 'threw'; error: unknown } | MutantVerdict`), so both the k>1 recursion predicate
and the k=1 leaf narrow over one discriminated union instead of a caught value and a returned
one:

```typescript
const classifyRuntimeError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  return {
    status: 'RuntimeError' as const,
    statusReason: message,
    progressMessage: `Mutation result: runtime error (${message})`,
  }
}
```

The localization rationale carries over unchanged from before the port extraction:
**Salesforce localizes platform API error messages to the org user's language**, so
`DeploymentFailedError`'s type check (now inside `OrgMutationTestBed.evaluate`) reads the
error's type, not its message text — a message match observed on an English-locale org
silently stops matching on any other. A live-org probe found this risk does *not* extend to
Apex runtime exception text: a `System.LimitException` came back in English from a
French-locale org in the same session where a platform API error came back in French, so the
two are localized independently — only the compile-fail path needs the structural guard.
Message text is still used for *reporting* — `progressMessage` and `statusReason` quote it
verbatim so the user sees the org's own diagnosis — just never for *classification*. A
governor-limit exception (e.g. too many SOQL queries) never reaches `classifyRuntimeError` at
all: the same probe found the org reports it as an ordinary failing test row over HTTP 200,
with no distinguishing error code anywhere in the row, message, or stack trace — the existing
per-method attribution in `attributeOutcomes` already scores it `Killed` because the row's
outcome is non-`Pass`.

### Domain Test Result Mapping

`ApexTestRunner` (`src/adapter/org/apexTestRunner.ts`) is the only file in `src/` that imports `@salesforce/apex-node`. Both transports return the vendor SDK's own `TestResult` shape; before either public method returns, the adapter maps that SDK DTO into `ApexTestRunResult` (`src/type/ApexTestRunResult.ts`) — a shape owned by this plugin, not mirrored from the vendor:

```typescript
const toApexTestRunResult = (testResult: TestResult): ApexTestRunResult => ({
  outcome: testResult.summary.outcome,
  tests: (testResult.tests ?? []).map(toApexTestMethodResult),
  classCoverage: testResult.codecoverage?.map(toApexClassCoverage),
})
```

Field names track what `src/service/` actually reads — `className`, `methodName`, `outcome`, `coverage`, `detail.coveredLines` — rather than the SDK's own vocabulary (`apexClass.fullName`, `perClassCoverage`, `codecoverage`). `CoverageStrategy` and `GroupExecutor` both consume `ApexTestRunResult` exclusively, so neither knows or cares which transport produced a result, and a future transport (or a breaking `@salesforce/apex-node` upgrade) only touches the mapping functions in `apexTestRunner.ts`.

### Strategy Pattern — Coverage Fidelity

Most orgs record per-test code coverage, but an org with **"Store Only Aggregated Code Coverage"** enabled (Setup → Apex Test Execution → Options) never populates it — only the cumulative, org-wide `ApexCodeCoverageAggregate` rollup is available. `src/service/coverageStrategy.ts` models the two coverage shapes as a `CoverageStrategy` interface with two implementations, both consuming the domain `ApexTestRunResult` (see Domain Test Result Mapping):

```typescript
interface CoverageStrategy {
  readonly fidelity: 'per-test' | 'aggregate'
  getTestMethodsPerLine(testResult: ApexTestRunResult): Map<number, Set<TestMethodId>>
}

class PerTestCoverageStrategy implements CoverageStrategy   // fidelity: 'per-test'
class AggregateCoverageStrategy implements CoverageStrategy // fidelity: 'aggregate'
```

`TestMethodId` (`src/type/TestMethodId.ts`) is a `classId.methodName` string, minted by `qualifyTestMethod(test.classId, methodName)` — `classId` is the declaring class's org Id, not its name. Both strategies qualify at this boundary — the one place a test method's declaring class is known — so a method name that exists in more than one perimeter class never collides downstream, and neither does a bare class name shared by two classes in different namespaces (a name-based id could not tell those apart; an org Id always can).

- `PerTestCoverageStrategy` filters each test's `coverage` entries down to the target class and maps each covered line to the set of qualified test-method ids that actually covered it, combining the contributions of every class in the perimeter.
- `AggregateCoverageStrategy` reads the target class's entry from `testResult.classCoverage` and assigns **every** covered line the full set of qualified ids of every executed test method across the perimeter — an over-approximation, since the aggregate rollup does not distinguish which test covered which line. This is the accepted "every test method runs per mutant" degradation.
- Both strategies join coverage rows to the class under mutation on `ApexClass.Id`, constructed with the target class's Id rather than its name: the org's coverage rows report a bare class name regardless of namespace, so a name join could not disambiguate two same-named classes from different namespaces. The Id comparison is a plain `===` — no case folding needed.

**Selection is knowledge, not inference — made where the baseline is computed.**
`OrgMutationTestBed.prepare` (`src/adapter/org/orgMutationTestBed.ts`) queries
`ApexSettingsRepository.isAggregateCoverageOnly()` (a Tooling API read of
`ApexSettings.IsAggregateCodeCoverageOnlyEnabled`) and picks the strategy before running the
baseline test. The read is independent of the compile check, so it is issued alongside that
deploy and awaited once the deploy is done — one round-trip less on the way to the baseline:

```typescript
const aggregateCoverageOnly = this.settings.isAggregateCoverageOnly()
// … compile-check deploy …
const strategy = (await aggregateCoverageOnly)
  ? new AggregateCoverageStrategy(original.Id)
  : new PerTestCoverageStrategy(original.Id)
```

The two strategy classes are unmoved — they still live in `src/service/coverageStrategy.ts`
— only the *selection* crossed into the org engine, because it is org-specific knowledge (a
Tooling API read) that a future non-org engine would not share (ADR 090).
`MutationTestingService` never selects a strategy itself; it reads the chosen fidelity back
off the returned `Baseline.fidelity` — `stopBaselineSpinner` and
`reducePerimeterFromBaseline`'s zero-contribution check both branch on it — rather than
holding a reference to the strategy instance.

The chosen strategy is injected into
`ApexTestRunner.getTestMethodsPerLines(apexTestClassNames, coverageStrategy)`, which
delegates all coverage shaping to it and — this is load-bearing — excludes a `CompileFail`
row (via `partitionOutcomes`) **before** the strategy ever sees a test result: a compile
failure is not a coverage fact, and letting either strategy see the row would attribute
failed-to-compile "coverage" to whichever class the response happens to name. The adapter no
longer guesses from the shape of an empty map — it is simply told which fidelity to use.

### Transport Selection — Synchronous vs. Asynchronous Test Runs

`ApexTestRunner` (`src/adapter/org/apexTestRunner.ts`) sends every test run — baseline and per-mutant alike — through one of two Tooling API transports. One private seam decides for a payload naming a single class, and the per-mutant run adds a second rule for a set spanning several:

```typescript
const SYNC_ELIGIBLE_TEST_CLASS_COUNT = 1
const SEQUENTIAL_SYNC_BUDGET_MS = 1_000

// baseline, FlowTests, and every per-mutant run the rule below does not take
private async runTests(tests: TestItems, coverage: CoverageRequest) {
  return tests.length === SYNC_ELIGIBLE_TEST_CLASS_COUNT &&
    !this.syncTransportDisabled
    ? this.runPreferringSync(tests, coverage)
    : this.runTestAsynchronous(tests, coverage)
}

// per-mutant runs only
private runsClassByClass(tests: MethodTests, testMethods: ReadonlySet<TestMethodId>) {
  return (
    tests.length > SYNC_ELIGIBLE_TEST_CLASS_COUNT &&
    !this.syncTransportDisabled &&
    this.fitsSequentialBudget(testMethods)
  )
}
```

`coverage` is a named `CoverageRequest` (`'with-coverage' | 'without-coverage'`) rather than a negated `skipCodeCoverage` boolean threaded through the call chain — the vendor SDK asks for the same intent twice per call (a `skipCodeCoverage` payload field and a separately negated positional argument), so both are derived once, at the transport methods, from this single domain value.

**Why it exists.** The asynchronous transport draws on the org's `DailyAsyncApexTests` limit (500 per rolling 24h) on every kickoff; there is no synchronous counterpart limit. A mutation testing campaign is inherently test-run-heavy — one run per mutation group, plus the baseline — so a single-class perimeter can exhaust the async limit inside a single run. While exhausted, `sf apex run test` fails **org-wide**, for every class, with `UNKNOWN_EXCEPTION` — a failure mode that reads as a plugin defect rather than a quota.

**What it does.** For a payload naming one class, class count is the whole predicate — no method-count cap, no duration estimate. `getTestMethodsPerLines` (the baseline) and `runTestMethods` (the per-mutant run) both route through `runTests`, so the baseline obeys the identical rule: a perimeter naming exactly one Apex class runs the **entire** campaign — baseline and every mutant — through the synchronous transport, at **zero** `DailyAsyncApexTests` cost. A baseline naming two or more classes stays asynchronous. Both payloads set `maxFailedTests: 0`, so either transport stops at the first failure.

**Several classes, class by class.** The synchronous resource takes one class per call, so a per-mutant set spanning several classes used to go asynchronous whatever its size. `runEachClassSynchronously` now runs such a set as one synchronous call per class, in payload order, when `fitsSequentialBudget` says its tests are short. The rule and its limits each come from a measurement on a real org:

- **In sequence, never in parallel.** Two synchronous runs in flight at once are refused, not queued: 12 overlapping pairs out of 12 failed with `ORG_ADMIN_LOCKED` ("admin operation already in progress"), 8 non-overlapping pairs out of 8 passed. This is an org-wide lock on the synchronous resource, unrelated to the limit of 25 long-running requests.
- **Only while the tests are short.** One asynchronous run executes its classes in parallel; calls made class by class cannot. With tests of no duration the sequence wins at every size (two classes: 0.5 s against 1.6 s; forty: 9.7 s against 16.6 s, medians on a scratch org), because the asynchronous run pays its queueing and its one-second polling before anything runs. With eight classes of 3 s each it loses badly: 27 s against 5 to 14 s. So the sequence is taken only when the baseline timed every method asked for and those run times total `SEQUENTIAL_SYNC_BUDGET_MS` (one second) or less — at every size measured, the asynchronous run's fixed cost exceeded what one second of tests can gain from running in parallel. A method the baseline never timed says nothing about being short, so its set stays asynchronous. The run times are recorded by `getTestMethodsPerLines` on the runner instance, the same session scope as the two latches.
- **The baseline keeps one asynchronous run for several classes.** Nothing has timed its tests yet, and with coverage collection the sequence is not reliably ahead even for tests of no duration (two classes: 1.0 s against 1.9 s; six: 3.1 s against 3.0 s; twelve: 6.4 s against 5.3 s; forty: 23.7 s against 42.0 s) and loses with slow classes (four classes of 3 s: 14.9 s against 4.5 to 11.1 s). Merged per-class results were checked equal to the asynchronous run's, per-test rows and aggregate lines alike, at 2, 6, 12, 24 and 40 classes — the path is sound, it is just not faster.
- **Same verdicts as one run.** The sequence ends at the first class that does not pass, which is how `maxFailedTests: 0` ends an asynchronous run across classes; the rows that ran are returned under that class's outcome, and under `Passed` only when every class passed. A class that never ran is a coverage gap to `GroupExecutor`, exactly as after an aborted asynchronous run: a singleton reads it through the run outcome, a group of several mutants recurses into singletons. Each row keeps its class Id and method name, so attribution is untouched.
- **Falls back as a whole.** A call that throws part-way sends the full set to one asynchronous run — not the classes left over to one run each — through the same reporting and the same permanent-failure latch as a single-class call.

Measured on a campaign whose mutants on one method are covered by four test classes: those five runs went from 10.8–12.0 s each (asynchronous) to 0.9–1.2 s each (three synchronous calls), with identical per-mutant results.

This reverses an earlier decision. Splitting a multi-class set into per-class synchronous runs had been ruled out for three reasons, none of which was measured at the time: it would multiply deploys per verdict, break the "one group = one deploy = one run" invariant, and destroy the attribution that makes groups of several mutants sound. None applies to this form: the mutant is still deployed once, the caller still receives one result per group, and the rows are the ones a single run would have returned. What the measurements did surface is the cost the earlier analysis had not listed — the lost parallelism — which is what the budget is for.

Measured on the E2E fixture, this drops the campaign's queued async test classes from roughly 58 to 12 — about 8 campaigns per day to 41 before the org-wide limit bites. Measured against a real org, 12 synchronous runs consumed zero `DailyAsyncApexTests` units, and 3 asynchronous runs consumed exactly 3.

There is no flag and no config key for any of this: the behaviour is unconditional, on every run, with no opt-out.

**The permission floor.** `runTestsSynchronous` requires the **View Setup** user permission; the asynchronous path never needed it. A thrown sync error is classified by its structured `errorCode`, the same discipline that would apply to any typed platform error code: `INSUFFICIENT_ACCESS_OR_READONLY` and `INSUFFICIENT_ACCESS` mean the *capability* itself is missing, so they latch `syncTransportDisabled` on the adapter instance — every later call for the rest of the campaign, single-class or class by class, skips the synchronous attempt entirely, costing exactly one wasted round-trip total rather than one per group. Any other error (a lock contention, a transient 503, and the like) is treated as transient and the synchronous transport is retried on the next call. Either way the exact same payload falls back to the asynchronous transport, and the fallback call is issued *before* the reason is reported, so a throwing report callback can never preempt the fallback attempt itself. The reason is reported only the first time it happens, through a private reporting latch on the adapter instance, separate from the transport latch — `ApexTestRunner` carries no UI dependency of its own; it calls its own `onSyncFallback(error)` callback and nothing else. That callback is wired up once, in `src/adapter/org/orgEngine.ts`, to `ctx.notify({ kind: 'sync-transport-fallback', error })` — one of `EngineNotice`'s two members, the other being `type-resolution-degraded` (see [Repository Pattern — Adapter Layer](#repository-pattern--adapter-layer)) — and `run.ts` supplies `notify` as `notice => reportEngineNotice(notice, this.spinner, messages)` (ADR 093). `reportEngineNotice` (`src/service/engineNotice.ts`) is where the presentation lives: it uses `spinner.pause`, not the start/stop pair the rest of this service relies on (`stop()` no-ops when nothing is running, `start()` replaces the current task without stopping it, so that idiom would silently swallow a later "Original tests passed"), and it sanitizes and truncates the org-supplied reason — `renderOrgDetail`, bounded at 200 code points (`MAX_ORG_ERROR_DETAIL_LENGTH`) — the same discipline the rollback-failure cause uses, in the same module, before writing through the injected `OutputSink` rather than `process.stdout` directly. If an asynchronous retry itself throws, that error propagates untouched to the same classification path every async failure already goes through.

**A synchronous compile failure is normalized, not thrown.** The synchronous resource represents a non-compiling test class as an ordinary HTTP 200 carrying a plain `Fail` row (`methodName: null`, `runTime: -1`, `summary.testsRan: 0`) — it never throws, so the fallback above cannot catch it. `runTestSynchronous` recognizes this exact fingerprint (row count, `methodName`, `runTime`, and both `summary` fields together) and rewrites the result into the `CompileFail` shape the asynchronous transport already produces for the same failure, so `partitionOutcomes` treats both transports identically. A partial match is left untouched — fail closed, so a real test failure is never mistaken for a compile skip.

A hybrid campaign (some groups synchronous, some asynchronous) finishes **sooner** than `displayTimeEstimate` (`src/service/mutationTestingService.ts`) predicts: the estimate extrapolates a fixed per-mutant cost from the baseline's measured timing, and a synchronous run skips the asynchronous transport's polling loop entirely. Over-predicting is the benign direction — it is not a bug.

### Template Method — BaseListener

`BaseListener` provides the mutation-creation infrastructure; subclasses override ANTLR `enter*` hooks to define **when** and **what** to mutate:

```text
BaseListener (abstract behavior)
  ├─ createMutation(startToken, endToken, text, replacement)
  │     (replacements are cut from the source span with astUtils `sourceText`;
  │      identity and type checks keep reading token text)
  ├─ createMutationFromParserRuleContext(ctx, replacement)
  ├─ createMutationFromTerminalNode(node, replacement)
  └─ getEnclosingMethodName(ctx)

Concrete mutators override:
  ├─ enterReturnStatement(ctx)         → EmptyReturnMutator
  ├─ enterCmpExpression(ctx)           → BoundaryConditionMutator
  ├─ enterExpressionStatement(ctx)     → VoidMethodCallMutator
  └─ ...
```

### Repository Pattern — Adapter Layer

Six repository classes isolate the org's Tooling API / `@salesforce/apex-node` surface.
They are internals of the org engine now (`src/adapter/org/`, ADR 084): nothing outside that
directory imports them. `orgEngine.ts` (`createOrgEngine`) wires them into the port
implementations `src/service/` and `src/commands/` actually depend on —
`OrgApexSourceProvider` wraps `ApexClassRepository` + `ApexTestSuiteRepository` +
`EntityDefinitionRepository`, and `OrgMutationTestBed` wraps `ApexTestRunner`,
`ApexSettingsRepository` and an `ApexClassDeployer` (a chain of deploy routes over an
`ApexClassCompiler` and that same `ApexClassRepository`) — and hands both, plus
`OrgSObjectSchemaProvider`, to the rest of the codebase as one `EngineBundle` (see
[Execution Ports](#execution-ports)). `OrganizationRepository` is read directly by
`orgEngine.ts` itself, once per run and before anything is built: the read is the production
guard, and its answer carries the org namespace — not wrapped by either
provider, since `OrgApexSourceProvider`, `OrgSObjectSchemaProvider` and `DirectCompileRoute`
all need the same org-namespace value.

| Repository | API | Purpose |
| --- | --- | --- |
| `ApexClassRepository` | Tooling API | Reads on ApexClass, MetadataContainer deployment — submitted one request per record, or all three in one composite request |
| `ApexClassCompiler` | Apex SOAP API | `compileClasses`: compiles and saves a class body in one synchronous call |
| `ApexTestRunner` | @salesforce/apex-node | Test execution with/without coverage, synchronous or asynchronous by payload class count and, for several classes, by the run time the baseline measured |
| `ApexSettingsRepository` | Tooling API | Reads `IsAggregateCodeCoverageOnlyEnabled` to select the coverage strategy |
| `ApexTestSuiteRepository` | Tooling API | Resolves ApexTestSuite names to member Apex test class names |
| `EntityDefinitionRepository` | Tooling API | Resolves a `CustomObject` dependency row's developer name to its true `QualifiedApiName`, chunked at 200 names, `mapLimit`-bounded at 25 |
| `OrganizationRepository` | REST API (plain query) | Reads `Organization` once per run: what the org is (`IsSandbox`, `OrganizationType`) for the production guard, and its `NamespacePrefix` — the org's own namespace, threaded to every bare-alias decision |

The seventh pre-port collaborator, SObject describe, has no repository behind it anymore:
`OrgSObjectSchemaProvider` (`src/adapter/org/orgSObjectSchemaProvider.ts` — the renamed
`SObjectDescribeRepository`) implements `SObjectSchemaProvider` directly against
`Connection.describe`, with no intermediate class to wrap.

**Describe failures are reported, not swallowed.** `OrgSObjectSchemaProvider.describe`
collects every failure from its `mapLimit` batch and groups them by error message, so two
genuinely different causes surface as two notices instead of one cause attributed arbitrarily
to every failed name, and bounds the notice count at five — beyond that, later causes merge
into one final notice that discloses how many were elided, rather than emitting one line per
failed object in a large org. Each notice carries the affected names and the first `Error` for
that cause, raised once the whole batch resolves, through the same `EngineNotice` kind
(`type-resolution-degraded`) that `OrgApexSourceProvider` uses for an unresolved `CustomObject`
row — "your types did not resolve" is one channel, not two. A single inaccessible object still
degrades the run rather than aborting it: `describe` calls `notify` and moves on, exactly as a
compile-time-unresolvable type does.

### Builder/Fluent API — TypeDiscoverer

```typescript
new TypeDiscoverer()
  .withMatcher(apexClassMatcher)
  .withMatcher(sObjectMatcher)
  .analyze(code)
```

### Shared Mutable State

The `_mutations` array is shared by reference across all listeners. This is safe because ANTLR tree walking is **synchronous** — no concurrent writes.

`MutationListener` also keeps a per-instance
`dispatchCache: Map<propName, BaseListener[]>` memoising which listeners
implement each ANTLR hook. The Proxy trap used to rescan all 26 mutators on
every AST-node callback to answer
"`prop in listener && typeof listener[prop] === 'function'`". The cache
makes subsequent calls `O(K)` where `K` is the subset that actually
implements the hook. The cache is scoped to the Proxy instance, which is
short-lived (one per `compute()` call), so it cannot go stale.

### Line/Column Derivation

ANTLR tokens already carry `line` (1-indexed) and `charPositionInLine`
(0-indexed) for their first character, so the Stryker `start` position is
read directly from `startToken`. The only computation needed is the `end`
position, which is exclusive (one past the last char of the `endToken`).
A small `advancePosition(text, startLine, startColumn)` helper walks
`endToken.text` and advances the cursor, correctly handling tokens whose
text spans newlines (multi-line string literals, block comments).

---

## Type-Awareness System

Type-aware mutators need to understand Apex types to generate valid mutations (e.g., returning `0` for Integer methods, `''` for String methods). This is a two-phase system:

### Phase 1: Type Discovery (ANTLR Parse #1)

```text
                    Source Code
                        │
                        ▼
                  ┌───────────┐
                  │ ApexLexer │
                  └─────┬─────┘
                        ▼
                  ┌───────────┐
                  │ApexParser │
                  └─────┬─────┘
                        ▼
              ┌───────────────────┐
              │TypeDiscoverListener│
              │                   │
              │ enterMethodDecl   │──► methodTypeTable
              │ enterConstructorDecl│─► open constructor scope
              │ enterLocalVarDecl │──► variableScopes, finals
              │ enterFormalParam  │──► variableScopes, finals
              │ enterEnhancedFor  │──► variableScopes
              │ enterCatchClause  │──► variableScopes
              │ exitMethodDecl    │──► seal scope
              │ exitConstructorDecl│─► seal scope
              │ enterFieldDecl    │──► classFields, finals
              │                   │
              │ collectToMatchers │──► TypeMatcher.collect()
              └─────────┬────────┘
                        ▼
              ┌───────────────────┐
              │ TypeMatcher[]     │
              │                   │
              │ AliasTypeMatcher  │──► matches(typeName)
              │  — one class,     │    case-folded lookup
              │    twice:         │    in one alias map
              │                   │
              │  apexClassMatcher │──► collect(typeName)
              │   (no schema)     │    stores canonical apiName
              │  sObjectMatcher   │──► populate()→describe()
              │   (+ schema)      │    no-op if no schema
              │                   │──► getFieldType(obj,fld)
              │                   │    miss if no schema
              └─────────┬────────┘
                        ▼
              ┌───────────────────┐
              │   TypeRegistry    │
              │                   │
              │ resolveType(      │
              │   method,         │
              │   expression?)    │
              │ → ResolvedType    │
              └───────────────────┘
```

`AliasTypeMatcher` is the one concrete class behind the `TypeMatcher` interface, instantiated
twice by `discoverTypes()` (`src/service/mutationTestingService.ts`) — `apexClassMatcher`
with no schema, `sObjectMatcher` with `engine.schema` — registered into `TypeDiscoverer` in
that order. Each instance builds one `alias.toLowerCase() → apiName` map from its
`TypeName[]` in two passes: every `apiName` first, then every alias, skipping an alias whose
key a canonical name already claims — a real `apiName` never loses to another type's alias.
`matches` and `collect` are one case-folded lookup into that map; `collect` stores the
canonical `apiName`, not the caller's spelling, so the array `populate()` hands to
`describe()` is already the org's true names and case variants dedupe. On the schema-less
instance, `populate()` and `getFieldType()` are present but inert (`schema?.…`), which is
exactly what lets `TypeRegistry.resolveDottedExpression` and `TypeDiscoverer.analyzeFull`
call both instances unconditionally without knowing which one carries a schema.

Variable scopes are keyed by the lower-cased declaration signature, so overloads never share a
scope: `calculate(decimal)` for a method, `new c(integer)` for a constructor (`methodScopeKey`
and `constructorScopeKey` in `src/type/scopeKey.ts`). Code outside any method or constructor
(field initializers, initializer blocks) belongs to `CLASS_SCOPE`. Locals and fields record every
declarator of a declaration, each with the declared type read from `typeRef()` /
`variableDeclarators()`. Finality is collected from the modifiers of locals, parameters and fields
(through `ClassBodyDeclaration`) into a `FinalDeclarations` value — final names per scope plus
final field names — passed to the `TypeRegistry` constructor next to the method table, the
variable scopes, the class fields and the matchers. The registry lower-cases every variable and
field name, and every looked-up name, because Apex identifiers are case-insensitive: `N` reads the
same final `n`. Class fields, and their finality, are one table for the outer class and all its
inner classes: a final field of an inner class also marks a same-named field of the outer class
final, so the unary insertion on that outer field is skipped (a missed mutant, never a wasted
one).

### Phase 2: Type Resolution at Mutation Time

Phase 2 reuses the tree + tokenStream from phase 1; only the walker and listeners are fresh. `TypeRegistry.resolveType()` handles four expression forms:

| Expression Form | Example | Resolution Strategy |
| --- | --- | --- |
| No expression | `resolveType('calculate')` | Method return type lookup |
| With `(` | `resolveType('m(decimal)', 'getTotal()')` | Strip `()`, lookup method return type |
| With `.` | `resolveType('m(decimal)', 'acc.Name')` | Resolve root variable, then field via matcher |
| Plain name | `resolveType('m(decimal)', 'rate')` | Member scope → class fields → classify |

Variable resolution priority: **member scope > class fields** (shadowing).

Two enclosing lookups exist in `astUtils`: `getEnclosingMethodName(ctx)` gives the bare method name
for return-type lookups (`methodTypeTable`), while `getEnclosingScope(ctx)` gives the scope key
(method signature, constructor signature, or `CLASS_SCOPE`) for variable lookups.

### Type Domain Predicates

Type-domain questions live in `TypeRegistry`, not in mutators or `BaseListener`:

| Method | Used by | Purpose |
| --- | --- | --- |
| `isNumericOperand(method, expr)` | `ArithmeticOperatorMutator`, `ArithmeticOperatorDeletionMutator`, `UnaryOperatorInsertionMutator` | Returns `false` for string literals and non-numeric resolved types; `true` (permissive) when type is unresolvable |
| `isNumericReturn(method)` | `NegationMutator` | Returns `true` only when the method's return type is a numeric primitive |
| `isFinal(scope, name)` | `UnaryOperatorInsertionMutator` | Returns `true` when the name resolves to a final local, parameter or field; a scope variable shadows a field |
| `isSameType(a, b)` (exported function) | `ArgumentPropagationMutator`, `NakedReceiverMutator` | Primitives compare by coarse `ApexType`; other types by canonical lower-cased full name, with `T[]` equal to `List<T>` |

`NUMERIC_TYPES` (Integer, Long, Double, Decimal) is defined once in `TypeRegistry.ts`. Adding support for new numeric-domain predicates requires changing only this file.

### Type Classification

`classifyApexType()` maps type names to `ApexType` enum values:

```text
Input typeName
    │
    ├─ lowercase match in PRIMITIVE_TYPE_MAP? ──► BOOLEAN, INTEGER, STRING, ...
    │   (14 primitive types)
    │
    ├─ starts with 'list<' or ends with '[]'? ──► LIST
    ├─ starts with 'set<'?                    ──► SET
    ├─ starts with 'map<'?                    ──► MAP
    │
    ├─ any TypeMatcher.matches()?             ──► OBJECT
    │
    └─ otherwise                              ──► VOID (conservative fallback)
```

The `TypeMatcher.matches()` step folds case at exactly one boundary — the same place
`classifyApexType`'s own primitive/list/set/map checks already fold. It has to: `typeDiscoverer`
stores a variable's, parameter's, or field's type lower-cased, while the spelling collected
into the matcher at parse time keeps its original case, so a type spelled `Mutation` at
collect time is asked about as `mutation` at resolve time — a mismatch that touches every
type in every org, including a same-namespace Apex class or a standard entity, not just a
namespaced or foreign one. Folding at the matcher closes it without touching either store
site, so `findVariableType`'s lower-cased return value stays exactly what mutators read today.
`VOID` is still this ladder's fallback, and it is still the silent-degradation sink:
`isNumericOperand`/`isNumericReturn` both go false for it, so type-aware mutators quietly
decline. What changed is what can put a type there — a genuinely unresolved dependency,
reported through `EngineNotice`, or a name nothing under mutation depends on — not a case or
naming mismatch the source and the org actually agree on.

---

## ANTLR Parse Tree Processing

Two independent ANTLR parses are performed:

```text
Source Code ─── Parse #1 (TypeDiscoverer) ──► TypeRegistry
            │
            └── Parse #2 (MutantGenerator) ──► AST + TokenStream
                     │
                     ├─ ParseTreeWalker.walk(MutationListener, tree)
                     │    └─ Proxy dispatches to 26 mutators
                     │       └─ each pushes to shared _mutations[]
                     │
                     └─ TokenStreamRewriter (reused for all mutations)
                          └─ .replace(startIdx, endIdx, replacement)
                          └─ .getText() → mutated source string
```

`TokenStreamRewriter` is non-destructive — each `mutate()` call creates a fresh rewriter from the same token stream, producing an independent mutated source.

---

## Mutation Operators

### 26 Mutation Operators by Category

```text
┌──────────────────────────────────────────────────────────────────┐
│                    OPERATOR REPLACEMENT                          │
│                                                                  │
│  BoundaryConditionMutator    < ↔ <=   > ↔ >=                    │
│  EqualityConditionMutator    == ↔ !=                             │
│  ArithmeticOperatorMutator   + ↔ - ↔ * ↔ / (with string guard)  │
│  LogicalOperatorMutator      && ↔ ||                             │
│  IncrementMutator            ++ ↔ --                             │
│  BitwiseOperatorMutator      & ↔ | ↔ ^                          │
├──────────────────────────────────────────────────────────────────┤
│                    STATEMENT DELETION                            │
│                                                                  │
│  VoidMethodCallMutator       receiver.method(args); → (deleted)  │
│  RemoveIncrementsMutator     i++ → i  (skips post-op in return)  │
│  ArithmeticOperatorDeletion  a + b → a  or  a + b → b           │
│  LogicalOperatorDeletion     a && b → a  or  a && b → b         │
├──────────────────────────────────────────────────────────────────┤
│                 RETURN VALUE MUTATION                             │
│                                                                  │
│  EmptyReturnMutator          return x → return <default>         │
│  NullReturnMutator           return x → return null              │
│  TrueReturnMutator           return x → return true              │
│  FalseReturnMutator          return x → return false             │
│  NegationMutator             return x → return -x                │
│  InvertNegativesMutator      return -x → return x                │
├──────────────────────────────────────────────────────────────────┤
│                CONTROL FLOW MUTATION                              │
│                                                                  │
│  RemoveConditionalsMutator   if(cond) → if(true) / if(false)    │
│  SwitchMutator               when X { body } → when X { }       │
│  ExperimentalSwitchMutator   swap first two when blocks          │
├──────────────────────────────────────────────────────────────────┤
│              TYPE-AWARE METHOD MUTATIONS                          │
│                                                                  │
│  NonVoidMethodCallMutator    x = foo() → x = <default_for_type> │
│  ArgumentPropagationMutator  foo(a, b) → a  (if types equal)    │
│  NakedReceiverMutator        obj.method() → obj (if types equal)│
├──────────────────────────────────────────────────────────────────┤
│                  CONSTANT MUTATION (PIT CRCR)                    │
│                                                                  │
│  InlineConstantMutator       42 → 0,1,-1,43,41                  │
│                              42L → 0L,1L,-1L,43L,41L            │
│                              3.14 → 0.0,1.0,-1.0,4.14,2.14     │
│                              'hello' → ''                        │
│                              true ↔ false                        │
│                              null → type-appropriate default     │
├──────────────────────────────────────────────────────────────────┤
│                     OTHER                                        │
│                                                                  │
│  ConstructorCallMutator      new T(...) → null                   │
│  MemberVariableMutator       Integer x = 5 → Integer x          │
│  UnaryOperatorInsertionMutator  x → ±x  (non-final numeric vars)│
└──────────────────────────────────────────────────────────────────┘
```

### Type-Awareness Requirements

| Mutator | Needs TypeRegistry | Reason |
| --- | --- | --- |
| EmptyReturnMutator | Yes | Default value depends on return type; a `T[]` type defaults to `new List<T>()` |
| NullReturnMutator | Yes | Must skip void methods |
| TrueReturnMutator | Yes | Must target boolean methods only |
| FalseReturnMutator | Yes | Must target boolean methods only |
| NegationMutator | Yes | Must target numeric methods only |
| NonVoidMethodCallMutator | Yes | Default value depends on LHS type |
| ArgumentPropagationMutator | Yes | Argument type must equal the return type (`isSameType`) |
| NakedReceiverMutator | Yes | Receiver type must equal the return type (`isSameType`) |
| ArithmeticOperatorMutator | Yes | Must skip string concatenation (`+`) |
| ArithmeticOperatorDeletionMutator | Yes | Must skip string concatenation (`+`) |
| UnaryOperatorInsertionMutator | Yes | Numeric, non-final variables only; never an assignment target or the operand of an existing `++`/`--` |
| InlineConstantMutator | Yes | Null literal replacement depends on declared/return type |

---

## Equivalent Mutant Avoidance

An **equivalent mutant** is one that modifies code but produces identical observable behaviour — no test can ever kill it. Generating equivalent mutants wastes org deployment cycles and distorts the mutation score. The following static guards are applied at generation time to avoid producing them.

### Post-Operator in Return Context

`return x++` returns the pre-increment value of `x`, identical to `return x`. Only the side-effect (incrementing `x`) differs, but a local variable mutation in a return statement is never observable.

| Mutator | Guard |
| --- | --- |
| `RemoveIncrementsMutator` | Skips post-op deletion (`i++ → i`) when inside a `return` statement |
| `UnaryOperatorInsertionMutator` | Skips post-op insertion (`x → x++`, `x → x--`) when inside a `return` statement; pre-ops (`++x`, `--x`) are still generated |

### Already-empty return

`EmptyReturnMutator` compares the return expression's token text, case-folded and without whitespace, against the empty spellings of the declared type: `new List<E>()`, `new List<E>{}`, `new E[]{}` and `new E[0]` for list and array types; `new Set<E>()`, `new Set<E>{}`, `new Map<K,V>()` and `new Map<K,V>{}` for sets and maps. The comparison is an equality, so a containing expression (`wrap(new List<Id>())`, a ternary) is still mutated. A match yields no mutant.

### Arithmetic Identity Elements

Replacing `a + 0` with `a` (or `a * 1` with `a`) is always a no-op — the identity property guarantees semantic equivalence regardless of the value of `a`.

`ArithmeticOperatorDeletionMutator` skips the operand that would produce an equivalent result:

| Expression | Skipped mutation | Reason |
| --- | --- | --- |
| `a + 0`, `a - 0` | `a + 0 → a` | Adding or subtracting zero is identity |
| `0 + b` | `0 + b → b` | Zero is left-identity for `+` |
| `a * 1`, `a / 1` | `a * 1 → a` | Multiplying or dividing by one is identity |
| `1 * b` | `1 * b → b` | One is left-identity for `*` |

Zero is matched as `0`, `0L`, `0.0`, `0.0d`, etc. One is matched as `1`, `1L`, `1.0`, `1.0d`, etc.

### Logical Identity Elements

`a && true` is always equal to `a`, and `a || false` is always equal to `a` — these are the identity elements for logical AND and OR.

`LogicalOperatorDeletionMutator` skips the deletion that would produce an equivalent result:

| Expression | Skipped mutation | Reason |
| --- | --- | --- |
| `a && true` | `a && true → a` | `true` is right-identity for `&&` |
| `true && b` | `true && b → b` | `true` is left-identity for `&&` |
| `a \|\| false` | `a \|\| false → a` | `false` is right-identity for `\|\|` |
| `false \|\| b` | `false \|\| b → b` | `false` is left-identity for `\|\|` |

### Null-Initialized Member Variables

In Apex (unlike Java), every field type defaults to `null` when no initializer is present. Mutating `private String name = null` to `private String name` would always produce identical behaviour.

`MemberVariableMutator` skips field declarations whose initializer is the literal `null`.

### No-Op Condition Replacement

Replacing a condition with a constant it already equals (`if (true) → if (true)`) is a no-op.

`RemoveConditionalsMutator` skips the `→ (true)` mutation when the condition text is already `(true)`, and the `→ (false)` mutation when it is already `(false)`.

---

## Deployment Mechanism

`ApexClassDeployer` (`src/adapter/org/apexClassDeployer.ts`) carries every deploy of a run — the compile check, each mutant and the final restore — through a chain of routes (`src/adapter/org/deployRoutes.ts`), fastest first, and stops at the first one that deploys the class:

```text
deploy(class, restore policy?)
│
├─ 1. DirectCompileRoute       one compileClasses call (Apex SOAP API)
│        carries: a class of the org's own namespace, and no restore policy
├─ 2. CompositeContainerRoute  container + member + deploy request in one
│        carries: everything   request, then poll
└─ 3. ContainerRoute           one request per record, then poll
         the last resort: every org offers it
```

The routes are strategies behind one interface (`carries`, `attempt`); the order they are given in, in `createOrgEngine`, is the whole policy. The chain itself has four rules:

- **A route answers one of three ways.** `deployed` stops the chain. A thrown error stops it too: a refusal to compile (`DeploymentFailedError`) is the answer about that body, and any other route would give the same one at twice the cost — and so is any failure of a deploy the org has already taken, a poll timeout included. Only `unavailable`, which says the org cannot be reached this way at all, hands the deploy to the next route.
- **Not carrying is not failing.** `carries(request)` is a property of the class or of the request. A route that does not carry one deploy is passed over without a word and asked again for the next.
- **A route given up stays given up.** An org that cannot serve a route will not start to mid-run, so the chain remembers it for the session: one wasted call per run, not one per mutant. It is said once, through the route's own notice (`direct-compile-fallback`, `composite-deploy-fallback`). The next route is engaged before the reason is reported, so a report that throws cannot stop the class from being deployed.
- **The last resort is not one of the preferred routes.** `ContainerRoute` has no `unavailable` to answer: nothing comes after it, so it deploys or it throws, and the chain has no "no route left" case to handle.

**Direct compile.** `ApexClassCompiler` posts the body to the Apex SOAP API's `compileClasses`: one synchronous call that compiles and saves the class, with nothing to submit and nothing to poll. Measured on a Developer Edition org against the container cycle below, with a changed body each time (n = 8 each): 765 ms and one API call against 2525 ms and nine at the median, and a 57-mutant campaign whose deploys took 199 s of its 231 s went from 186 s to 84 s. How much it saves depends on how fast the org's own container queue is: on a scratch org the container cycle took about 1.3 s and the direct compile 0.9 s, so the same campaign went from 91 s to 77 s — and from 494 API calls to 123. A refused body comes back as an ordinary answer (`success: false` with every problem's line, column and message) and is raised as the same `DeploymentFailedError`, worded exactly as the container words it — `[classes/<Name>.cls:<line>:<column>] <problem>` — so a verdict reads the same whichever route produced it. The org saves the same bytes on both routes (it trims leading and trailing whitespace on both); a carriage return is sent as a character reference, because an XML parser would otherwise turn a CRLF into a bare LF.

The route does not carry two kinds of deploy:

- **A class that belongs to another namespace than the org's own.** A direct compile names its class by the source alone and the org resolves that name in its own namespace, so a class another namespace owns would be compiled as a new class rather than replace the one under mutation. `isOwnNamespace(class, org)` is the whole predicate; such a class only ever goes by its Id.
- **The restore.** It names a test policy (`RUN_TESTS` when the run succeeded, `SKIP_TESTS` when it is abandoned), which a direct compile has no place for. So `OrgMutationTestBed.restore` goes through the same chain and lands on the first container route still in use.

And it is unavailable when the call fails without a verdict: a backend without the Apex SOAP API (the local aer server answers `501 Operation not implemented`), a refused request, an answer that is not a compile result. A SOAP fault is reported by its own sentence rather than by its envelope.

**API version.** `compileClasses` saves the class at the version of the URL it is posted to, whatever version the class had; the container routes keep the class's own version. Measured on an org whose maximum and connection version were 68.0, with a class saved at 66.0:

| Request | Class `ApiVersion` after |
|---|---|
| `compileClasses` at 68.0 (the connection's version) | 68 |
| `compileClasses` at 66.0 | 66 |
| `compileClasses` at 31.0 | 31 |
| composite container submit | 66 |
| `compileClasses` at 69.0 (above the org's maximum) or 30.0 (retired) | refused with `UNSUPPORTED_API_VERSION`, class unchanged |

So `ApexClassCompiler.compile` takes the class's `Body` and `ApiVersion` and posts at `ApexClass.ApiVersion` (read with the body, spelled `toFixed(1)` in the URL), never at the connection's version; `--api-version` governs the version of requests only. Nothing else changes: the container routes already keep the version. A version the SOAP endpoint refuses fails the call without a verdict, so the route is unavailable like any other — given up for the run with one notice — and a container route deploys the class at its own version.

**Container deploy.** The Tooling API **MetadataContainer** pattern: a container, the class as its member, a deploy request, then polling, wrapped in a `try { … } finally { deleteContainer(id) }` so orphaned containers don't accumulate on the target org. The two container routes differ only in how those three records are submitted:

- **`CompositeContainerRoute` submits them in one composite request**, all or none (`ApexClassRepository.submitInOneRequest`, then `completeDeploy`). It saved about 270 ms per deploy on a Developer Edition org (416 ms against 687 ms) and nothing measurable on a scratch org (364 ms against 377 ms). Only the submission can make the route unavailable: a submission that did not go through created nothing, so it says nothing about the class and leaves nothing to clean. Only the refused step says why (every other one answers `PROCESSING_HALTED`), so its code and message are the reason reported.
- **`ContainerRoute` submits them one request each** (`ApexClassRepository.update`), as every version of the plugin has. It is the last resort because it is the one every backend serves: the local aer server answers 404 to the composite resource and 501 to the direct compile, so there a run pays those two calls once, says so, and deploys this way from then on.

One container per deploy, rather than one per run, was measured and left out: a failed deploy leaves its member in the container, and the org then refuses a second member for the same class there (`DUPLICATE_VALUE`), so reuse would need failure bookkeeping and an end-of-run release that a dry run never reaches — for one background delete per mutant.

```text
┌─────────────────────┐
│  MetadataContainer   │  Name: MutationTest_{timestamp}
│  (create)            │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│  ApexClassMember     │  MetadataContainerId ──► container.id
│  (create)            │  ContentEntityId ──────► apexClass.Id
│                      │  Body ─────────────────► mutated source
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ContainerAsyncRequest │  MetadataContainerId ──► container.id
│  (create)            │  IsCheckOnly: false
│                      │  IsRunTests: true by default; false only for the
│                      │  failure-path rollback restore
└──────────┬──────────┘
           │
           ▼
     ┌───────────┐   exponential backoff
     │  Polling   │◄────────────────────┐
     │  Loop      │   100ms → 2s        │
     └─────┬─────┘   (factor 1.5)       │
           │                            │
     ┌─────▼─────┐    No    ┌──────────┴─┐
     │ Terminal   ├─────────►│  Retrieve  │
     │ State?     │          │  + sleep   │
     └─────┬─────┘          └────────────┘
           │ Yes                │
           │                    │ Date.now() > deadline?
           │                    ▼
           │               PollTimeoutError
           │               (default 5 min; configurable)
           ▼
  Completed | Failed | Error | Aborted
           │
           ▼
  ┌────────────────────────────────────┐
  │ finally {                          │
  │   fire-and-forget                  │
  │   MetadataContainer.delete(id)     │
  │   — rejections swallowed; Salesforce│
  │     reaps after 24h on failure      │
  │ }                                  │
  └────────────────────────────────────┘
```

**Poll configuration**. `PollOptions = { initialIntervalMs?, maxIntervalMs?, timeoutMs? }` is validated at construction: negative intervals and the racy `timeoutMs === 0` throw. A negative `timeoutMs` is accepted as "immediate timeout" for test harnesses.

`RUN_TESTS` / `SKIP_TESTS` and the `RestorePolicy` type they form live in
`src/port/mutationTestBed.ts` — a port module, not `src/adapter/org/apexClassRepository.ts`
where they lived before the port extraction — because `MutationTestBed.restore(policy)` is a
method on the port's own interface. `ApexClassRepository.update(apexClass, testPolicy:
RestorePolicy = RUN_TESTS)` imports them back from the port. `OrgMutationTestBed.restore` is
the only caller that ever passes the non-default `SKIP_TESTS`, on the failure-path rollback
described in [`process()` Method Decomposition](#process-method-decomposition) — the org has
usually just exhausted a test-run quota when that path runs, so skipping tests on the restore
deploy is also the cheapest request the plugin can still make.

---

## Scoring Algorithm

```text
                    All Mutants
                        │
            ┌───────────┼───────────┐
            │           │           │
        CompileError  Valid      RuntimeError
        Ignored       Mutants    (excluded)
        (excluded)
                        │
              ┌─────────┼─────────┐
              │                   │
           Killed              Survived
          (detected)          (undetected)

  Score = |Killed| / |Valid Mutants| × 100

  Where Valid Mutants = All Mutants - CompileErrors - RuntimeErrors - Ignored
```

When Valid Mutants is empty there is no score: it is `null`, logged as `Mutation score: n/a (no mutant was scored)`, and `--threshold` is not applied.

A higher score means the test suite is better at detecting mutations. `RuntimeError` is left out of the score because the evaluation threw before the tests gave a verdict (a network or authorization failure says nothing about the tests); the report keeps the status. `Ignored` mutants — disabled by a source comment, never run (see [Disable Comments](#disable-comments)) — leave the denominator like `CompileError`: `APEX_SCORE_POLICY.excluded` is `{ CompileError, RuntimeError, Ignored }`. A run whose every mutant is ignored never reaches scoring (the all-disabled guard errors first).

---

## Targeted Test Execution

A key performance optimization: only the test methods that **cover the mutated line** are executed per mutation, taking the union across every class in the `-t` perimeter.

```text
Baseline Test Run (synchronous for a single-class perimeter, asynchronous otherwise — see Transport Selection)
    │
    ▼
testMethodsPerLine: Map<line, Set<TestMethodId>>   TestMethodId = "classId.methodName"
    │                                               (shown below as "ClassName.methodName" for readability)
    │  Line 10 → { FooTest.testA, BarTest.testB }
    │  Line 15 → { FooTest.testA }
    │  Line 20 → { FooTest.testB, BarTest.testB }
    │
    ▼
Mutation on Line 15:
    → only run FooTest.testA

Mutation on Line 20:
    → only run FooTest.testB, BarTest.testB
```

Qualifying the token by its declaring class's org **Id** — minted once at the org boundary by both `CoverageStrategy` implementations and reused by `GroupExecutor` for outcome attribution — is what keeps kill/survive verdicts exact when two perimeter classes declare a method with the same name; a bare `methodName` map would silently collapse `FooTest.testA` and `BarTest.testA` into one entry. Qualifying by Id rather than by name additionally keeps two perimeter classes that share a bare *class* name across namespaces (`-t Foo -t pkg.Foo`) from merging, which a name-based id could not have told apart. The report translates each Id back to its resolved display spelling — see HTML Report Generation.

This dramatically reduces the number of test executions per mutation cycle.

---

## HTML Report Generation

The reporter transforms internal results to the [Stryker Mutation Testing Report Schema v2](https://github.com/stryker-mutator/mutation-testing-elements):

```text
ApexMutationTestResult
    │
    ├─ resolveSafeOutputDir(outputDir)
    │   ├─ caller (run.ts) has already validated that outputDir
    │   │  exists via oclif `Flags.directory({ exists: true })`.
    │   │  The reporter does NOT mkdir: the plugin may be installed
    │   │  under a more privileged user than the invoker, and
    │   │  auto-creating paths would let a crafted -r flag write
    │   │  into places the invoker cannot otherwise reach.
    │   ├─ path.resolve must be inside process.cwd()
    │   └─ realpath(outputDir) must also be inside cwd — blocks
    │      symlinks whose target is outside the project root
    │
    ├─ transformApexResults()
    │   ├─ testFiles?: keyed by every class in the perimeter, in
    │   │   user-supplied order. Each entry lists that class's
    │   │   observed test methods as { id, name } — id and name are
    │   │   both the qualified "ClassName.methodName", the class's
    │   │   *resolved display spelling* (its TestClassResolution
    │   │   entry, namespace-qualified when foreign) translated from
    │   │   the internal classId-qualified TestMethodId — sorted; a
    │   │   perimeter class that covered no tested mutant still gets
    │   │   an entry with tests: []. Built from the union of every
    │   │   mutant's coveredBy; the whole key is OMITTED (not an
    │   │   empty object) when that union is empty — dry run, or
    │   │   every mutant a CompileError or Ignored — so the app renders no test
    │   │   view at all.
    │   ├─ language: 'java' (Apex ≈ Java for highlighting)
    │   ├─ source: original Apex source
    │   └─ mutants[]:
    │       ├─ id, mutatorName, replacement
    │       ├─ status: Killed|Survived|NoCoverage|CompileError|RuntimeError|Pending|Ignored
    │       ├─ statusReason?: for Ignored, the comment's reason or the
    │       │   default "Disabled by an apex-mutation-testing comment at
    │       │   line <n>"; the app shows it with the mutant
    │       ├─ coveredBy? / killedBy?: the same resolved-display-
    │       │   spelling "ClassName.methodName" strings, read off the
    │       │   mutant's attribution. Both absent when the mutant carries no
    │       │   attribution (CompileError, RuntimeError, Pending, Ignored —
    │       │   no test outcomes were observed); killedBy is also
    │       │   omitted, not emitted empty, when nothing killed it.
    │       ├─ testsCompleted: covering methods that actually
    │       │   reported before the run bailed. maxFailedTests: 0
    │       │   aborts the run at the first failure on either
    │       │   transport, so this is normally lower than
    │       │   coveredBy.length on a killed mutant — that gap is
    │       │   expected, not a bug.
    │       └─ location: { start: {line,column}, end: {line,column} }
    │
    ├─ loadMutationTestElements()
    │   └─ createRequire + readFile from the vendored
    │      `mutation-testing-elements` npm package (no CDN)
    │
    ├─ serializeReportForScript() → neutralise every
    │   context-escape sequence before inlining JSON:
    │     </  → <\/
    │     <!--  → <\!--
    │     -->   → --\>
    │     <script (case-insensitive) → <\script
    │     U+2028 / U+2029 → \u2028 / \u2029
    │
    └─ HTML template (bundle inlined, data in a data island):
        <script>{vendored mutation-testing-elements JS}</script>
        <mutation-test-report-app>
        <script id="mutation-report-data" type="application/json">
          {neutralised JSON}
        </script>
        <script>
          app.report = JSON.parse(
            document.getElementById('mutation-report-data').textContent
          );
        </script>
```

This layout avoids the three classes of attack the old `app.report = { … }` inline assignment left open: script-data end tags inside mutant source, CDN tampering, and U+2028/2029 injection. It also keeps e2e snapshots small — the `tooling/normalize-e2e-snapshot.mjs` script strips the inlined bundle before committing.

---

## Flow Engine

`sf apex mutation flow run` mutates a Flow's metadata XML and scores it with the Flow's
FlowTests. It shares the Apex engine's report page, line-range parsing, score formula,
test transport and port layout, and owns only what is Flow-specific. The command is marked
`state = 'beta'` until an E2E run on sample flows backs it in CI.

```text
src/commands/apex/mutation/flow/run.ts   flags, typed-error rendering, threshold, { score }
src/flow/FlowMutationOrchestrator.ts     lifecycle (ports only, no @salesforce/* import)
src/flow/FlowValidator.ts                record-triggered / autolaunched, no Pause, no Screen,
                                         no delete / platform event / schedule trigger
src/flow/FlowMutantGenerator.ts          one parse, every mutator, mutator filter, line filter
src/flow/flowPaths.ts                    Scheduled / Async Paths, elements only the Async Path reaches
src/flow/mutators/*                      5 Flow mutators over a read-only FlowXmlDom
src/flow/xml/FlowXmlDom.ts               namespace-aware DOM + source offsets + XmlEdit
src/port/flowSourceProvider.ts           FlowSourceProvider: read the flow and its FlowTests
src/port/flowTestBed.ts                  FlowTestBed: prepare / evaluate / restore
src/port/flowErrors.ts                   typed rejections the command renders
src/adapter/org/orgEngine.ts             createOrgFlowEngine: API ≥ 66.0, org allow-list, no namespace
src/adapter/org/orgFlowSourceProvider.ts Test Discovery + Metadata API retrieve
src/adapter/org/orgFlowTestBed.ts        version modes, guards, FlowTest unpinning, revert, restore
src/adapter/org/flowMetadataRepository.ts in-memory zip deploy / retrieve (jsforce + jszip)
src/adapter/org/flowVersionRepository.ts Tooling FlowDefinition / Flow versions: list, activate, delete
src/adapter/org/flowTestResultRepository.ts FlowTestResult rows: which version each FlowTest ran
src/adapter/org/flowTestDiscovery.ts     GET /tooling/tests?category=flow
src/reporter/FlowHTMLReporter.ts         maps results onto the shared report page
```

### Lifecycle

```text
sf apex mutation flow run -f Account_After -o MySandbox
│
├─ 1. ENGINE            createOrgFlowEngine(ctx)
│                         API version < 66.0  → FlowApiVersionTooLowError
│                         not IsSandbox = true, not OrganizationType = 'Developer Edition'
│                           → ProductionOrgError (the guard both commands share — see
│                           Doctrine: an allow-list with no bypass; dry runs included;
│                           a failed check fails closed)
│                         NamespacePrefix set → FlowNamespacedOrgError
├─ 2. READ              FlowSourceProvider.readFlow(apiName, testNames?)
│                         -t given: names normalised (FlowTesting.<flow>.<t>, <flow>.<t>, <t>),
│                           each once whatever its case
│                         else: Test Discovery lists this flow's FlowTests by name
│                         one retrieve: Flow + only those FlowTests (singlePackage zip)
│                         names matched in any case, then used as the org spells them
│                         a FlowTest whose <flowApiName> is another flow counts as missing
│                         no FlowTest: the Flow alone is retrieved — FlowNotFoundError when
│                           nothing answers to the name, else NoFlowTestsError
├─ 3. VALIDATE + GENERATE    no org write before this point
│                         unknown mutator name → warning; none selected → error (as Apex)
│                         Async Path → an info line; Scheduled Path → one too (not on a dry run)
├─    ── DRY RUN EXIT ──     mutants Pending, report written, { score: null }
├─ 4. PREPARE           FlowTestBed.prepare
│                         snapshot versions, refuse a marked version or FlowTest, pick the mode,
│                         re-read the source (bytes and versions unchanged), read FlowTestResult
│                         — the first write (unpinning, else the baseline deploy) sets
│                           needsRestore(); from then the restore runs on every exit
├─ 5. BASELINE          the original goes through the per-mutant cycle; every FlowTest must pass
├─ 6. EVALUATE          per mutant: applyEdits(original, edits) → evaluate → verdict
│                         org still as the run left it? → deploy (marked)
│                         activate mode: temp Draft (marked, Id recorded on the reading that
│                         follows the deploy, the last look before the write) → activate
│                         → Active is that Id? → run + completeness + version check
│                         → original Active again → temp deleted (org at its snapshot)
│                         3 RuntimeErrors in a row → FlowRuntimeErrorStreakError
├─ 7. RESTORE           FlowTestBed.restore — skipped when nothing was written; throws when the
│                         org is not back to its snapshot (run + restore failure → both kept)
└─ 8. REPORT + SCORE    FLOW_SCORE_POLICY; --threshold as in the Apex command
```

### The org is the source

The run reads the Flow and its FlowTests from the org and never reads or writes the local
project, except the optional configuration file: every deploy is a zip built in memory
(`FlowMetadataRepository`), so an interrupted run never leaves a mutant in the working tree.
A Metadata API retrieve returns the latest version of a Flow — a Draft beside the Active
version included (checked on a sandbox) — which is the version every deploy of the run
overwrites or supersedes.

The source is read before `prepare` takes its snapshot, so `prepare` reads it again between two
listings of the versions: the Flow and every selected FlowTest must be byte for byte what the
mutants are built from, and the versions must not have moved, or the run is refused before
any write (`FlowChangedOutsideRunError`, `FlowTestChangedOutsideRunError`). Otherwise a save
in between would be the snapshot, and the restore would write the stale source over it.

A namespaced org is refused up front (`FlowNamespacedOrgError`): on a Developer Edition with
a namespace, the runner answers "Invalid ID or name" to every name the plugin can give a
FlowTest. The Tooling API documents `FlowTesting.<namespace>.<flow>` for that case; it is a
follow-up, once it can be verified on such an org.

### Which version a FlowTest runs

Checked on a sandbox, through the synchronous and asynchronous test resources and
`sf flow run test` alike: the test runner runs a FlowTest against **one** version of its
Flow — the Active one, or the latest when none is Active. A FlowTest associated
(`flowTestFlowVersions`) with versions that do not include that one is skipped silently: the
synchronous resource counts it in `testsRan` but returns no row, the asynchronous one reports
the run as Skipped. A FlowTest with no association always runs. Associating a FlowTest with a
Draft that sits beside an Active version therefore never runs that Draft, so a mutant can only
be tested by being, for the duration of its FlowTests, the version the runner picks.

### Version modes

The test bed snapshots the Flow's versions (`FlowVersionRepository.listVersions`) before its
first write and picks a mode from them:

| Versions | Mode | Per evaluation (baseline and every mutant) | Restore |
| --- | --- | --- | --- |
| latest is Active | `activate` | deploy the XML as a temporary Draft beside the Active version, activate it (`FlowDefinition.activeVersionNumber`), run the FlowTests, activate the original again, delete the temporary version | original Active again, every version the run created deleted |
| latest is a Draft, none Active | `overwrite` | deploy the XML over that Draft, in place; run the FlowTests | the original content deployed back |
| a Draft beside an Active version | — | refused: `FlowDraftBesideActiveError` — testing the Draft means activating it, after which it can never be a Draft again | — |
| latest Obsolete, InvalidDraft, none | — | refused: `UnsupportedFlowVersionStateError` | — |

Every deployed XML is a Draft; a version only becomes Active through the explicit activation
the same evaluation undoes, so between two evaluations the org holds exactly its snapshot, and
a mutant is live in the sandbox only while its own FlowTests run — the same exposure as the
Apex engine, which replaces the class under test in the org. A Flow is capped at 50 versions:
`activate` needs one free slot and refuses to start otherwise (`FlowVersionLimitError`).
Deleted version numbers are reused, so the temporary version keeps the same number throughout.

Every write is decided on a reading of the versions made right before it, and on one only.
The reading that follows a deploy both records what the deploy created and is the last look
before the activation; the reading that follows the test run both attributes versions and
tells whether the original has to be activated again. A second reading at either point cost a
round trip per evaluation and narrowed nothing: the gap before a write is that write's own
round trip, whichever reading came last. The reading that opens an evaluation stays, although
another one closed the evaluation before it: what happens between two evaluations belongs to
the caller, and the run never writes on a reading older than its own last await.

Every XML an evaluation deploys — the baseline's included, in both modes — carries
`[apex-mutation-testing]` (`TEMPORARY_VERSION_MARKER`) in its description, followed by a
token unique to the deploy (`run=<run id>.<deploy number>`, `deployMarker`). In `activate`
mode the marker is what gives the run a version of its own: a Draft deployed with content
identical to the Active version creates no version at all. In both modes it is what a run
interrupted before its restore (Ctrl+C, a cancelled job, a restore that failed) leaves behind:
the next run reads the descriptions of every version (`Flow.Description`) and refuses with
`FlowLeftoverVersionError` while any carries it, rather than take the leftover mutant for the
original. The restore of the `overwrite` mode deploys the original content unmarked. A
description is not truncated (checked on a sandbox with 2,500 characters), so the marker is
appended to it.

For the run, every selected FlowTest loses its `flowTestFlowVersions` and so follows the
version the runner picks, and the start of its description gets a marker naming the versions
it was associated with: `[apex-mutation-testing pins=3,4]`. The next run refuses a FlowTest
carrying it (`FlowTestLeftoverError`, quoting the pins), since after an interruption the
marker is the only record of them. The restore deploys the original XML back.

**Residual risk, documented rather than handled:** in `overwrite` mode, a run killed outright
(`kill -9`, a cancelled CI job) after its first deploy leaves a marked mutant in the Draft, and
the Draft's original content existed only in the run's memory; a Draft keeps no history. The
next run refuses it, but the content must come back from source control. As in the Apex
command, Ctrl+C is not intercepted.

Running a mutant Active is visible to more than its FlowTests. A Flow with a Scheduled Path
gets an info line at the start of a run that deploys — actions already scheduled may run
against a mutant meanwhile — and one with an Async Path another, dry runs included: FlowTests
do not run the Async Path, so the elements only it reaches, and the formulas only they use, get
no mutant (`flowPaths.ts`). A real transaction can also start an interview on a temporary
version while it is Active — a Scheduled Path waiting, a paused interview — and the org refuses
to delete a version with one: the restore then fails, naming that version, and the next run
refuses the marked version until it is removed.

Names follow the org: Salesforce API names are case-insensitive, and the retrieve and Test
Discovery answer to any spelling, but report their own — and the test runner, given another
spelling, runs nothing and reports success (checked on a sandbox). So the Flow and FlowTest
names given are matched in any case and replaced by the org's own before anything else uses
them.

### Guards

The run checks the org's own state rather than trusting the model above:

- **Untouched before every write.** The sandbox may be shared, and a run may be long. Before
  each deploy, and before the restore deploys a Draft's original
  content or a FlowTest back, the versions
  are listed and compared with those the run last left, **record Ids and statuses included**:
  a version somebody saved (a Draft saved in place gets a new Id), added, removed, activated
  or deactivated meanwhile raises `FlowChangedOutsideRunError` before the run writes over it.
  The only Id the run expects to change is the one its own deploys give the Draft in
  `overwrite` mode; an activation keeps every Id (checked on a sandbox).
- **Version guard.** After every deploy — a refused one included — and after every activation
  and revert, the versions are re-listed and compared with what must hold at that point:
  the snapshot (`overwrite` mode, a refused deploy, after a revert), the snapshot plus exactly
  one new Draft with the original still Active (after an `activate` deploy), or that plus the
  temporary version Active (after its activation). Anything else raises
  `FlowVersionGuardError`. Version numbers and the Active one are compared here.
- **Unpin read-back.** The unpinned FlowTests are **retrieved again**: one that comes back still
  associated with versions — or does not come back — raises `FlowTestPinError`. What came
  back is kept: the restore re-pins a FlowTest only while the org still holds exactly that,
  and reads the re-pinned ones back (`FlowTestRestorePinError` when their associations differ).
  A FlowTest somebody edited or deleted meanwhile is reported, never written over or recreated
  (`FlowTestChangedOutsideRunError`).
- **Activation by Id.** An activation names a version number, and numbers are reused. The
  version activated is the record the reading that follows the deploy attributed to the run,
  with nothing awaited between that reading and the activation; right after it, the Active
  version must be that record — otherwise the original is activated again at once and the
  run stops (`FlowChangedOutsideRunError`).
- **Executed version.** The runner never says which version it ran, but `FlowTestResult` does
  (`FlowVersionNumber`). It is read before and after every FlowTest run
  (`FlowTestResultRepository`); the rows that are new or rewritten must exist and all name the
  version under test, or `FlowTestVersionError` is raised.
- **No silent pass.** Only a `Fail` or `CompileFail` row kills a mutant. When none failed, every
  requested FlowTest must have a `Pass` row: one missing or skipped raises
  `FlowTestsNotRunError` — a RuntimeError for a mutant, the end of the run at the baseline —
  since the synchronous resource reports a skipped test by its absence (checked on a sandbox:
  `testsRan` 1, no row).
- **Deploy outcome.** A deploy is a refusal (`FlowDeployFailedError`, a verdict) only when at
  least one component failed. A timeout, a cancellation, an org-wide failure or an unreadable
  status is `FlowDeployNotCompletedError`: a status read may fail twice in a row before the
  polling gives up, a deploy still running after the poll timeout is cancelled and followed
  again — except a restore deploy, which is never cancelled — and one that still does not
  finish is kept as pending. Nothing
  read while it may land can be trusted, so the run stops at once — no revert — and the restore
  first waits for it, then records whatever it created. A deploy request that fails before the
  org returns an id may still have been queued; the restore runs regardless: the org runs one
  deploy at a time, in the order received (checked on a sandbox: a second deploy stays
  `Pending`, not started, until the first one ends), so the restore's own deploys land after
  it. Whatever such a deploy creates carries the marker, so the next run would refuse it.
- **Revert.** In `activate` mode the revert (original Active again, temporary version
  deleted, snapshot checked) runs after every evaluation, whatever happened in it; when it
  fails, `FlowRevertError` carries its failure and the evaluation's own.
- **Only the run's own versions.** Every version with a number the run did not leave **and
  carrying the token of the run's latest deploy** is recorded by **record Id** as created by
  the run; the overwritten Draft's new Id is adopted only when the Draft carries that token.
  The marker alone would not do: Flow Builder copies a version's description into the version
  saved from it, so a colleague's "Save As New Version" from a temporary version carries the
  marker — but an earlier deploy's token. A save landing while the run's deploy is in flight
  carries neither, so it is never taken for the run's (the guard then stops the run, and the
  revert leaves that version alone). Only the reading that directly follows the run's deploy
  attributes anything: any later one would also see a colleague's save made from the run's own
  version, which carries the latest token too. When that reading failed (a network blip), the
  next one — before a write, in the revert or in the restore — takes its place.
  Only recorded versions are ever deleted, and the original is only activated again over one
  of them: an Active version the run did not set (`FlowForeignActiveVersionError`), or none at
  all, is left as it is — except when the run's own activation, by number, made a colleague's
  record Active (their save re-keyed the Draft between the check and the activation, seen on a
  sandbox): that activation is undone at once, the original Active again, before the run
  stops. Numbers alone would not do: a deleted temporary version's number is given to the next
  version created.
- **Residual window, documented.** The Metadata API has no conditional deploy, and a deploy
  while the latest version is a Draft overwrites it. A colleague's "Save As New Version"
  landing in the seconds between the run's check and its own deploy landing is therefore
  overwritten by the run's deploy; the guard then stops the run. Every other change made
  outside the run is detected before the run writes over it.

These errors extend `FlowOrgSafetyError`: unlike a transport failure on one mutant, they abort
the run, and the restore follows. A deploy or activation the org refuses
(`FlowDeployFailedError`) is, per mutant, the not-compilable verdict — reported once the org is
known to be at rest.

### Restore

`restore()` attempts every step whatever the outcome of the one before, in this order:
FlowTests back to their original XML, the original version Active again over a version the run
created (`activate` mode), every version the run created deleted — never an Active one — then
the Draft's original content deployed back unless the flow was changed outside the run
(`overwrite` mode), and finally the versions compared with the snapshot — numbers, the Active
one, record Ids (except the overwritten Draft's) and no version left marked. A change made
outside the run is never undone: it makes the restore fail, naming it. A pending deploy is
waited for before any step; if it still does not finish, nothing is attempted and the restore
fails with that alone. A deploy request that failed before the org returned its id cannot be
waited for: every step still runs, but the restore fails, saying such a deploy may still
land. A FlowTest is re-pinned only while the org holds exactly what the run's deploy left in
it (the read-back taken right after that deploy, or failing one, the XML the run deployed — a
FlowTest deploy that was pending is never read back later, when a colleague's edit could be
taken for the run's; a FlowTest reads back byte for byte as deployed, checked on a sandbox); otherwise it is reported, with how to associate it again, rather than
written over. A re-pinned FlowTest is read back and must carry its original versions, in any
order, and no marker. Every FlowTest is accounted for — those changed outside the run and
those that came back wrong are all reported — and only a put-back that did not get through is
left for a later `restore()` to retry. Nothing is restored — nor
announced — when the run was refused before its first write (`FlowTestBed.needsRestore`,
set right before the first deploy is attempted).
Any failure is kept, and the restore throws a `FlowRestoreError` carrying all of them. The
orchestrator restores on every exit once `prepare` has started — `prepare` itself is already a
write — and composes errors the way `executeMutationLoopWithRollback` does: the run failure
leads, the restore failure is kept beside it (`FlowRunAndRestoreError`, both rendered through
the bundle), and a failed restore on the success path fails the command. As in the Apex
command, a failed run writes no report.

### Mutants are edits

A mutator receives the parsed `FlowXmlDom` and returns `FlowMutation`s: a description plus
`XmlEdit`s — `{ start, end, replacement }` offsets into the original XML. The mutated document
is only built, by `applyEdits`, when the mutant is deployed. Generation is therefore one parse
and linear in the size of the Flow (`ConnectorBypassMutator` indexes connectors once instead
of searching the document per element), a mutant costs a few numbers rather than a copy of the
document, and every byte an edit does not touch reaches the org exactly as retrieved. A
mutant is located by its **anchor** — the span it changes as a user reads it, not an edit's:
bypassing an element edits its predecessors' connectors but is anchored on the element, and a
formula mutant rewrites the whole expression but is anchored on its token (entities, CDATA and
CRLF mapped back by `FlowXmlDom.textOffsets`). The report marks the anchor and `--lines`
filters on its first line. `--include-mutators` / `--exclude-mutators` (or the `flow` section
of the configuration file) select mutators by name, with or without the `Mutator` suffix; as
in the Apex command, a name no mutator answers to is warned about and skipped, and a filter
leaving no mutator is an error. Element names are
compared as text in JavaScript; nothing is ever interpolated into a query.

| Mutator | Mutation |
| --- | --- |
| `RecordTriggerTypeMutator` | `recordTriggerType` Create ↔ Update, CreateAndUpdate → Create / Update; no → Create when the flow uses `IsChanged` (the org refuses it) |
| `FormulaExpressionMutator` | each non-empty `'…'` / `"…"` literal emptied; each `&&` ↔ `\|\|`, `==` ↔ `!=` — by token, never inside a literal, a `{!…}` merge field or a `/* … */` comment |
| `ConnectorBypassMutator` | rewire every connector into an element to its successor; a terminal element loses each connector, decision outcome, default outcome or loop exit leading to it (never the start's, a loop's next-value or a fault connector) |
| `DecisionOperatorMutator` | per condition: invert its comparison operator, or, when it has none to invert (IsNull, IsChanged…), its boolean — `booleanValue` or `$GlobalConstant.True/False` |
| `AssignmentMutator` | empty / fill a string, invert a boolean (literal or global constant), zero / one a number, swap Add ↔ Subtract (not on text or a collection, not with a text or collection value, not by zero) |

An element only the Async Path reaches gets no mutant, nor does a formula only such elements
use, directly or through other formulas and text templates. A formula nothing uses keeps its
mutants: they survive, and the report shows it unused. A delete-triggered, platform
event-triggered or schedule-triggered Flow is refused by the validator: FlowTests cannot run
it.

### Scoring

`calculateMutationScore` (`src/service/mutationScore.ts`) is the one formula both commands
use — unrounded, so a `--threshold` means the same on both. Both commands leave `RuntimeError` out of the denominator: a thrown error is a failed evaluation, not a verdict. A Flow fault during a FlowTest comes back as an ordinary failing row (`Killed`), so a Flow `RuntimeError` can only be a transport failure. An empty denominator yields no score (`null`, n/a line) and the threshold is not applied.

### FlowTest execution

FlowTests run through `ApexTestRunner.runFlowTests`, the same sync-first, async-fallback
transport as Apex tests: the test runner addresses a Flow's tests as the methods of one class,
`FlowTesting.<flow API name>`, so a FlowTest run is single-class and synchronous whenever the
org allows it. On the sandbox the asynchronous resource occasionally reported a run Skipped
right after a synchronous one; with no row returned, that mutant is a `RuntimeError` (left out
of the score), never a verdict. Three `RuntimeError`s in a row after a passing baseline mean the
run itself is broken (a session expired, a FlowTest was deleted), and stop it.

---

## Data Flow Summary

```text
                  Salesforce Org
                 ┌──────────────┐
                 │  ApexClass   │◄──── read / update (deploy mutant / rollback; failure-path rollback skips tests)
                 │  TestService │◄──── runTestSynchronous / runTestAsynchronous (baseline + per-mutant)
                 │  Describe    │◄──── SObject field metadata
                 └──────┬───────┘
                        │
              ┌─────────▼──────────┐
              │ src/adapter/org/    │
              │ Repository + Runner │
              │ (implements ports)  │
              └─────────┬──────────┘
                        │  EngineBundle (src/port/ interfaces,
                        │  built once by adapter/org/orgEngine.ts)
         ┌──────────────▼──────────────┐
         │    MutationTestingService   │
         │                             │
         │  source ──► TypeDiscoverer  │
         │              │              │
         │         TypeRegistry        │
         │              │              │
         │  source ──► MutantGenerator │
         │              │              │
         │         ApexMutation[]      │
         │              │              │
         │    ┌─────────▼──────────┐   │
         │    │   per mutation:    │   │
         │    │  mutate → deploy   │   │
         │    │  → test → classify │   │
         │    └────────────────────┘   │
         │              │              │
         │    ApexMutationTestResult   │
         └──────────────┬──────────────┘
                        │
              ┌─────────▼──────────┐
              │    Reporters       │
              │                    │
              │  HTMLReporter      │
              │  → Stryker schema  │
              │  → HTML report     │
              │  (both paths)      │
              └────────────────────┘
```

---

## Testing Strategy

Four test tiers with distinct scopes and runners:

```text
┌────────────────────────────────────────────────────────────┐
│  E2E Tests (shell scripts, real org, post-publish)         │
│  npm run test:e2e                                          │
│  setup → execute command → git diff snapshot → teardown    │
├────────────────────────────────────────────────────────────┤
│  NUT Tests (Vitest, mocked Connection)                     │
│  vitest run --config vitest.config.nut.ts                  │
│  SfCommand.run() with mocked org, validators, services     │
├────────────────────────────────────────────────────────────┤
│  Integration Tests (Vitest, real ANTLR parsing)            │
│  test/integration/*.integration.test.ts                    │
│  Source → parse → mutate → verify mutations                │
├────────────────────────────────────────────────────────────┤
│  Unit Tests (Vitest, 100% coverage threshold)              │
│  test/unit/**/*.test.ts                                    │
│  Isolated class/function tests with mocked dependencies    │
└────────────────────────────────────────────────────────────┘
```

| Tier | Runner | Config | Org Required | Speed | Scope |
| --- | --- | --- | --- | --- | --- |
| Unit | Vitest | `vitest.config.ts` | No | ~8s | Class-level isolation |
| Integration | Vitest | `vitest.config.ts` | No | Included in unit run | ANTLR parse + mutate |
| NUT | Vitest | `vitest.config.nut.ts` | No (mocked) | ~1.5s | Command-level with mocked org |
| E2E | npm scripts | N/A | Yes | Minutes | Full plugin command against real org |

**NUT tests** use Vitest's `vi.mock()` (auto-hoisted) with static imports to mock `@salesforce/core` and `@salesforce/sf-plugins-core` at the module level. Variables read directly inside mock factories are declared with `vi.hoisted()` to ensure they are initialized before factory execution.

**E2E tests** run the published plugin command via `sf apex mutation test run`,
normalize the generated HTML report (parse embedded JSON, sort mutants deterministically
by line/column/mutatorName/replacement, replace volatile timestamps), then validate via
`git diff` against a committed HTML snapshot. The validate step displays the diff before
failing for CI debugging. Teardown (class redeployment) always executes even on failure.

The `aer-e2e` leg of the same workflow runs the E2E fixture against the latest aer release (`aer server test/classes`, authenticated with a seeded loopback session token). It runs unlicensed, needs no secret, and so also runs for fork pull requests. `tooling/compare-e2e-statuses.mjs` compares the ordered (id, mutator, replacement, status) tuples of the aer report with the org snapshot. Only the latest aer release is supported.

**Unit coverage of the execution-ports layering** adds three surfaces under `test/unit/`,
alongside the existing `test/unit/service/` and `test/unit/mutator/` trees: `test/unit/port/`
covers the port modules' own exports that need no adapter — `CompilationCheckFailedError`
and the `RUN_TESTS`/`SKIP_TESTS` distinctness — since the port interfaces themselves are
type-only and generate no runtime surface to test; `test/unit/adapter/org/` covers the org
engine's port implementations and the four repositories they wrap, including
`OrgMutationTestBed`'s prepare-before-evaluate/restore precondition guard, which is
unreachable by construction and so must be driven directly from a test; and the NUT suite
covers the command's wiring of `createOrgEngine` end to end (see
[Execution Ports](#execution-ports)).

**`rejects.toThrow('message')` passes on an `undefined` rejection.** Vitest coerces the
rejection reason before matching, so a promise that rejects with `undefined` satisfies a
string matcher. The hazard is only reachable where the thrown value is *computed* rather
than constructed inline — `throw someFactory(...)` — because a mutant can gut the factory
into returning `undefined` and the assertion still passes, leaving the mutant alive. At
such a site, also assert `await expect(p).rejects.toBeInstanceOf(Error)`, sharing **one**
promise variable across both assertions so the subject is not executed twice.
`throw new Error('literal')` is not exposed. Exactly one computed-throw site exists today
(`mutationTestingService.ts`), so the pairing is applied there rather than behind a helper.

**Test fixtures** (`test/classes/Mutation.cls`, `MutationTest.cls` and `MutationBulkTest.cls`)
are shared across NUT and E2E tiers. `Mutation.cls` contains constructs triggering all 26
mutators. `MutationTest.cls` provides 100% line coverage. `MutationBulkTest.cls` is the second
perimeter class the E2E run exercises `-t MutationTest,MutationBulkTest` against: it declares
one method, `testNum`, deliberately colliding with `MutationTest.testNum` while covering only
`Mutation.num`, so the collision is observable without doubling every mutant's attribution or
the run's async-test consumption.

---

## Self-Mutation Testing Infrastructure

The project uses [Stryker](https://stryker-mutator.io/) to measure the quality of its **own** test suite. This is meta-testing: Stryker mutates the TypeScript source (`src/`) and runs the Vitest tests to verify that mutations are detected.

```shell
npm run test:mutation
```

The HTML report is written to `reports/mutation/index.html`.

### Infrastructure Files

| File | Purpose |
| --- | --- |
| `stryker.config.mjs` | Stryker configuration — runner, scope, reporters, thresholds |
| `vitest.config.mutation.ts` | Vitest config for mutation runs — includes both unit and integration tests |

`coverageAnalysis: 'perTest'` enables per-test mutation filtering — only tests that cover a mutated line are run for that mutant, dramatically reducing execution time.

### Score Baseline

| Metric | Value |
| --- | --- |
| Total mutants | 3273 |
| Killed | 3232 |
| Timeout | 30 |
| Survived (equivalent) | 11 |
| **Mutation score** | **99.66%** |

Refreshed after the execution-ports refactor (`src/port/`, `src/adapter/org/`). The total moved for **two reasons at once**, so the raw delta against
the prior baseline (2333 total, 94.51%) is not a single-cause comparison: `src/port/**/*.ts`
joined `stryker.config.mjs`'s `mutate` scope in Part 2 of this refactor (four new files with
their own mutants), and the refactor itself is new/rewritten code across
`src/adapter/org/` (three new port implementations plus `orgEngine.ts`) and `src/service/`
(`mutationTestingService.ts`, `groupExecutor.ts` restructured around the port).

**This baseline predates the rescope that removed the engine factory, the `concurrency`
member and the disposal contract, so it should be re-measured before being diffed against a
fresh report.**

The survivor count fell sharply even as the mutant count grew (128 → 11): most of the
previously-documented equivalent survivors lived in code this refactor rewrote outright
(`verifyCompilation`, `selectCoverageStrategy`, `evaluateMutation`/`classifyError` — all gone,
replaced by `testBed.prepare`/`evaluate` and `GroupExecutor.evaluateGroup`), and the new code
was built under the same 100 % coverage gate plus the golden-UI-sequence and edge-matrix
tests this refactor added, which killed mutants the old, more loosely-tested code left
standing. Ten of the eleven current survivors are byte-identical carryovers from files this
refactor moved but did not rewrite (`apexClassRepository.ts`, `apexTestRunner.ts`,
and single-element-array edge cases in `groupExecutor.ts`/`mutationTestingService.ts` that
predate this branch) — confirmed by diffing each surviving line against `main`. They are not
re-audited here; they fall under categories 1-5 below, already accepted before this refactor
started. Only one survivor is new to this branch, and it is called out under category 6.

### Confirmed Equivalent Survivors

The current survivors are all confirmed equivalent — no additional test can ever kill them.
They fall into six categories:

**1. ANTLR grammar guarantees**

The ANTLR `apex-parser` always produces well-formed parse trees. Guards that check structural invariants of valid AST nodes are dead code: `ctx.childCount > 0`, `node instanceof TerminalNode`, `ctx.start !== null`, `ctx.stop !== null`. Mutations that replace these guards with constants survive because the guarded path is never reached with a non-conforming value.

**2. Dead fields (`ApexMethod`)**

`ApexMethod.startLine` and `ApexMethod.endLine` are stored but never read by any downstream consumer. Mutations to their default values or initialization expressions are unobservable.

**3. `??` vs `||` on always-undefined values**

Several patterns use `value ?? fallback` where `value` is structurally guaranteed to be `undefined` (never `null`, `0`, `''`, or `false`). Stryker mutates `??` to `||`, which is semantically identical when the left operand is always `undefined`.

**4. Defensive guards on well-formed input**

Some mutators contain `if (!token)` guards as safety nets. Because all call sites pass non-null tokens (enforced by the ANTLR grammar and TypeScript types), the false branch is never executed. Mutations to these guards survive because no test can reach the guarded branch. A related shape appears in the ports layer, on a new file, but is **not** a survivor: `OrgMutationTestBed`'s `requireOriginal()` throws when `evaluate`/`restore` runs before `prepare` — unreachable by construction, since the service always calls `prepare` first (§ [Execution Ports](#execution-ports)). Both the guard's condition and its message are pinned: a unit test calls `restore` on a fresh bed and asserts the rejection *with a message matcher*, so the `StringLiteral` mutant on the diagnostic text is killed too. It is recorded here only because the baseline run above predates that matcher and still counts it among the survivors.

**5. Identity-preserving operator swaps in unreachable contexts**

A small number of arithmetic and logical mutations swap operators in expressions whose values are constrained to a single outcome by the enclosing logic (e.g., a constant that is always zero after a previous null guard). These are semantically equivalent to the original regardless of the operator used.

**6. Port capabilities declared ahead of their consumer**

An earlier draft of this refactor declared `MutationTestBed.concurrency` and an
`AsyncDisposable` teardown contract ahead of the second engine that was expected to need them.
That engine proved unnecessary (see [Execution Ports](#execution-ports)) and both members were
removed, so neither appears in the current scope. The finding worth keeping: Stryker generated
**no mutant at all** for either — a bare numeric-literal property initializer is outside every
mutator in the default catalog, and an intentionally empty method body is skipped by the
`BlockStatement` mutator. A capability declared without a consumer is therefore invisible to
mutation testing in both directions: it cannot be killed, and it cannot survive.

`src/commands/**` stays deliberately outside the scope: it holds only the oclif command
shell, whose wiring the NUT suite covers end to end rather than per mutant.

---

## Adding a New Mutator

1. Create a class extending `BaseListener` in `src/mutator/`
2. Implement the relevant `enter*` ANTLR hooks
3. Call `createMutationFromParserRuleContext(ctx, replacement)` or `createMutationFromTerminalNode(node, replacement)` to register mutations
4. Add a `MUTATOR_NAME` entry and a `MUTATOR_REGISTRY` entry in `MutantGenerator` (name + factory function)
5. The Proxy-based `MutationListener` automatically dispatches to the new mutator — no changes needed in the aggregation layer
6. The new mutator is automatically available for include/exclude filtering by its registry name

For type-aware mutators, accept `TypeRegistry` in the constructor and use `typeRegistry.resolveType()` to make type-informed decisions.

---

## Configuration

### Config File

Optional JSON file at `.mutation-testing.json` (or custom path via `--config-file`):

```json
{
  "mutators": {
    "include": ["ArithmeticOperator", "BoundaryCondition"]
  },
  "testMethods": {
    "exclude": ["testSlowIntegration"]
  },
  "threshold": 80,
  "skipPatterns": ["System\\.debug", "LoggingUtils\\."],
  "lines": ["10-50", "100-120"]
}
```

### CLI Flags

| Flag | Type | Description |
| --- | --- | --- |
| `--include-mutators` | string[] | Mutator names to include (exclusive with exclude) |
| `--exclude-mutators` | string[] | Mutator names to exclude (exclusive with include) |
| `--include-test-methods` | string[] | Test method names to include — bare `methodName`, qualified `ClassName.methodName`, or namespace-qualified `ns.ClassName.methodName` (exclusive with exclude) |
| `--exclude-test-methods` | string[] | Test method names to exclude — bare `methodName`, qualified `ClassName.methodName`, or namespace-qualified `ns.ClassName.methodName` (exclusive with include) |
| `--threshold` | integer | Minimum mutation score (0-100) for success |
| `--skip-patterns` | string[] | RE2 regex patterns — lines matching any pattern are excluded from mutation |
| `--lines` | string[] | Line ranges (e.g., `10-50`, `100`) — only mutate lines within these ranges |
| `--config-file` | file | Path to config file (must exist) |

### Merge Precedence

```text
CLI flags > config file > defaults (all mutators, all tests, no threshold)
```

`ConfigReader.resolve()` merges config file values with CLI flag overrides using `??` (CLI wins when present). Include/exclude pairs are mutually exclusive — enforced by oclif `exclusive` flag attribute. `skipPatterns` and `lines` follow the same merge precedence: CLI flags override config file values.

**Config file shape is validated before merging.** `readConfigFile()` returns the raw `JSON.parse` result — deliberately `unknown`, not a cast — and `assertConfigShape()` parses it through a zod schema, returning the validated value. The schema is the single source of truth: `MutationTestingConfig` is `z.infer<typeof configSchema>`, so a field cannot be added to the type and forgotten in the check. Unknown keys are stripped rather than rejected, so a config written for a newer plugin version stays readable by an older one.

zod is already in the dependency graph via `@salesforce/core`, so declaring it direct adds no install weight — but it must stay pinned to the same version to remain deduped.

Errors are reported through the message bundle, not zod's default text: the failing `issue.path` names the field (`mutators.include.1` for a bad array element), and the offending value is read back out of the input to name the type found, since zod reports `expected` but not `received`. Four keys cover every shape the schema can reject — `error.configFieldNotStringArray`, `error.configEntryNotString`, `error.configFieldNotNumber`, `error.configFieldNotBoolean`.

The field that makes this load-bearing is `lines`. Both `validate()` and `parseLineRanges()` walk it with `for...of`, and `for...of` iterates a **string** character by character — so a scalar where an array belongs is not a type error at runtime, it is a different, silently-accepted input:

```text
{"lines": "5"}      → validate ACCEPTED → allowedLines {5}     (accidentally right)
{"lines": "42"}     → validate ACCEPTED → allowedLines {4, 2}  (silently wrong scope)
{"lines": "90-100"} → validate THROWS "Invalid line range '-'" (loud, but baffling)
{"lines": ["90-100"]} → allowedLines {90…100}                  (correct)
```

The `"42"` row is the reason the check exists: the run mutates lines 4 and 2, reports a score for them, and warns about nothing. Every other array-typed config field is consumed by `.map()`, which strings do not have, so those fail fast on their own — `lines` was the only silent one.

### Class Name Validation

Every Apex class name — the `-c` class under mutation and every `-t` perimeter class — must
match `/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)?$/` before any file or org I/O: an
Apex identifier, optionally preceded by one namespace qualifier and a dot (`MyClass` or
`MyNamespace.MyClass`). `ApexClassRepository.readBodyCandidates` /
`readIdentities` reach the Tooling API through jsforce's `.find()`. Constraining the name
to this grammar rejects a typo at the CLI boundary rather than as a puzzling zero-row org
result, and covers every one of those call sites at once rather than one. A name that fits
the grammar but contains the object-record separator `__` (e.g. `ns__MyClass`) is rejected
separately: it cannot compile as an Apex identifier, so it can only be the object/field
convention typed by mistake for the dotted class convention — the error names the dotted
spelling to use instead.

Suite names are deliberately excluded from this rule: they name a different field
(`ApexTestSuite.TestSuiteName`), reach the org through `ApexTestSuiteRepository`, and their
permitted character set is not the class identifier grammar.

### SOQL Literal Safety

The grammar above is a **usability** guard. Query-text integrity is a separate concern and
belongs to the layer that builds the query, not to a validator four modules upstream —
`src/adapter/org/soqlLiteral.ts` owns it.

Exactly two characters can alter a query from inside a single-quoted literal: a quote closes
it, and a backslash escapes whatever follows — including the closing quote, which lets the
literal run on into the rest of the `WHERE` clause. Neither builder this layer hands values
to handles both: jsforce's `soql-builder` escapes quotes and leaves backslashes raw, and
`@salesforce/apex-node` builds `... WHERE Name = '${shortName}' ...` with no escaping at all
(in `getApexClassIds` / `buildSuite`, a path `ApexTestRunner` never takes — it only calls
`runTestSynchronous` / `runTestAsynchronous`).

So the module splits by ownership:

- **Queries this layer writes itself** are escaped. `escapeSoqlLiteral` doubles backslashes
  *before* escaping quotes — the order is load-bearing, since the reverse would let a
  payload's own trailing backslash escape the backslash just added in front of the closing
  quote. `toSoqlLiteralList` wraps it for `IN` clauses; `ApexTestSuiteRepository` is its
  only consumer today.
- **Predicates handed to a builder whose escaping this layer does not own** are refused.
  `assertSoqlLiteralSafe` throws on a quote or a backslash at the three `.find({ Name })`
  sinks in `ApexClassRepository`. No reachable input reaches that throw — `ConfigReader`
  rejects both characters first — which is the point: the guard exists so that widening the
  class-name grammar makes the query fail to build rather than build wrong. It is a plain
  `Error` — deliberately outside the message bundle, and deliberately *not* quoting the
  rejected value: this is an invariant breach aimed at whoever widened the grammar, and
  echoing attacker-shaped text into CLI output would make the guard its own output sink.

`EntityDefinition.DeveloperName` reads are left unguarded on purpose. Those names are not
user text — they are identifiers the ANTLR Apex lexer produced from source the org already
compiled, so a guard there would be asserting against the lexer, not against an input.

### Mutator Registry

`MutantGenerator` maintains a `MUTATOR_REGISTRY` array mapping `MutatorName` constants to factory functions. `filterRegistry()` unifies include/exclude into a single code path: build a `Set<string>` of normalized names, then `MUTATOR_REGISTRY.filter(entry => isInclude ? match : !match)`. Case-insensitive matching. Unknown names trigger a warning. All mutators excluded → error. The warning goes through the spinner for Apex and the `OutputSink` for Flow, from the `info.unknownMutatorName` bundle key, with the name sanitized; it no longer uses `process.emitWarning`. The listener's optional `visitErrorNode` member is declared type-only (`declare visitErrorNode?`), so no suppression directive is needed.

Disable comments name mutators by the same registry names, so each mutation has to carry one. `ApexMutation.mutationName` is the mutator's class name (`BoundaryConditionMutator`), which is not the registry name (`BoundaryCondition`). `compute()` stamps the registry name after the walk: `RegisteredMutation = ApexMutation & { registryName }`, looked up in a `constructor.name → entry.name` map built from the very instances it created for that run (`stampRegistryNames()`). The lookup is by exact class identity, never by stripping a suffix, so `BaseListener`, `ApexMutation` and the mutators are unchanged. `registeredMutatorNames()` exposes the full registry's names to the comment engine, so `all` and name validation do not depend on the run's mutator filter.

---

## Pertinent Mutant Detection

Two additional filters allow users to focus mutation testing on the most relevant code regions, reducing noise from boilerplate, logging, or irrelevant lines.

### Skip Patterns (`--skip-patterns` / `skipPatterns`)

Exclude source lines matching RE2 regex patterns from mutation. Lines whose source text matches any pattern are skipped entirely — no mutations are generated for them.

```shell
--skip-patterns "System\.debug" "LoggingUtils\."
```

Typical use cases: skip logging statements, debug output, or generated boilerplate.

### Line Ranges (`--lines` / `lines`)

Restrict mutations to specific line ranges. Only lines within the specified ranges are eligible for mutation.

```shell
--lines 10-50 100-120
```

Useful for focusing on a specific method or recently changed code.

### `isLineEligible()` — Unified Line Filter

`MutationListener.isLineEligible(line)` encapsulates all line-level eligibility checks at the Proxy level, replacing the previous `coveredLines.has()` check. All filters are **intersected** — a line must pass every active filter to be eligible:

```text
isLineEligible(line)
    │
    ├─ line is falsy?                              → false
    │
    ├─ coveredLines.has(line)?                     → false if not covered
    │     (always active — baseline coverage)
    │
    ├─ allowedLines defined AND                    → false if outside range
    │  !allowedLines.has(line)?
    │     (active only when --lines provided)
    │
    ├─ skipPatterns.length > 0 AND                 → false if any pattern matches
    │  sourceLines[line-1] matches any pattern?
    │     (active only when --skip-patterns provided)
    │
    └─ otherwise                                   → true (eligible)
```

When `--lines` is not provided, `allowedLines` is `undefined` (no range filter). When `--skip-patterns` is not provided, `skipPatterns` is an empty array (no pattern filter). This means the default behavior (no flags) is identical to the previous `coveredLines.has()` check.

The two configurable filters live in `src/service/lineEligibility.ts` (`isLineWithinAllowed`, `isLineSkipped`) rather than inline, because the empty-mutation-set diagnosis below replays the same rules. One definition per rule means a change to either filter cannot silently make the diagnosis disagree with the walker.

### Diagnosing an Empty Mutation Set

When `MutantGenerator.compute()` returns zero mutations, the mutators are rarely the cause — far more often one of the user's own filters emptied the candidate set first. Reporting the class-wide covered-line count in that situation is actively misleading, because that count is taken *before* `--lines` narrowing. `diagnoseNoMutations()` (`src/service/noMutationsDiagnosis.ts`) replays the line filters over `coveredLines` and reports the **first** filter that emptied the set, so the message names the flag the user actually has to change:

```text
diagnoseNoMutations({ coveredLines, allowedLines, skipPatterns,
                      sourceLines, mutatorFilterActive })
    │
    ├─ no covered line within allowedLines?    → 'line-range'
    │                                            (error.noMutationsInLineRange)
    │
    ├─ every in-range line skipped by pattern? → 'skip-patterns'
    │                                            (error.noMutationsAfterSkipPatterns)
    │
    ├─ mutator filter active?                  → 'mutator-filter'
    │                                            (error.noMutationsForMutatorFilter)
    │
    └─ otherwise                               → 'no-mutable-pattern'
                                                 (error.noMutations)
```

Every reason reports the count of the set that was actually examined — `coveredCount` for `line-range`, `inRangeCount` for `skip-patterns`, `eligibleCount` for both `mutator-filter` and `no-mutable-pattern`. The last one matters: on a narrowed run the class-wide covered count is precisely the misleading figure the change exists to remove, so the fall-through arm reports eligible lines too. With no flags set the two coincide, so an unfiltered run reports the same number it always did.

`mutatorFilterActive` is answered by `mutantGenerator.mutatorFilterNarrows()` rather than re-derived from the filter object, so the diagnosis cannot disagree with the registry the walker actually ran. Two shapes leave the full registry in place and must therefore never be blamed: an empty list (`{"mutators": {"include": []}}` in a config file) and a list whose names match no mutator (a typo in `--exclude-mutators`).

`MutationTestingService.buildNoMutationsError()` maps each reason onto its message key, echoing the raw `--lines` ranges the user typed for the `line-range` case. The diagnosis runs only on the empty path, so the Proxy's hot path stays uninstrumented. Precondition: `coveredLines` is non-empty — `extractCoveredLines()` throws `error.noCoverage` before this point.

A second guard sits one step later, for the opposite shape: mutations were generated, but every one is disabled by a comment ([Disable Comments](#disable-comments)). `assertSomeMutationActive()` throws `error.allMutationsDisabled` (the count and the class) in `applyDisableComments()`, after the generation line and the directive warnings, so the user sees which comments were read. It fires in a real run and in a dry run, before any deploy, the same contract as the empty set, which also errors in a dry run. Without it the run would deploy nothing and end with an n/a score that no threshold checks. It is not a `diagnoseNoMutations()` reason: that replay covers the filters that remove mutants before they exist, and a comment marks a mutant that does.

### Disable Comments

Source comments mark mutants as `Ignored` instead of removing them, so the report says what was disabled and why. Three `src/service/` modules, one reason to change each:

| Module | Owns |
|---|---|
| `disableComment.ts` | The grammar. `readDisableComment(body)` turns a comment body into `not-a-directive`, `malformed`, or a directive `{ verb, scope, mutators: { all, names }, reason }`. ANTLR-free. |
| `disabledMutations.ts` | The semantics. `findDisabledMutations(mutations, tokenStream, registeredNames)` returns `{ disabled: Map<ApexMutation, DisablingComment>, problems }`. |
| `disableCommentMessage.ts` | The wording of the warnings, rendered from the message bundle. |

```text
// apex-mutation-testing <disable|restore> [next-line] <all|Mutator[,Mutator…]>[: reason]
```

Grammar, in `readDisableComment`: the keyword, the verb and the names are case-insensitive; the text after the first `:` is the reason (an empty reason is no reason); a name must be an identifier; `all` mixed with names acts as `all`. A body that starts with the keyword but breaks the grammar (unknown verb, missing or invalid list) is `malformed`; a body without the keyword is `not-a-directive`.

Carriers: the `LINE_COMMENT` and `COMMENT` tokens of the token stream the type-discovery parse already produced, so no extra parse. A string literal is a different token, and an ApexDoc `/** */` is not a `COMMENT` token, so neither is read.

Placement, in the pipeline: directives apply **after** `isLineEligible()`. A mutant the line filters or the mutator filter removed never exists, so it is never `Ignored`. `findDisabledMutations()` is a pure step called from `generateMutations()` after `compute()`, not a fifth eligibility rule: the Proxy's hot path stays untouched, and a filter drops a mutant where a directive marks it and keeps a reason.

Semantics fold, per mutant, matched on `mutation.target.startToken.line`:

```text
state(line) = rangeState(line)                      range directives anchored before the line,
                                                    applied in source order
              then every next-line directive whose  applied on top, in source order
              target is the line

apply(disable X) → state[X] = this comment          later wins: the last disabling comment
apply(restore X) → delete state[X]                  keeps its reason

mutant is Ignored  ⇔  state(line) holds fold(registryName)
reason             =  that comment's reason ?? "Disabled by an apex-mutation-testing
                      comment at line <comment line>"
```

- **Names**: `all` expands to every registered name. Unknown names are dropped from the directive and reported once per comment (case-folded duplicates collapse); the known names still apply. Names are folded to lower case on both sides of the match.
- **Anchor line**: the comment's end line (`token.line` plus the newlines inside it). A range covers lines strictly after its anchor, so a comment never covers code on its own line, and a multi-line `/* */` anchors where it ends. The *comment line* used in warnings and in the default reason is its start line.
- **next-line target**: the first code line strictly after the anchor, where a code line is a line holding a token on the default channel. Blank lines and comment-only lines are skipped. No code line after it: nothing happens, no warning. Stacked `next-line` comments share the target and apply in source order, so the last one's reason wins.
- **Specificity**: `next-line` is overlaid on the range state, so it beats a range; among ranges, the later directive wins. `restore next-line X` re-enables X for the target line only; the next line is back to the range state. `restore` of a name nothing disabled is a no-op.

The engine is linear in its input. Each `next-line` target is resolved once by a binary search over the sorted code lines. The range state is then built by one forward sweep over the sorted distinct mutation lines, consuming range directives as their anchor falls behind, and each mutation is a map lookup in its line's state.

| Problem | Result |
|---|---|
| Unknown name in a list | `info.unknownMutatorInComment` warning with the class, line and name; the known names apply |
| Keyword present, grammar broken | `info.malformedDisableComment` warning with the class and line; the directive is ignored |
| `next-line` with no code line after it, `restore` with nothing disabled | nothing, no warning |

Problems are rendered as spinner sentences through `announceSkips`, like the other in-service warnings; none of them stops the run.

How the result travels: `generateMutations()` returns the full mutation list and the `disabled` map. `buildCampaign()` filters the active list out of it; only the active list reaches grouping, the time estimate, the progress total, every deploy and every test run. `mergeIgnored()` (real run) and `buildDryRunResult()` (dry run) rebuild the full list in generation order, creating each `Ignored` mutant through `toIgnoredMutant()` — `describeMutant()` supplies the identity fields (`id`, `mutatorName`, `location`, `replacement`, `original`) both the executor and the service share — with `statusReason` set. With an empty map the loop's result object is returned untouched, so a run without directives is unchanged.

The console generation line is `N mutations generated (K disabled by comments)` when K > 0, and the plain `N mutations generated` otherwise.

### re2js for Regex Safety

Skip patterns use [re2js](https://github.com/le0pard/re2js) — a pure-JS port of Google's RE2/J
— instead of JavaScript's built-in `RegExp`. re2js accepts RE2 syntax and guarantees
**linear-time** matching, preventing ReDoS (Regular Expression Denial of Service) attacks from
malicious or poorly written patterns, with zero native code and zero install scripts. Pattern
compilation is validated at configuration time — invalid patterns fail fast with a descriptive
error.

`src/service/skipPattern.ts` defines the port the rest of the codebase depends on, so the regex engine stays out of `mutationListener.ts`, `mutantGenerator.ts`, and `mutationTestingService.ts`:

```typescript
interface SkipPattern {
  test(line: string): boolean
}

compileSkipPattern(pattern: string): SkipPattern
```

`compileSkipPattern` is the re2js-backed adapter: it compiles the pattern and returns a
`SkipPattern` whose `test()` matches via RE2JS's unanchored substring `test()` on the DFA path.
Compilation throws the raw engine error — the port stays domain-agnostic and leaves user-facing
wrapping to the caller. `ConfigReader.compileSkipPatterns` catches that error and wraps it as
`Invalid skip pattern '<p>': <reason>`.

### Data Flow

```text
CLI flags / config file
    │
    ▼
ConfigReader.resolve()
    └─ validate lines (format + start ≤ end)
    │
    ▼
MutationTestingService constructor
    ├─ ConfigReader.compileSkipPatterns(skipPatterns)
    │     → string[] → SkipPattern[] (validates RE2 compilation)
    └─ ConfigReader.parseLineRanges(lines)
    │     → string[] (e.g. ["10-50","100-120"]) → Set<number> (expanded)
    │
    ▼
MutantGenerator.compute(..., skipPatterns, allowedLines)
    │
    ▼
MutationListener(mutators, coveredLines, skipPatterns, allowedLines, sourceLines)
    │
    ▼
Proxy → isLineEligible(line) gates every enter*/exit* dispatch
```

---

## InlineConstantMutator — Handler Strategy

`InlineConstantMutator` uses a **Handler Strategy pattern** to dispatch literal mutations. A `Map<LiteralDetector, LiteralHandler>` pairs ANTLR terminal node detectors with type-specific handlers:

```text
enterLiteral(ctx)
    │
    ├─ ctx.IntegerLiteral()? ──► IntegerLiteralHandler   [0, 1, -1, v+1, v-1]
    ├─ ctx.LongLiteral()?    ──► LongLiteralHandler      [0L, 1L, -1L, v+1L, v-1L]
    ├─ ctx.NumberLiteral()?   ──► NumberLiteralHandler    [0.0, 1.0, -1.0, v+1.0, v-1.0]
    ├─ ctx.StringLiteral()?   ──► StringLiteralHandler    '' (skip if already empty)
    ├─ ctx.BooleanLiteral()?  ──► BooleanLiteralHandler   true ↔ false
    └─ ctx.NULL()?            ──► NullLiteralHandler      type-appropriate default
```

**CRCR strategy** (Constant Replacement with Constant Replacement — PIT nomenclature): For numeric types, candidates `[0, 1, -1, value+1, value-1]` are deduplicated via `Set` and filtered to exclude the original value. This ensures boundary-sensitive mutations without generating identity replacements.

### Null Literal Resolution

`NullLiteralHandler` walks up the AST to determine what type the `null` literal inhabits:

```text
null literal
    │
    ├─ in ReturnStatement? ──► resolve enclosing method return type via TypeRegistry
    │
    └─ in LocalVariableDeclaration / FieldDeclaration?
       └─ ctx.typeRef().text ──► classifyApexType() ──► getDefaultValueForApexType()
```

A `T[]` type defaults to `new List<T>()`.

`typeRef()` is used instead of `children[0]` to handle modifiers like `final` that shift child indices.

### Expression Type Classification (`astUtils.resolveExpressionType`)

Numeric literal classification follows Apex language rules:

```text
text starts with digit?
    ├─ ends with L/l?      ──► LONG
    ├─ contains '.'?       ──► DOUBLE
    └─ otherwise           ──► INTEGER
```

`resolveExpressionType` returns a `ResolvedType`, which lets `ArgumentPropagationMutator` compare numeric arguments to method parameter types with `isSameType`.

---

## Further Improvements Not Implemented

This section documents approaches that were considered for reducing equivalent mutants but deliberately not implemented, and explains why.

### SMT-Based Equivalence Detection

**What it is**: Using a Satisfiability Modulo Theories (SMT) solver (e.g., Z3, MEDIC) to statically prove that a mutated expression is semantically equivalent to the original — for example, proving `a + 0 ≡ a` in all models.

**Why not implemented**:

1. **Apex platform coupling**: The vast majority of Apex code touches Salesforce platform types (`SObject`, `Limits`, `Database`, `SOQL results`) whose semantics are not modelled by standard SMT theories. Encoding these would require a custom Salesforce theory layer, which is a major research project in its own right.

2. **Small pure-expression subset**: SMT is only tractable for closed, pure arithmetic/boolean expressions. In practice, almost every non-trivial Apex mutation involves method calls or platform-dependent state, putting it outside the scope where SMT provides value.

3. **Engineering cost vs. impact**: Integrating a JVM or native SMT solver into a Node.js Salesforce CLI plugin adds non-trivial dependency weight, increases build complexity, and introduces solver timeout risks — all for a payoff limited to a small fraction of mutations (integer arithmetic with literal operands).

4. **Static identity guards already cover the easy cases**: The guards documented in [Equivalent Mutant Avoidance](#equivalent-mutant-avoidance) — `isLiteralZero`, `isLiteralOne`, `isIdentityOperand`, and the post-op-in-return context checks — eliminate the most common SMT-detectable equivalences with zero added complexity.

**Alternative explored**: Lightweight symbolic analysis for constant-folding cases (e.g., `0 + 0`, `1 * 1`) — assessed as having negligible real-world frequency and therefore not worth the implementation effort.

---

### Mutant Subsumption

**What it is**: Post-hoc filtering that removes a mutation from the result set when another mutation already "subsumes" it — i.e., any test that kills mutation B also kills mutation A, so A is redundant. Example: if `a > b → false` subsumes `a > b → a != b`, the latter can be removed.

**Why not implemented**:

1. **Wrong cost model for Apex**: Each mutant requires a full Salesforce org deployment + Apex test execution cycle (seconds to minutes per mutant). Subsumption filtering happens *after* generating the mutant set, so it does not reduce deployment cost — it only reduces the number of entries in the report. The bottleneck is org round-trips, not report size.

2. **Requires running tests first**: Subsumption analysis needs test execution results to determine which tests kill which mutants. This makes it a post-processing concern that would require significant orchestration changes (retain per-test kill sets, compare across all mutants). The benefit — a cleaner report — does not justify this overhead.

3. **Correct approach is pre-generation filtering**: The effective way to reduce redundancy in this codebase is to *not generate* equivalent or dominated mutations in the first place (via identity guards, type-aware checks, and context guards). This is the approach taken throughout the mutators.

4. **Static subsumption is undecidable in general**: Dynamic subsumption requires test execution. Static subsumption (proving at parse time that mutation B is dominated by A) is only decidable for specific patterns and overlaps heavily with the SMT-based approach, which is already ruled out above.
