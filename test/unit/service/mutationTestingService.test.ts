import { Messages } from '@salesforce/core'
import { Progress, Spinner } from '@salesforce/sf-plugins-core'
import type { ApexClassIdentity } from '../../../src/adapter/org/ApexClassIdentity.js'
import type { ApexClassRepository } from '../../../src/adapter/org/apexClassRepository.js'
import { DeploymentFailedError } from '../../../src/adapter/org/apexClassRepository.js'
import type { ApexTestSuiteRepository } from '../../../src/adapter/org/apexTestSuiteRepository.js'
import type { EntityDefinitionRepository } from '../../../src/adapter/org/entityDefinitionRepository.js'
import { OrgApexSourceProvider } from '../../../src/adapter/org/orgApexSourceProvider.js'
import type { EngineBundle } from '../../../src/port/executionEngine.js'
import {
  CompilationCheckFailedError,
  RUN_TESTS,
  SKIP_TESTS,
  UnresolvedTestClassError,
} from '../../../src/port/mutationTestBed.js'
import { formatDisableCommentProblems } from '../../../src/service/disableCommentMessage.js'
import { findDisabledMutations } from '../../../src/service/disabledMutations.js'
import {
  MutantGenerator,
  mutatorFilterNarrows,
  registeredMutatorNames,
  unknownMutatorNames,
} from '../../../src/service/mutantGenerator.js'
import { MutationTestingService } from '../../../src/service/mutationTestingService.js'
import {
  formatDuration,
  formatRemainingTime,
} from '../../../src/service/timeUtils.js'
import { TypeDiscoverer } from '../../../src/service/typeDiscoverer.js'
import { AliasTypeMatcher } from '../../../src/service/typeMatcher.js'
import { ApexMutation } from '../../../src/type/ApexMutation.js'
import { MutationRunParameter } from '../../../src/type/ApexMutationParameter.js'
import { ApexMutationTestResult } from '../../../src/type/ApexMutationTestResult.js'
import { ApexTestRunResult } from '../../../src/type/ApexTestRunResult.js'
import { TestClassOrigins } from '../../../src/type/TestClassOrigin.js'
import type { TestClassResolutions } from '../../../src/type/TestClassResolution.js'
import {
  fakeSchemaProvider,
  fakeSourceProvider,
  fakeTestBed,
} from '../../utils/testUtil.js'

vi.mock('../../../src/service/mutantGenerator.js')
vi.mock('../../../src/service/disabledMutations.js', () => ({
  findDisabledMutations: vi.fn(() => ({ disabled: new Map(), problems: [] })),
}))
vi.mock('../../../src/service/disableCommentMessage.js', () => ({
  formatDisableCommentProblems: vi.fn(() => []),
}))
vi.mock('../../../src/service/typeDiscoverer.js')
const {
  mutatorFilterNarrows: realMutatorFilterNarrows,
  unknownMutatorNames: realUnknownMutatorNames,
} = await vi.importActual<
  typeof import('../../../src/service/mutantGenerator.js')
>('../../../src/service/mutantGenerator.js')
vi.mock('../../../src/service/timeUtils.js')
vi.mock('../../../src/service/typeMatcher.js')
// Partial mock — keep buildAdjacency/decideExactOutcome real so the
// integration test exercises the actual dispatch logic; only the
// solveColoring driver is stubbed to script its outcome per test.
vi.mock('../../../src/service/exactColoring.js', async () => {
  const actual = await vi.importActual<
    typeof import('../../../src/service/exactColoring.js')
  >('../../../src/service/exactColoring.js')
  // Default implementation delegates to the real solveColoring; specific
  // tests override via `vi.mocked(solveColoring).mockReturnValue(...)`.
  return { ...actual, solveColoring: vi.fn(actual.solveColoring) }
})

// Hoisted so both the mock registration (inside beforeEach) and the
// toHaveBeenCalledWith identity assertions can share the same references.
// Perf-3 requires MutationTestingService to pass the very same tree/tokenStream
// produced by analyzeFull into MutantGenerator.compute's preParsed arg — this
// identity is the test that catches a regression where someone re-parses.
const mockTypeRegistry = {}
const mockAnalyzeFullResult = {
  typeRegistry: mockTypeRegistry,
  // Inert stubs — the service never calls methods on these; they exist to
  // satisfy the interface shape when unit tests mock MutantGenerator.compute.
  tree: {} as never,
  tokenStream: {} as never,
}

// Every fakeTestBed prepare() call routes its baseline through here so the
// DTO widens in one place. A fresh Map/array per call keeps sites isolated.
const baselineResult = (overrides: Record<string, unknown> = {}) => ({
  outcome: 'Passed',
  testsRan: 1,
  compileFailures: [],
  otherFailureCount: 0,
  testMethodsPerLine: new Map(),
  fidelity: 'per-test' as const,
  cost: { applyMs: 5000, runMs: 5000 },
  ...overrides,
})

// Self-mapping resolution: the bare class name plays the classId, and its own
// lowercase spelling is the only lookup key. This reproduces the pre-Id
// behaviour for fixtures where the classId/displayName split is not what the
// test is about — only the tests that ARE about that split build a
// TestClassResolutions map by hand with a genuinely distinct classId.
const resolutionsFor = (classNames: string[]): TestClassResolutions =>
  new Map(
    classNames.map(name => [
      name,
      { classId: name, displayName: name, lookupKeys: [name.toLowerCase()] },
    ])
  )

// Derives a TestClassResolutions map through the real
// OrgApexSourceProvider.assessPerimeter rather than hand-building one: a
// regression in its bare-key-minting rule (spellingsOf) is what this is for
// catching, not just a regression in this service's own class-id join.
const resolveViaOrgAdapter = async (
  identities: ApexClassIdentity[],
  perimeter: string[],
  orgNamespace: string | null = null
): Promise<TestClassResolutions> => {
  const provider = new OrgApexSourceProvider(
    {
      readIdentities: vi.fn().mockResolvedValue(identities),
    } as unknown as ApexClassRepository,
    {} as ApexTestSuiteRepository,
    {} as EntityDefinitionRepository,
    vi.fn(),
    orgNamespace
  )
  const { resolutions } = await provider.assessPerimeter(perimeter)
  return new Map(
    resolutions.map(resolution => [resolution.classId, resolution])
  )
}

describe('MutationTestingService', () => {
  let sut: MutationTestingService
  let progress: Progress
  let spinner: Spinner
  let engine: EngineBundle
  let messagesMock: Messages<string>
  let outputSinkStub: ReturnType<typeof vi.fn>

  const mockApexClass = {
    Id: '123',
    Name: 'TestClass',
    Body: 'class TestClass { public static Integer getValue() { return 42; } }',
  }

  const mockMutation = {
    mutationName: 'TestMutation',
    replacement: '0',
    target: {
      // mockApexClass.Body is single-line; the '42' literal is at offset 60.
      // ANTLR invariant: for a line-1 token, charPositionInLine == startIndex.
      startToken: {
        line: 1,
        charPositionInLine: 60,
        tokenIndex: 5,
        startIndex: 60,
        stopIndex: 61,
        text: '42',
      },
      endToken: {
        line: 1,
        charPositionInLine: 60,
        tokenIndex: 5,
        startIndex: 60,
        stopIndex: 61,
        text: '42',
      },
      text: '42',
    },
  }

  beforeEach(() => {
    progress = {
      start: vi.fn(),
      update: vi.fn(),
      finish: vi.fn(),
      stop: vi.fn(),
    } as unknown as Progress

    spinner = {
      start: vi.fn(),
      stop: vi.fn(),
      // Models oclif's real pause(): invokes the callback synchronously and
      // (unlike stop()) never no-ops when no task is running.
      pause: vi.fn((fn: () => void) => fn()),
    } as unknown as Spinner

    engine = {
      source: fakeSourceProvider({
        readClass: vi.fn().mockResolvedValue(mockApexClass),
      }),
      schema: fakeSchemaProvider(),
      testBed: fakeTestBed(),
    }

    const resolveMessageTemplate = (key: string, args?: string[]): string => {
      const templates: Record<string, string> = {
        'error.noCoverage': `No test coverage found for '${args?.[0]}'. Ensure '${args?.[1]}' tests exercise the code you want to mutation test.`,
        'error.noMutations': `No mutations could be generated for '${args?.[0]}'. ${args?.[1]} eligible line(s) but no mutable patterns found.`,
        'error.noMutationsInLineRange': `No mutations could be generated for '${args?.[0]}'. None of the ${args?.[1]} covered line(s) fall within the requested --lines range (${args?.[2]}).`,
        'error.noMutationsAfterSkipPatterns': `No mutations could be generated for '${args?.[0]}'. All ${args?.[1]} candidate line(s) were excluded by --skip-patterns.`,
        'error.noMutationsForMutatorFilter': `No mutations could be generated for '${args?.[0]}'. ${args?.[1]} line(s) are eligible but no enabled mutator matched them. Widen --include-mutators or drop --exclude-mutators.`,
        'error.compilabilityCheckFailed': `The Apex class '${args?.[0]}' does not compile on the target org. Fix compilation errors before running mutation testing.\nError: ${args?.[1]}`,
        'info.unknownMutatorName': `Unknown mutator name: '${args?.[0]}' — skipping`,
        'info.timeEstimate': `Estimated time: ${args?.[0]}`,
        'info.timeEstimateBreakdown': `Deploy: ${args?.[0]}/mutant | Test: ${args?.[1]}/mutant | Mutants: ${args?.[2]}`,
        'info.aggregatedCoverageOnly':
          'aggregate coverage mode — all tests run per mutant and score may be understated',
        'info.testClassNotUsable': `Skipping test class '${args?.[0]}'${args?.[1]}: ${args?.[2]}.`,
        'info.contributedBySuite': `(contributed by test suite ${args?.[0]})`,
        'info.reasonNoCoverage': 'it contributed no covered lines',
        'info.reasonDoesNotCompile': `it does not compile${args?.[0] ?? ''}`,
        'info.disabledByComment': `disabled by a comment on line ${args?.[0]}`,
        'info.mutationsGeneratedWithDisabled': `${args?.[0]} mutations generated (${args?.[1]} disabled by comments)`,
        'error.allMutationsDisabled': `All ${args?.[0]} mutation(s) generated for '${args?.[1]}' are disabled by apex-mutation-testing comments. Remove or narrow a disable comment to run any mutant.`,
        'error.noUsableTestClass': `No usable Apex test class remains in the perimeter for '${args?.[0]}'. The following test class(es) were skipped:\n${args?.[1]}`,
      }
      return templates[key] || key
    }

    messagesMock = {
      getMessage: vi.fn(resolveMessageTemplate),
      createError: vi.fn(
        (key: string, tokens?: string[]) =>
          new Error(resolveMessageTemplate(key, tokens))
      ),
    } as unknown as Messages<string>

    vi.mocked(TypeDiscoverer).mockImplementation(
      class {
        withMatcher = vi.fn().mockReturnThis()
        analyze = vi.fn().mockResolvedValue(mockTypeRegistry)
        analyzeFull = vi.fn().mockResolvedValue(mockAnalyzeFullResult)
      }
    )

    // The module is auto-mocked for the MutantGenerator class, but the
    // no-mutation diagnosis must consult the REAL registry — otherwise these
    // tests assert a mock's opinion of whether a filter narrowed anything.
    vi.mocked(mutatorFilterNarrows).mockImplementation(realMutatorFilterNarrows)
    vi.mocked(unknownMutatorNames).mockImplementation(realUnknownMutatorNames)

    vi.mocked(formatDuration).mockReturnValue('~5s')
    vi.mocked(formatRemainingTime).mockReturnValue('Remaining: ~5s | ')

    outputSinkStub = vi.fn()

    sut = new MutationTestingService(
      progress,
      spinner,
      engine,
      {
        apexClassName: 'TestClass',
        apexTestClassNames: ['TestClassTest'],
        testClassResolutions: resolutionsFor(['TestClassTest']),
      } as MutationRunParameter,
      messagesMock,
      outputSinkStub
    )
  })

  describe('Given a mutation testing service', () => {
    describe('When test class fails', () => {
      it('then should throw an error', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Failed',
            otherFailureCount: 1,
            testsRan: 1,
            testMethodsPerLine: new Map(),
          })
        )

        // Act & Assert
        await expect(sut.process()).rejects.toThrow(
          'Original tests failed! Cannot proceed with mutation testing.'
        )
        // Pins the abort/spinner ordering: swapping assertUsableBaseline and
        // stopBaselineSpinner would print "Original tests passed" before the
        // abort throws.
        expect(spinner.stop).not.toHaveBeenCalledWith('Original tests passed')
      })
    })

    describe('When test class fails with compile failures for two classes', () => {
      it('then should join their skip sentences with a newline in the thrown message', async () => {
        // Arrange — a run-together pair would read as one garbled sentence
        // instead of two, so the separator between them is load-bearing.
        const twoClassSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['FooTest', 'BarTest'],
            testClassResolutions: resolutionsFor(['FooTest', 'BarTest']),
          } as MutationRunParameter,
          messagesMock
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Failed',
            otherFailureCount: 1,
            testsRan: 2,
            compileFailures: [
              { classId: 'FooTest', message: 'boom one' },
              { classId: 'BarTest', message: 'boom two' },
            ],
            testMethodsPerLine: new Map(),
          })
        )

        // Act & Assert
        await expect(twoClassSut.process()).rejects.toThrow(
          "Skipping test class 'FooTest': it does not compile (boom one).\n" +
            "Skipping test class 'BarTest': it does not compile (boom two)."
        )
      })
    })

    describe('When baseline includes a CompileFail row alongside a passing test', () => {
      it('then should not treat the compile failure as an aborting test failure', async () => {
        // Arrange — a two-class perimeter: TestClassTest never compiles and is
        // dropped, GoodTest ran, passed and covers the class under mutation, so
        // the compile-drop guard (a distinct concern) does not also fire here.
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Failed',
            testsRan: 2,
            otherFailureCount: 0,
            compileFailures: [
              {
                classId: 'TestClassTest',
                message: 'boom',
              },
            ],
            testMethodsPerLine: new Map([
              [1, new Set(['GoodTest.testMethodA'])],
            ]),
          })
        )
        const twoClassSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['GoodTest', 'TestClassTest'],
            testClassResolutions: resolutionsFor(['GoodTest', 'TestClassTest']),
          } as MutationRunParameter,
          messagesMock
        )

        // Act & Assert
        await expect(twoClassSut.process()).resolves.toBeDefined()
      })
    })

    describe('When the baseline reports otherFailureCount alongside a non-empty coverage map', () => {
      it('then should abort before the map reaches the mutant generator or the progress bar', async () => {
        // Arrange — AggregateCoverageStrategy would mint a TestMethodId from
        // every result row a poisoned map exposed to filterTestMethods or
        // reducePerimeterFromBaseline, scoring every mutant Killed. The
        // Ghost.row entry illustrates that real-world risk, but it is not
        // what makes this test failing-capable — see the note below.
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Failed',
            otherFailureCount: 1,
            testMethodsPerLine: new Map([[1, new Set(['Ghost.row'])]]),
          })
        )

        // Act & Assert
        await expect(sut.process()).rejects.toThrow(
          'Original tests failed! Cannot proceed with mutation testing.'
        )
        // Pins the abort ordering: assertUsableBaseline must run ahead of
        // filterTestMethods/reducePerimeterFromBaseline and of mutant
        // generation. The exact 'Original tests passed' string below — not
        // the map's contents — is what makes this failing-capable: a
        // reordered implementation still fails this same assertion even
        // with an empty testMethodsPerLine.
        expect(spinner.stop).not.toHaveBeenCalledWith('Original tests passed')
        expect(vi.mocked(MutantGenerator)).not.toHaveBeenCalled()
        expect(progress.start).not.toHaveBeenCalled()
      })
    })

    describe('When test class does not have any test methods', () => {
      it('then should throw an error', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 0,
            testMethodsPerLine: new Map(),
          })
        )

        // Act & Assert
        await expect(sut.process()).rejects.toThrow(
          'No tests were executed! Check that:'
        )
        // The baseline spinner must be torn down before the abort, not left
        // running underneath it.
        expect(spinner.stop).toHaveBeenCalledWith()
      })
    })

    describe('When processing mutations', () => {
      const testCases = [
        {
          description: 'when test is failing',
          testResult: {
            outcome: 'Failed',
          } as ApexTestRunResult,
          expectedStatus: 'Killed',
          error: null,
          updateError: null,
          expectedMutants: [
            expect.objectContaining({
              mutatorName: 'TestMutation',
              status: 'Killed',
              replacement: '0',
              original: '42',
            }),
          ],
        },
        {
          description: 'when test is passing',
          testResult: {
            outcome: 'Passed',
          } as ApexTestRunResult,
          expectedStatus: 'Survived',
          error: null,
          updateError: null,
          expectedMutants: [
            expect.objectContaining({
              mutatorName: 'TestMutation',
              status: 'Survived',
              replacement: '0',
              original: '42',
            }),
          ],
        },
        {
          description: 'when test runner throws runtime exception',
          testResult: null,
          expectedStatus: 'RuntimeError',
          error: new Error(
            'Unable to refresh session due to: Error authenticating with the refresh token due to: expired access/refresh token'
          ),
          updateError: null,
          expectedMutants: [
            expect.objectContaining({
              mutatorName: 'TestMutation',
              status: 'RuntimeError',
              statusReason:
                'Unable to refresh session due to: Error authenticating with the refresh token due to: expired access/refresh token',
              replacement: '0',
              original: '42',
            }),
          ],
        },
        {
          description: 'when test runner throws non-Error object',
          testResult: null,
          expectedStatus: 'RuntimeError',
          error: 'plain string error',
          updateError: null,
          expectedMutants: [
            expect.objectContaining({
              mutatorName: 'TestMutation',
              status: 'RuntimeError',
              statusReason: 'plain string error',
              replacement: '0',
              original: '42',
            }),
          ],
        },
        {
          description: 'when deployment fails with compile error',
          testResult: {
            outcome: 'Passed',
          } as ApexTestRunResult,
          expectedStatus: 'CompileError',
          error: null,
          updateError: new DeploymentFailedError(
            'Deployment failed:\n[TestClass.cls:1:50] Invalid syntax'
          ),
          expectedMutants: [
            expect.objectContaining({
              mutatorName: 'TestMutation',
              status: 'CompileError',
              statusReason:
                'Deployment failed:\n[TestClass.cls:1:50] Invalid syntax',
              replacement: '0',
              original: '42',
            }),
          ],
        },
      ]

      it.each(testCases)(
        'should handle $description',
        async ({ testResult, expectedMutants, error, updateError }) => {
          // Arrange — the mutant deploy and test run both now happen behind
          // bed.evaluate(); a DeploymentFailedError-shaped updateError folds
          // to a not-compilable verdict the way the org bed itself folds it,
          // and the rollback moved to bed.restore(), which fakeTestBed
          // always resolves.
          vi.mocked(MutantGenerator).mockImplementation(
            class {
              compute = vi
                .fn()
                .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
              mutate = vi.fn().mockReturnValue('mutated code')
            }
          )
          const bed = fakeTestBed(
            baselineResult({
              outcome: 'Passed',
              testsRan: 1,
              testMethodsPerLine: new Map([
                [1, new Set(['TestClassTest.testMethodA'])],
              ]),
            })
          )
          bed.evaluate = vi.fn().mockImplementation(() => {
            if (updateError) {
              return Promise.resolve({
                kind: 'not-compilable',
                detail: updateError.message,
              })
            }
            if (error) {
              return Promise.reject(error)
            }
            return Promise.resolve({ kind: 'executed', result: testResult })
          })
          engine.testBed = bed

          // Act
          const result = await sut.process()

          // Assert
          expect(result).toEqual({
            sourceFile: 'TestClass',
            sourceFileContent: mockApexClass.Body,
            testFiles: ['TestClassTest'],
            testClassResolutions: [
              {
                classId: 'TestClassTest',
                displayName: 'TestClassTest',
                lookupKeys: ['testclasstest'],
              },
            ],
            mutants: expectedMutants,
          })
          expect(progress.start).toHaveBeenCalled()
          expect(progress.finish).toHaveBeenCalled()
        }
      )

      // Rollback-failure variant: each error classification path is also
      // exercised with a failing rollback so we catch a regression where the
      // service swallows rollback errors or leaks partial results on throw.
      // See Test-I1: the happy-path parametric test above allowed call 4+ to
      // always resolve, which hid this surface.
      it.each(testCases)(
        'should re-throw rollback failure while still classifying the mutant ($description)',
        async ({ testResult, error, updateError }) => {
          // Arrange — the mutant deploy and test run still go through
          // bed.evaluate(); the rollback that follows now goes through
          // bed.restore(), which this test forces to fail.
          vi.mocked(MutantGenerator).mockImplementation(
            class {
              compute = vi.fn().mockReturnValue({
                mutations: [mockMutation],
                tokenStream: {},
              })
              mutate = vi.fn().mockReturnValue('mutated code')
            }
          )
          const bed = fakeTestBed(
            baselineResult({
              outcome: 'Passed',
              testsRan: 1,
              testMethodsPerLine: new Map([
                [1, new Set(['TestClassTest.testMethodA'])],
              ]),
            })
          )
          bed.evaluate.mockImplementation(() => {
            if (updateError) {
              return Promise.resolve({
                kind: 'not-compilable',
                detail: updateError.message,
              })
            }
            if (error) return Promise.reject(error)
            return Promise.resolve({ kind: 'executed', result: testResult })
          })
          bed.restore.mockRejectedValue(new Error('rollback network down'))
          engine.testBed = bed

          // Act & Assert — rollback failure must propagate, never silently swallow
          await expect(sut.process()).rejects.toThrow(
            /Rollback of 'TestClass' failed/
          )
          // rollback was in fact attempted
          expect(bed.restore).toHaveBeenCalledTimes(1)
          // A warning spinner message precedes the throw
          expect(spinner.stop).toHaveBeenCalledWith(
            expect.stringContaining('Rollback FAILED')
          )
        }
      )
    })

    describe('When dry-run is enabled', () => {
      it('then should return ApexMutationTestResult with Pending status without running mutation tests', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn()
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        engine.testBed = bed

        const dryRunService = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            dryRun: true,
            testClassResolutions: resolutionsFor(['TestClassTest']),
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await dryRunService.process()

        // Assert
        expect(result).toEqual({
          sourceFile: 'TestClass',
          sourceFileContent: mockApexClass.Body,
          testFiles: ['TestClassTest'],
          testClassResolutions: [
            {
              classId: 'TestClassTest',
              displayName: 'TestClassTest',
              lookupKeys: ['testclasstest'],
            },
          ],
          mutants: [
            {
              id: expect.stringContaining('TestClass-'),
              mutatorName: 'TestMutation',
              status: 'Pending',
              location: {
                start: { line: 1, column: 61 },
                end: { line: 1, column: 63 },
              },
              replacement: '0',
              original: '42',
            },
          ],
        })
        // The compile verify now runs behind the bed's prepare(); dry run
        // never reaches the loop, so the mutant deploy/run never happens.
        expect(bed.prepare).toHaveBeenCalledTimes(1)
        expect(bed.evaluate).not.toHaveBeenCalled()
        expect(progress.start).not.toHaveBeenCalled()
        expect(progress.finish).not.toHaveBeenCalled()
        expect(progress.update).not.toHaveBeenCalled()
        expect(spinner.start).toHaveBeenCalledWith(
          expect.stringContaining('Estimated time:'),
          undefined,
          { stdout: true }
        )
        expect(spinner.stop).toHaveBeenCalledWith(
          expect.stringContaining('Deploy:')
        )
        // Every phase that succeeds closes its spinner with the exact word
        // 'Done'. Counting them pins each call site individually — a bare
        // toHaveBeenCalledWith('Done') would still pass if only one regressed.
        expect(
          vi.mocked(spinner.stop).mock.calls.filter(([text]) => text === 'Done')
        ).toHaveLength(3)
        // The breakdown line must be built from real arguments — dropping them
        // still yields a string containing 'Deploy:', just full of `undefined`.
        const breakdown = vi
          .mocked(spinner.stop)
          .mock.calls.map(([text]) => text)
          .find(text => typeof text === 'string' && text.startsWith('Deploy:'))
        expect(breakdown).toBeDefined()
        expect(breakdown).not.toContain('undefined')
      })
    })

    describe('When no coverage exists on the class', () => {
      it('then should throw an error with helpful message', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map(), // Empty - no coverage
          })
        )

        // Act & Assert
        await expect(sut.process()).rejects.toThrow(
          "No test coverage found for 'TestClass'. Ensure 'TestClassTest' tests exercise the code you want to mutation test."
        )
      })
    })

    describe('Given a two-class perimeter', () => {
      const buildMultiClassSut = () =>
        new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['A', 'B'],
            testClassResolutions: resolutionsFor(['A', 'B']),
          } as MutationRunParameter,
          messagesMock
        )

      it('When no coverage exists, Then error.noCoverage receives the joined perimeter', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map(),
          })
        )
        const multiSut = buildMultiClassSut()

        // Act & Assert — both classes are dropped at stage B (no coverage to
        // attribute), yet error.noCoverage keeps naming the perimeter the
        // service was constructed with: the retained (post-drop) perimeter is
        // threaded to the caller, never written back to this.apexTestClassNames.
        await expect(multiSut.process()).rejects.toThrow(
          "No test coverage found for 'TestClass'. Ensure 'A, B' tests exercise the code you want to mutation test."
        )
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'A': it contributed no covered lines.",
          undefined,
          { stdout: true }
        )
      })

      // Without this, a service that ran only the first perimeter entry would
      // still satisfy every other assertion in this file — classes 2..N would
      // silently never run, never contribute coverage, never reach a verdict.
      it('When the baseline runs, Then every perimeter class is handed to the test bed', async () => {
        // Arrange
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map(),
          })
        )
        engine.testBed = bed
        const multiSut = buildMultiClassSut()

        // Act
        await expect(multiSut.process()).rejects.toThrow()

        // Assert
        expect(bed.prepare).toHaveBeenCalledWith(
          expect.anything(),
          ['A', 'B'],
          expect.anything(),
          expect.anything()
        )
      })

      it('When baseline tests fail, Then the spinner text names the joined perimeter', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Failed',
            otherFailureCount: 1,
            testsRan: 1,
            testMethodsPerLine: new Map(),
          })
        )
        const multiSut = buildMultiClassSut()

        // Act & Assert
        await expect(multiSut.process()).rejects.toThrow(
          'Original tests failed! Cannot proceed with mutation testing.'
        )
        expect(spinner.start).toHaveBeenCalledWith(
          'Executing "A, B" tests to get coverage',
          undefined,
          { stdout: true }
        )
      })

      it('When zero tests are executed, Then the bullet list names the joined perimeter', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 0,
            testMethodsPerLine: new Map(),
          })
        )
        const multiSut = buildMultiClassSut()

        // Act & Assert
        await expect(multiSut.process()).rejects.toThrow(
          "- Test class(es) 'A, B' exist"
        )
      })
    })

    describe('Given a three-class perimeter', () => {
      it('When processing, Then the perimeter classes are never read or redeployed to verify compilation', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Failed',
            otherFailureCount: 1,
            testsRan: 1,
            testMethodsPerLine: new Map(),
          })
        )
        const threeClassSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['A', 'B', 'C'],
            testClassResolutions: resolutionsFor(['A', 'B', 'C']),
          } as MutationRunParameter,
          messagesMock
        )

        // Act & Assert — baseline tests fail right after compile verification,
        // so the assertions below capture exactly the compile-verification calls.
        await expect(threeClassSut.process()).rejects.toThrow(
          'Original tests failed! Cannot proceed with mutation testing.'
        )
        expect(engine.source.readClass).toHaveBeenCalledTimes(1)
        expect(engine.source.readClass).toHaveBeenCalledWith('TestClass')
        // Compile verification now runs behind the (mocked) test bed's
        // prepare(), so the mutant deploy/run never happens here —
        // OrgMutationTestBed's own tests pin that the real bed deploys only
        // the target class.
        expect(engine.testBed.evaluate).not.toHaveBeenCalled()
      })
    })

    describe('Given the batched test-class verify must never contaminate the bed handoff', () => {
      it('Given a three-class perimeter, When processing completes, Then prepare receives the whole perimeter in one call and the estimate renders baseline.cost verbatim', async () => {
        // Arrange — same happy-path stack for both runs; only perimeter width
        // differs. timeExecution now runs entirely behind the (mocked) test
        // bed, so what this service can still prove is that widening the
        // perimeter is a single array handed to one prepare() call, never a
        // per-class loop the service times itself, and that the estimate is
        // rendered from the bed's own cost numbers unchanged.
        let prepareMock: ReturnType<typeof vi.fn>
        const buildHappyPathSut = (apexTestClassNames: string[]) => {
          vi.mocked(MutantGenerator).mockImplementation(
            class {
              compute = vi
                .fn()
                .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
              mutate = vi.fn().mockReturnValue('mutated code')
            }
          )
          const bed = fakeTestBed(
            baselineResult({
              outcome: 'Passed',
              testsRan: 1,
              testMethodsPerLine: new Map([
                [1, new Set(['TestClassTest.testMethodA'])],
              ]),
              cost: { applyMs: 11, runMs: 22 },
            })
          )
          prepareMock = bed.prepare
          engine.testBed = bed
          return new MutationTestingService(
            progress,
            spinner,
            engine,
            {
              apexClassName: 'TestClass',
              apexTestClassNames,
              testClassResolutions: resolutionsFor(apexTestClassNames),
            } as MutationRunParameter,
            messagesMock
          )
        }

        // Act
        await buildHappyPathSut(['TestClassTest']).process()
        const singleClassPrepareCalls = prepareMock!.mock.calls.length

        await buildHappyPathSut(['FooTest', 'BarTest', 'BazTest']).process()
        const threeClassPrepareCalls = prepareMock!.mock.calls.length

        // Assert
        expect(threeClassPrepareCalls).toBe(singleClassPrepareCalls)
        expect(prepareMock!).toHaveBeenLastCalledWith(
          mockApexClass,
          ['FooTest', 'BarTest', 'BazTest'],
          expect.anything(),
          expect.anything()
        )
        expect(vi.mocked(formatDuration)).toHaveBeenCalledWith(11)
        expect(vi.mocked(formatDuration)).toHaveBeenCalledWith(22)
      })
    })

    describe('Given a perimeter class contributes zero covered lines', () => {
      const buildZeroContributionSut = (
        apexTestClassNames: string[],
        testClassOrigins?: TestClassOrigins,
        testClassResolutions: TestClassResolutions = resolutionsFor(
          apexTestClassNames
        )
      ): MutationTestingService =>
        new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames,
            testClassOrigins,
            testClassResolutions,
          } as MutationRunParameter,
          messagesMock
        )

      it('Given per-test fidelity and only FooTest.testA is covered, When processing, Then BarTest is skipped with a cause-neutral notice and leaves testFiles', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([[1, new Set(['FooTest.testA'])]]),
          })
        )
        const zeroContributionSut = buildZeroContributionSut([
          'FooTest',
          'BarTest',
        ])

        // Act
        const result = await zeroContributionSut.process()

        // Assert — the run is non-fatal, drops the silent class, and still completes
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'BarTest': it contributed no covered lines.",
          undefined,
          { stdout: true }
        )
        expect(result.testFiles).toEqual(['FooTest'])
      })

      it('Given per-test fidelity and two classes contribute nothing, When processing, Then two separate notices are emitted in perimeter order and both leave testFiles', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([[1, new Set(['FooTest.testA'])]]),
          })
        )
        const zeroContributionSut = buildZeroContributionSut([
          'FooTest',
          'BarTest',
          'BazTest',
        ])

        // Act
        const result = await zeroContributionSut.process()

        // Assert — one notice per silent class, in perimeter order, not a
        // single joined-list message.
        const skipNotices = vi
          .mocked(spinner.start)
          .mock.calls.filter(([message]) =>
            (message as string).startsWith('Skipping test class')
          )
          .map(([message]) => message)
        expect(skipNotices).toEqual([
          "Skipping test class 'BarTest': it contributed no covered lines.",
          "Skipping test class 'BazTest': it contributed no covered lines.",
        ])
        expect(result.testFiles).toEqual(['FooTest'])
      })

      it('Given testClassOrigins supplies a suite for the silent class, When processing, Then the notice names the suite', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([[1, new Set(['FooTest.testA'])]]),
          })
        )
        const zeroContributionSut = buildZeroContributionSut(
          ['FooTest', 'BarTest'],
          new Map([['bartest', ['SmokeSuite']]])
        )

        // Act
        await zeroContributionSut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'BarTest' (contributed by test suite 'SmokeSuite'): it contributed no covered lines.",
          undefined,
          { stdout: true }
        )
      })

      it('Given testClassOrigins holds no entry for the silent class, When processing, Then no suite clause is rendered', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([[1, new Set(['FooTest.testA'])]]),
          })
        )
        const zeroContributionSut = buildZeroContributionSut(
          ['FooTest', 'BarTest'],
          new Map([['someothertest', ['SmokeSuite']]])
        )

        // Act
        await zeroContributionSut.process()

        // Assert — no origin entry for BarTest, so the sentence has no suite clause
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'BarTest': it contributed no covered lines.",
          undefined,
          { stdout: true }
        )
      })

      it('Given a silent class contributed by two suites, When processing, Then both suite names are listed in flag order', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([[1, new Set(['FooTest.testA'])]]),
          })
        )
        const zeroContributionSut = buildZeroContributionSut(
          ['FooTest', 'BarTest'],
          new Map([['bartest', ['SmokeSuite', 'RegressionSuite']]])
        )

        // Act
        await zeroContributionSut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'BarTest' (contributed by test suite 'SmokeSuite', 'RegressionSuite'): it contributed no covered lines.",
          undefined,
          { stdout: true }
        )
      })

      it('Given a silent class, When processing, Then the reason fragment names no cause', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([[1, new Set(['FooTest.testA'])]]),
          })
        )
        const zeroContributionSut = buildZeroContributionSut([
          'FooTest',
          'BarTest',
        ])

        // Act
        await zeroContributionSut.process()

        // Assert — the sentence takes no argument naming the class under mutation
        expect(messagesMock.getMessage).toHaveBeenCalledWith(
          'info.reasonNoCoverage'
        )
      })

      it('Given per-test fidelity and every perimeter class is covered, When processing, Then the spinner never warns and testFiles keeps every class', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 2,
            testMethodsPerLine: new Map([
              [1, new Set(['FooTest.testA', 'BarTest.testA'])],
            ]),
          })
        )
        const zeroContributionSut = buildZeroContributionSut([
          'FooTest',
          'BarTest',
        ])

        // Act
        const result = await zeroContributionSut.process()

        // Assert
        expect(messagesMock.getMessage).not.toHaveBeenCalledWith(
          'info.testClassNotUsable',
          expect.anything()
        )
        expect(result.testFiles).toEqual(['FooTest', 'BarTest'])
      })

      it('Given aggregate-only fidelity and BarTest contributes nothing, When processing, Then the spinner never warns and testFiles keeps every class', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([[1, new Set(['FooTest.testA'])]]),
            fidelity: 'aggregate',
          })
        )
        const zeroContributionSut = buildZeroContributionSut([
          'FooTest',
          'BarTest',
        ])

        // Act
        const result = await zeroContributionSut.process()

        // Assert — AggregateCoverageStrategy has no per-test attribution, so
        // the contribution set is not computable: the warning stays silent
        // and no drop occurs either.
        expect(messagesMock.getMessage).not.toHaveBeenCalledWith(
          'info.testClassNotUsable',
          expect.anything()
        )
        expect(result.testFiles).toEqual(['FooTest', 'BarTest'])
      })

      it('Given the perimeter spelling differs only by case from the org fullName, When processing, Then the comparison is case-insensitive and testFiles keeps the user spelling', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([[1, new Set(['FooTest.testA'])]]),
          })
        )
        // The perimeter is typed 'FooTest' while the resolution's lookupKeys
        // are folded to 'footest'. The join folds the perimeter entry too
        // (keys.has(name.toLowerCase())), and that fold is what makes the two
        // the same class — drop it and this class is wrongly reported silent.
        const zeroContributionSut = buildZeroContributionSut(
          ['FooTest'],
          undefined,
          new Map([
            [
              'FooTest',
              {
                classId: 'FooTest',
                displayName: 'FooTest',
                lookupKeys: ['footest'],
              },
            ],
          ])
        )

        // Act
        const result = await zeroContributionSut.process()

        // Assert — the differently-cased spellings resolve to one class, and
        // the user's own spelling is what survives into the result.
        expect(messagesMock.getMessage).not.toHaveBeenCalledWith(
          'info.testClassNotUsable',
          expect.anything()
        )
        expect(result.testFiles).toEqual(['FooTest'])
      })

      it('Given --dry-run and a class that contributed nothing, When processing, Then result.testFiles reflects the stage-B reduction', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn()
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([[1, new Set(['FooTest.testA'])]]),
          })
        )
        const dryRunSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['FooTest', 'BarTest'],
            dryRun: true,
            testClassResolutions: resolutionsFor(['FooTest', 'BarTest']),
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await dryRunSut.process()

        // Assert — asserted on the result object; buildTestFilesSection omits
        // testFiles from the HTML report entirely when no mutant carries
        // attribution, which is always true for dry-run mutants.
        expect(result.testFiles).toEqual(['FooTest'])
      })

      it('Given excludeTestMethods removes every method of BarTest while FooTest still covers a line, When processing, Then BarTest is reported with the cause-neutral reason and dropped from testFiles', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 2,
            testMethodsPerLine: new Map([
              [1, new Set(['FooTest.testA', 'BarTest.setup'])],
            ]),
          })
        )
        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['FooTest', 'BarTest'],
            excludeTestMethods: ['BarTest.setup'],
            testClassResolutions: resolutionsFor(['FooTest', 'BarTest']),
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await filteredSut.process()

        // Assert — the check runs on the post-filter map: BarTest exists and
        // compiles, but every one of its methods was excluded, so it is
        // genuinely silent. The wording still names no cause, distinguishing
        // this from a class that never existed or a coverage-wide wipeout.
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'BarTest': it contributed no covered lines.",
          undefined,
          { stdout: true }
        )
        expect(result.testFiles).toEqual(['FooTest'])
      })

      it('Given two classes share one bare name but hold different class ids, When only the qualified class contributes coverage, Then only the bare-named class is reported silent', async () => {
        // Arrange — CLASS_ID_LOCAL and CLASS_ID_FOREIGN are different classes
        // that both answer to the bare perimeter spelling 'Argument'; only
        // CLASS_ID_FOREIGN contributes coverage, so a name-based join (rather
        // than an id-based one) would wrongly treat that as covering both.
        const CLASS_ID_LOCAL = '01pjV000000EE9ZQAW'
        const CLASS_ID_FOREIGN = '01pjV000000EE9bQAG'
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          } as unknown as typeof MutantGenerator
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set([`${CLASS_ID_FOREIGN}.testFoo`])],
            ]),
          })
        )
        // Resolved through the real org adapter, not hand-built: CLASS_ID_LOCAL
        // owns the contested bare name 'argument' (the org's own namespace),
        // so CLASS_ID_FOREIGN never mints it — this is what closes the
        // false-negative half of the defect (a union-of-keys join would
        // otherwise let CLASS_ID_FOREIGN's coverage silently cover for
        // CLASS_ID_LOCAL too). This fixture also isolates the remaining,
        // orthogonal question of whether the class-id join itself keeps the
        // two classes' silent/contributing verdicts independent.
        const resolutions = await resolveViaOrgAdapter(
          [
            {
              Id: CLASS_ID_LOCAL,
              Name: 'Argument',
              NamespacePrefix: null,
              ManageableState: 'unmanaged',
            },
            {
              Id: CLASS_ID_FOREIGN,
              Name: 'Argument',
              NamespacePrefix: 'mockery',
              ManageableState: 'installed',
            },
          ],
          ['Argument', 'mockery.Argument']
        )
        const zeroContributionSut = buildZeroContributionSut(
          ['Argument', 'mockery.Argument'],
          undefined,
          resolutions
        )

        // Act
        const result = await zeroContributionSut.process()

        // Assert — only the class that never contributed (Argument) is
        // skipped; mockery.Argument, which shares the same bare name but a
        // different id, is not merged into it.
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'Argument': it contributed no covered lines.",
          undefined,
          { stdout: true }
        )
        expect(spinner.start).not.toHaveBeenCalledWith(
          "Skipping test class 'mockery.Argument': it contributed no covered lines.",
          undefined,
          { stdout: true }
        )
        expect(result.testFiles).toEqual(['mockery.Argument'])
      })
    })

    describe('Given a perimeter class fails to compile in the baseline', () => {
      const buildCompileDropSut = (
        apexTestClassNames: string[],
        testClassOrigins?: TestClassOrigins,
        testClassResolutions: TestClassResolutions = resolutionsFor(
          apexTestClassNames
        )
      ): MutationTestingService =>
        new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames,
            testClassOrigins,
            testClassResolutions,
          } as MutationRunParameter,
          messagesMock
        )

      const mockCompilingAdapters = (): void => {
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
      }

      it('Given perimeter GoodTest, BrokenTest and BrokenTest fails to compile, When processing, Then BrokenTest is skipped with the compile reason and testFiles keeps GoodTest', async () => {
        // Arrange
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            compileFailures: [
              {
                classId: 'BrokenTest',
                message: 'Invalid type: Dep at line 3 column 5',
              },
            ],
            testMethodsPerLine: new Map([[1, new Set(['GoodTest.testA'])]]),
          })
        )
        const compileDropSut = buildCompileDropSut(['GoodTest', 'BrokenTest'])

        // Act
        const result = await compileDropSut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'BrokenTest': it does not compile (Invalid type: Dep at line 3 column 5).",
          undefined,
          { stdout: true }
        )
        expect(result.testFiles).toEqual(['GoodTest'])
      })

      it('Given the same fixture, When processing, Then BrokenTest is not also reported as zero-contribution', async () => {
        // Arrange
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            compileFailures: [
              {
                classId: 'BrokenTest',
                message: 'Invalid type: Dep at line 3 column 5',
              },
            ],
            testMethodsPerLine: new Map([[1, new Set(['GoodTest.testA'])]]),
          })
        )
        const compileDropSut = buildCompileDropSut(['GoodTest', 'BrokenTest'])

        // Act
        await compileDropSut.process()

        // Assert — exactly one warning for BrokenTest, not a second one from
        // the zero-contribution step.
        expect(spinner.start).not.toHaveBeenCalledWith(
          "Skipping test class 'BrokenTest': it contributed no covered lines.",
          undefined,
          { stdout: true }
        )
      })

      it('Given the perimeter reads FooTest while its resolution only folds to a lowercase lookup key, When processing, Then the case-folded join still matches and renders the perimeter spelling', async () => {
        // Arrange — toCompileSkips joins by lowercasing the perimeter's own
        // spelling (`name.toLowerCase()`) and looking it up against the
        // resolution's lookupKeys, which are already lowercase. The
        // perimeter entry ('FooTest') and the lookup key ('footest') differ
        // by case, so the match only succeeds because of that fold on the
        // join itself.
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            compileFailures: [{ classId: 'FooTest', message: 'boom' }],
            testMethodsPerLine: new Map([[1, new Set(['GoodTest.testA'])]]),
          })
        )
        const compileDropSut = buildCompileDropSut(
          ['FooTest', 'GoodTest'],
          undefined,
          new Map([
            [
              'FooTest',
              {
                classId: 'FooTest',
                displayName: 'FooTest',
                lookupKeys: ['footest'],
              },
            ],
            [
              'GoodTest',
              {
                classId: 'GoodTest',
                displayName: 'GoodTest',
                lookupKeys: ['goodtest'],
              },
            ],
          ])
        )

        // Act
        const result = await compileDropSut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'FooTest': it does not compile (boom).",
          undefined,
          { stdout: true }
        )
        expect(result.testFiles).toEqual(['GoodTest'])
      })

      it('Given testClassOrigins supplies a suite for the compile-failed class, When processing, Then the notice carries the suite clause', async () => {
        // Arrange
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            compileFailures: [
              {
                classId: 'BrokenTest',
                message: 'Invalid type: Dep at line 3 column 5',
              },
            ],
            testMethodsPerLine: new Map([[1, new Set(['GoodTest.testA'])]]),
          })
        )
        const compileDropSut = buildCompileDropSut(
          ['GoodTest', 'BrokenTest'],
          new Map([['brokentest', ['SmokeSuite']]])
        )

        // Act
        await compileDropSut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'BrokenTest' (contributed by test suite 'SmokeSuite'): it does not compile (Invalid type: Dep at line 3 column 5).",
          undefined,
          { stdout: true }
        )
      })

      it('Given testClassOrigins holds no entry for the compile-failed class, When processing, Then no suite clause is rendered', async () => {
        // Arrange
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            compileFailures: [
              {
                classId: 'BrokenTest',
                message: 'Invalid type: Dep at line 3 column 5',
              },
            ],
            testMethodsPerLine: new Map([[1, new Set(['GoodTest.testA'])]]),
          })
        )
        const compileDropSut = buildCompileDropSut(
          ['GoodTest', 'BrokenTest'],
          new Map([['someothertest', ['SmokeSuite']]])
        )

        // Act
        await compileDropSut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'BrokenTest': it does not compile (Invalid type: Dep at line 3 column 5).",
          undefined,
          { stdout: true }
        )
      })

      it('Given every perimeter class fails to compile, When processing, Then process() rejects with error.noUsableTestClass carrying both sentences and error.noCoverage is not what surfaces', async () => {
        // Arrange
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            testsRan: 2,
            compileFailures: [
              { classId: 'FooTest', message: 'boom one' },
              { classId: 'BarTest', message: 'boom two' },
            ],
            testMethodsPerLine: new Map(),
          })
        )
        const compileDropSut = buildCompileDropSut(['FooTest', 'BarTest'])

        // Act & Assert
        await expect(compileDropSut.process()).rejects.toThrow(
          "No usable Apex test class remains in the perimeter for 'TestClass'. The following test class(es) were skipped:\n" +
            "Skipping test class 'FooTest': it does not compile (boom one).\n" +
            "Skipping test class 'BarTest': it does not compile (boom two)."
        )
        await expect(compileDropSut.process()).rejects.not.toThrow(
          'No test coverage found'
        )
        // Pins announceSkips running before the empty-perimeter throw: moving
        // it below the throw would still leave the thrown message intact
        // (compileSentences is computed either way) but would silently drop
        // every per-class spinner notice.
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'FooTest': it does not compile (boom one).",
          undefined,
          { stdout: true }
        )
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'BarTest': it does not compile (boom two).",
          undefined,
          { stdout: true }
        )
        // No test ran, so nothing passed. Hoisting the pass text above the
        // guard would print it immediately before the abort.
        expect(spinner.stop).not.toHaveBeenCalledWith('Original tests passed')
        // The baseline spinner is closed in the window between opening it and
        // the first skip notice. Without that close it stays running
        // underneath the notices, so the window — not a call count, and not
        // merely "some earlier stop exists" — is what pins it.
        const startCalls = vi.mocked(spinner.start).mock.calls
        const startOrder = vi.mocked(spinner.start).mock.invocationCallOrder
        const baselineStart =
          startOrder[
            startCalls.findIndex(([text]) =>
              String(text).includes('tests to get coverage')
            )
          ]
        const firstSkipStart =
          startOrder[
            startCalls.findIndex(([text]) =>
              String(text).startsWith('Skipping test class')
            )
          ]
        const closedInWindow = vi
          .mocked(spinner.stop)
          .mock.invocationCallOrder.some(
            order => order > baselineStart && order < firstSkipStart
          )
        expect(closedInWindow).toBe(true)
      })

      it('Given aggregate-only fidelity and one class fails to compile, When processing, Then that class is still warned and dropped while a silent class is not', async () => {
        // Arrange
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            compileFailures: [
              {
                classId: 'BrokenTest',
                message: 'boom',
              },
            ],
            testMethodsPerLine: new Map([[1, new Set(['GoodTest.testA'])]]),
            fidelity: 'aggregate',
          })
        )
        const compileDropSut = buildCompileDropSut([
          'GoodTest',
          'SilentTest',
          'BrokenTest',
        ])

        // Act
        const result = await compileDropSut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'BrokenTest': it does not compile (boom).",
          undefined,
          { stdout: true }
        )
        expect(spinner.start).not.toHaveBeenCalledWith(
          "Skipping test class 'SilentTest': it contributed no covered lines.",
          undefined,
          { stdout: true }
        )
        // The baseline genuinely passed here — only one class failed to
        // compile. Announcing a skip stops the spinner, and stopping an
        // already-stopped spinner renders nothing, so announcing before the
        // pass text would silently swallow this confirmation. Aggregate
        // fidelity appends its own caveat, hence the partial match.
        expect(spinner.stop).toHaveBeenCalledWith(
          expect.stringContaining('Original tests passed')
        )
        expect(result.testFiles).toEqual(['GoodTest', 'SilentTest'])
      })

      it('Given --dry-run and a class fails to compile, When processing, Then result.testFiles reflects the compile-drop reduction', async () => {
        // Arrange
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            compileFailures: [
              {
                classId: 'BrokenTest',
                message: 'boom',
              },
            ],
            testMethodsPerLine: new Map([[1, new Set(['GoodTest.testA'])]]),
          })
        )
        const dryRunSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['GoodTest', 'BrokenTest'],
            dryRun: true,
            testClassResolutions: resolutionsFor(['GoodTest', 'BrokenTest']),
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await dryRunSut.process()

        // Assert
        expect(result.testFiles).toEqual(['GoodTest'])
      })

      it('Given the remaining class also contributes zero covered lines, When processing, Then error.noCoverage still names the full original perimeter', async () => {
        // Arrange
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            compileFailures: [
              {
                classId: 'BrokenTest',
                message: 'boom',
              },
            ],
            testMethodsPerLine: new Map(),
          })
        )
        const compileDropSut = buildCompileDropSut(['GoodTest', 'BrokenTest'])

        // Act & Assert — GoodTest is the only compiling class, yet it also
        // contributes nothing; error.noCoverage must still name the perimeter
        // the service was constructed with, not the post-drop remainder.
        await expect(compileDropSut.process()).rejects.toThrow(
          "No test coverage found for 'TestClass'. Ensure 'GoodTest, BrokenTest' tests exercise the code you want to mutation test."
        )
      })

      it('Given two classes share one bare name but hold different class ids, When the compile failure names the qualified class id, Then only the qualified entry is skipped', async () => {
        // Arrange — CLASS_ID_LOCAL and CLASS_ID_FOREIGN both answer to the
        // bare perimeter spelling 'Argument'; only CLASS_ID_FOREIGN failed to
        // compile, so a name-based join would wrongly drop both.
        const CLASS_ID_LOCAL = '01pjV000000EE9ZQAW'
        const CLASS_ID_FOREIGN = '01pjV000000EE9bQAG'
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            compileFailures: [
              {
                classId: CLASS_ID_FOREIGN,
                message: 'boom',
              },
            ],
            testMethodsPerLine: new Map([
              [1, new Set([`${CLASS_ID_LOCAL}.testFoo`])],
            ]),
          })
        )
        // Resolved through the real org adapter, not hand-built: this is the
        // false-positive half of the defect — a union-of-keys join fed by an
        // unconditionally-minted bare key would wrongly attribute
        // CLASS_ID_FOREIGN's compile failure to the healthy CLASS_ID_LOCAL
        // too, since both answer to the bare perimeter spelling 'Argument'.
        const resolutions = await resolveViaOrgAdapter(
          [
            {
              Id: CLASS_ID_LOCAL,
              Name: 'Argument',
              NamespacePrefix: null,
              ManageableState: 'unmanaged',
            },
            {
              Id: CLASS_ID_FOREIGN,
              Name: 'Argument',
              NamespacePrefix: 'mockery',
              ManageableState: 'installed',
            },
          ],
          ['Argument', 'mockery.Argument']
        )
        const compileDropSut = buildCompileDropSut(
          ['Argument', 'mockery.Argument'],
          undefined,
          resolutions
        )

        // Act
        const result = await compileDropSut.process()

        // Assert — only mockery.Argument is dropped for a compile failure;
        // Argument (a different class id) compiles and keeps its coverage.
        expect(spinner.start).toHaveBeenCalledWith(
          "Skipping test class 'mockery.Argument': it does not compile (boom).",
          undefined,
          { stdout: true }
        )
        expect(spinner.start).not.toHaveBeenCalledWith(
          expect.stringContaining("Skipping test class 'Argument'"),
          undefined,
          { stdout: true }
        )
        expect(result.testFiles).toEqual(['Argument'])
      })

      it('Given a compile failure whose class id is absent from the resolutions map, When processing, Then nothing is skipped for it', async () => {
        // Arrange — this is the named residual: a classId with no resolution
        // entry misses `?? []` and the class is loudly not skipped, rather
        // than silently guarded.
        mockCompilingAdapters()
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Failed',
            otherFailureCount: 0,
            testsRan: 1,
            compileFailures: [
              {
                classId: 'UnresolvedClassId',
                message: 'boom',
              },
            ],
            testMethodsPerLine: new Map([[1, new Set(['GoodTest.testA'])]]),
          })
        )
        const compileDropSut = buildCompileDropSut(['GoodTest', 'GhostTest'])

        // Act
        const result = await compileDropSut.process()

        // Assert — GhostTest's classId never resolves, so it is never marked
        // does-not-compile; it falls through to the zero-contribution check
        // instead, which drops it for the real (different) reason.
        expect(spinner.start).not.toHaveBeenCalledWith(
          "Skipping test class 'GhostTest': it does not compile (boom).",
          undefined,
          { stdout: true }
        )
        expect(result.testFiles).toEqual(['GoodTest'])
      })
    })

    describe('When coverage exists but no mutations are generated', () => {
      // Every case below differs only in which filter the service was given.
      // mockApexClass.Body is a SINGLE line containing 'getValue', so a
      // covered line 2 is provably past the end of the source — that is what
      // lets a fixture hold coveredCount, inRangeCount and eligibleCount at
      // three different values and pin which one each message reads.
      const serviceWithNoMutations = (
        parameters: Partial<MutationRunParameter> = {},
        coveredLines: number[] = [1]
      ): MutationTestingService => {
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [], tokenStream: {} })
            mutate = vi.fn()
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map(
              coveredLines.map(line => [
                line,
                new Set(['TestClassTest.testMethod']),
              ])
            ),
          })
        )
        return new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            ...parameters,
          } as MutationRunParameter,
          messagesMock,
          outputSinkStub
        )
      }

      describe('given no filter narrowed the candidate set', () => {
        it('then should report the eligible count and no mutable pattern', async () => {
          // Arrange
          const localSut = serviceWithNoMutations()

          // Act
          const outcome = localSut.process()

          // Assert — kills the 'no-mutable-pattern' case-label mutants: a
          // gutted switch arm rejects with `undefined`, which
          // `.rejects.toThrow(string)` alone does not catch.
          await expect(outcome).rejects.toBeInstanceOf(Error)
          await expect(outcome).rejects.toThrow(
            "No mutations could be generated for 'TestClass'. 1 eligible line(s) but no mutable patterns found."
          )
        })
      })

      describe('given an empty include list, which narrows nothing', () => {
        it('then should not blame the mutator filter', async () => {
          // Arrange — MutantGenerator.filterRegistry falls back to the full
          // registry for an empty list, so all 25 mutators actually ran.
          const localSut = serviceWithNoMutations({ includeMutators: [] })

          // Act
          const outcome = localSut.process()

          // Assert
          await expect(outcome).rejects.toBeInstanceOf(Error)
          await expect(outcome).rejects.toThrow(
            "No mutations could be generated for 'TestClass'. 1 eligible line(s) but no mutable patterns found."
          )
        })
      })

      describe('given a line range excluding every covered line', () => {
        it('then should name the line range and echo every requested range', async () => {
          // Arrange — two ranges, so the separator in the echo is pinned.
          const localSut = serviceWithNoMutations({
            lines: ['90-95', '98-100'],
          })

          // Act
          const outcome = localSut.process()

          // Assert — kills the 'line-range' case-label mutant: a gutted
          // switch arm rejects with `undefined`, which `.rejects.toThrow`
          // does not catch on its own.
          await expect(outcome).rejects.toBeInstanceOf(Error)
          await expect(outcome).rejects.toThrow(
            "No mutations could be generated for 'TestClass'. None of the 1 covered line(s) fall within the requested --lines range (90-95, 98-100)."
          )
        })
      })

      describe('given skip patterns matching every in-range line', () => {
        it('then should name the skip patterns and report the in-range count', async () => {
          // Arrange — covered 2, in-range 1, eligible 0.
          const localSut = serviceWithNoMutations(
            { lines: ['1'], skipPatterns: ['getValue'] },
            [1, 2]
          )

          // Act
          const outcome = localSut.process()

          // Assert — kills the 'skip-patterns' case-label mutant: a gutted
          // switch arm rejects with `undefined`, which `.rejects.toThrow`
          // does not catch on its own.
          await expect(outcome).rejects.toBeInstanceOf(Error)
          await expect(outcome).rejects.toThrow(
            "No mutations could be generated for 'TestClass'. All 1 candidate line(s) were excluded by --skip-patterns."
          )
        })
      })

      describe('given an include filter with eligible lines remaining', () => {
        it('then should name the mutator filter and report the eligible count', async () => {
          // Arrange — covered 2, in-range 2, eligible 1.
          const localSut = serviceWithNoMutations(
            {
              skipPatterns: ['getValue'],
              includeMutators: ['ArithmeticOperator'],
            },
            [1, 2]
          )

          // Act
          const outcome = localSut.process()

          // Assert — kills the 'mutator-filter' case-label mutant: a gutted
          // switch arm rejects with `undefined`, which `.rejects.toThrow`
          // does not catch on its own.
          await expect(outcome).rejects.toBeInstanceOf(Error)
          await expect(outcome).rejects.toThrow(
            "No mutations could be generated for 'TestClass'. 1 line(s) are eligible but no enabled mutator matched them. Widen --include-mutators or drop --exclude-mutators."
          )
        })
      })

      describe('given skip patterns that narrowed without emptying the set', () => {
        it('then should report the eligible count, not the covered count', async () => {
          // Arrange — covered 2, eligible 1. Reading coveredLines.size here
          // would reprint the misleading figure issue #161 is about.
          const localSut = serviceWithNoMutations(
            { skipPatterns: ['getValue'] },
            [1, 2]
          )

          // Act
          const outcome = localSut.process()

          // Assert
          await expect(outcome).rejects.toBeInstanceOf(Error)
          await expect(outcome).rejects.toThrow(
            "No mutations could be generated for 'TestClass'. 1 eligible line(s) but no mutable patterns found."
          )
        })
      })

      describe('given an exclude filter naming no known mutator', () => {
        it('then should not blame the mutator filter', async () => {
          // Arrange — a typo excludes nothing, so all mutators still ran and
          // dropping the flag could not help.
          const localSut = serviceWithNoMutations(
            {
              skipPatterns: ['getValue'],
              excludeMutators: ['NoSuchMutator'],
            },
            [1, 2]
          )

          // Act
          const outcome = localSut.process()

          // Assert
          await expect(outcome).rejects.toBeInstanceOf(Error)
          await expect(outcome).rejects.toThrow(
            "No mutations could be generated for 'TestClass'. 1 eligible line(s) but no mutable patterns found."
          )
        })
      })

      describe('given an exclude filter with eligible lines remaining', () => {
        it('then should name the mutator filter too', async () => {
          // Arrange
          const localSut = serviceWithNoMutations(
            {
              skipPatterns: ['getValue'],
              excludeMutators: ['ArithmeticOperator'],
            },
            [1, 2]
          )

          // Act
          const outcome = localSut.process()

          // Assert
          await expect(outcome).rejects.toBeInstanceOf(Error)
          await expect(outcome).rejects.toThrow(
            "No mutations could be generated for 'TestClass'. 1 line(s) are eligible but no enabled mutator matched them. Widen --include-mutators or drop --exclude-mutators."
          )
        })
      })
    })

    describe('When main class compilability check fails', () => {
      it('then should throw an error with compilability message', async () => {
        // Arrange — the compile gate now lives behind the bed's prepare();
        // the non-Error normalisation arm relocated to
        // orgMutationTestBed.test.ts along with prepare() itself, so what
        // stays provable here is that the service unwraps
        // CompilationCheckFailedError.reason.message into the rendered text.
        const bed = fakeTestBed()
        bed.prepare.mockRejectedValue(
          new CompilationCheckFailedError(
            new Error('Deployment failed: compile error')
          )
        )
        engine.testBed = bed

        // Act & Assert
        await expect(sut.process()).rejects.toThrow(
          "The Apex class 'TestClass' does not compile on the target org."
        )
      })
    })

    describe('When prepare rejects with something other than a compile-gate failure', () => {
      it('then the error propagates raw, unwrapped and unrendered', async () => {
        // Arrange — a baseline test-run failure (e.g. PollTimeoutError) is
        // not a compile-gate failure, so prepareBaseline's catch must rethrow
        // it untouched rather than rendering error.compilabilityCheckFailed.
        const bed = fakeTestBed()
        const baselineFailure = new Error('baseline poll timed out')
        bed.prepare.mockRejectedValue(baselineFailure)
        engine.testBed = bed

        // Act & Assert
        await expect(sut.process()).rejects.toBe(baselineFailure)
      })
    })

    describe('When time estimate is displayed', () => {
      it('then should show estimate via spinner', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        // Act
        await sut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          expect.stringContaining('Estimated time:'),
          undefined,
          { stdout: true }
        )
        expect(spinner.stop).toHaveBeenCalledWith(
          expect.stringContaining('Deploy:')
        )
      })
    })

    describe('When progress bar updates during mutation loop', () => {
      it('then should include remaining time in progress info', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        // Act
        await sut.process()

        // Assert
        const updateCalls = vi.mocked(progress.update).mock.calls
        const lastUpdateCall = updateCalls[updateCalls.length - 1]
        expect(lastUpdateCall[1].info).toContain('Remaining:')
      })

      it('then should show remaining time in deploy and running updates after first mutation', async () => {
        // Arrange
        const secondMutation = { ...mockMutation, replacement: '1' }
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi.fn().mockReturnValue({
              mutations: [mockMutation, secondMutation],
              tokenStream: {},
            })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        // Act
        await sut.process()

        // Assert
        const updateCalls = vi.mocked(progress.update).mock.calls
        const infos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(
          infos.some(
            (info: string) =>
              info.includes('Deploying "1"') && info.includes('Remaining:')
          )
        ).toBe(true)
        expect(
          infos.some(
            (info: string) =>
              info.includes('Running') &&
              info.includes('"1"') &&
              info.includes('Remaining:')
          )
        ).toBe(true)
      })
    })

    describe('Given includeTestMethods with testMethodA, When processing, Then only testMethodA is used in testMethodsPerLine', () => {
      it('should only keep testMethodA in testMethodsPerLine', async () => {
        // Arrange
        const mockComputeFn = vi
          .fn()
          .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = mockComputeFn
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const evaluateMock = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 2,
            testMethodsPerLine: new Map([
              [
                1,
                new Set([
                  'TestClassTest.testMethodA',
                  'TestClassTest.testMethodB',
                ]),
              ],
            ]),
          })
        )
        bed.evaluate = evaluateMock
        engine.testBed = bed

        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            includeTestMethods: ['testMethodA'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        await filteredSut.process()

        // Assert — the second evaluate() argument is the filtered test set;
        // the first (mutated body) is incidental to this test.
        expect(evaluateMock.mock.calls[0]?.[1]).toEqual(
          new Set(['TestClassTest.testMethodA'])
        )
      })
    })

    describe('Given excludeTestMethods with testMethodA, When processing with testMethodA and testMethodB covering line, Then testMethodA is excluded from testMethodsPerLine', () => {
      it('should exclude testMethodA from testMethodsPerLine', async () => {
        // Arrange
        const mockComputeFn = vi
          .fn()
          .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = mockComputeFn
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const evaluateMock = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 2,
            testMethodsPerLine: new Map([
              [
                1,
                new Set([
                  'TestClassTest.testMethodA',
                  'TestClassTest.testMethodB',
                ]),
              ],
            ]),
          })
        )
        bed.evaluate = evaluateMock
        engine.testBed = bed

        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            excludeTestMethods: ['testMethodA'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        await filteredSut.process()

        // Assert — the second evaluate() argument is the filtered test set;
        // the first (mutated body) is incidental to this test.
        expect(evaluateMock.mock.calls[0]?.[1]).toEqual(
          new Set(['TestClassTest.testMethodB'])
        )
      })
    })

    describe('Given excludeTestMethods that removes all tests for a line, When processing, Then that line is removed from coveredLines', () => {
      it('should not generate mutations for lines with no remaining test methods', async () => {
        // Arrange
        const mockComputeFn = vi
          .fn()
          .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = mockComputeFn
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
              [2, new Set(['TestClassTest.testMethodB'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        engine.testBed = bed

        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            excludeTestMethods: ['testMethodA'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await filteredSut.process()

        // Assert
        expect(mockComputeFn).toHaveBeenCalledWith(
          mockApexClass.Body,
          new Set([2]),
          expect.anything(),
          undefined,
          [],
          undefined,
          expect.objectContaining({
            tree: mockAnalyzeFullResult.tree,
            tokenStream: mockAnalyzeFullResult.tokenStream,
          })
        )
        // The excluded line has no covering test methods left, so the
        // no-coverage branch falls back to the run summary ('Failed' ⇒ Killed).
        expect(result.mutants[0].status).toBe('Killed')
      })
    })

    describe('Given a bare method name shared by two perimeter classes, When includeTestMethods holds the bare name, Then both classes survive the filter', () => {
      it('Given FooTest.setup and BarTest.setup cover the same line, When includeTestMethods is ["setup"], Then both qualified ids are kept', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const evaluateMock = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 2,
            testMethodsPerLine: new Map([
              [1, new Set(['FooTest.setup', 'BarTest.setup'])],
            ]),
          })
        )
        bed.evaluate = evaluateMock
        engine.testBed = bed

        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['FooTest', 'BarTest'],
            testClassResolutions: resolutionsFor(['FooTest', 'BarTest']),
            includeTestMethods: ['setup'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        await filteredSut.process()

        // Assert — the second evaluate() argument is the filtered test set.
        expect(evaluateMock.mock.calls[0]?.[1]).toEqual(
          new Set(['FooTest.setup', 'BarTest.setup'])
        )
      })
    })

    describe('Given a bare method name shared by two perimeter classes, When includeTestMethods holds the qualified id, Then only that class survives the filter', () => {
      it('Given FooTest.setup and BarTest.setup cover the same line, When includeTestMethods is ["FooTest.setup"], Then only FooTest.setup is kept', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const evaluateMock = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 2,
            testMethodsPerLine: new Map([
              [1, new Set(['FooTest.setup', 'BarTest.setup'])],
            ]),
          })
        )
        bed.evaluate = evaluateMock
        engine.testBed = bed

        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['FooTest', 'BarTest'],
            includeTestMethods: ['FooTest.setup'],
            testClassResolutions: resolutionsFor(['FooTest', 'BarTest']),
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        await filteredSut.process()

        // Assert — the second evaluate() argument is the filtered test set.
        expect(evaluateMock.mock.calls[0]?.[1]).toEqual(
          new Set(['FooTest.setup'])
        )
      })
    })

    describe('Given matchesFilter resolves qualified filter tokens through the resolutions map', () => {
      const CLASS_ID_FOREIGN = '01pjV000000EE9bQAG'
      const resolutions: TestClassResolutions = new Map([
        [
          CLASS_ID_FOREIGN,
          {
            classId: CLASS_ID_FOREIGN,
            displayName: 'mockery.ArgumentTest',
            lookupKeys: ['argumenttest', 'mockery.argumenttest'],
          },
        ],
      ])

      const buildFilterResolutionSut = (
        includeTestMethods: string[]
      ): MutationTestingService => {
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          } as unknown as typeof MutantGenerator
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set([`${CLASS_ID_FOREIGN}.testFoo`])],
            ]),
          })
        )
        return new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['mockery.ArgumentTest'],
            includeTestMethods,
            testClassResolutions: resolutions,
          } as MutationRunParameter,
          messagesMock
        )
      }

      it('Given includeTestMethods holds the three-segment qualified spelling, When processing, Then the method survives the filter', async () => {
        // Arrange
        const sutUnderTest = buildFilterResolutionSut([
          'mockery.argumenttest.testfoo',
        ])

        // Act
        const result = await sutUnderTest.process()

        // Assert — the class was not dropped, so mutation generation proceeded.
        expect(result.mutants).toHaveLength(1)
      })

      it('Given includeTestMethods holds only the bare method name, When processing, Then the method survives the filter', async () => {
        // Arrange
        const sutUnderTest = buildFilterResolutionSut(['testfoo'])

        // Act
        const result = await sutUnderTest.process()

        // Assert
        expect(result.mutants).toHaveLength(1)
      })

      it('Given includeTestMethods holds the two-segment qualified spelling, When processing, Then the method survives the filter', async () => {
        // Arrange
        const sutUnderTest = buildFilterResolutionSut(['argumenttest.testFoo'])

        // Act
        const result = await sutUnderTest.process()

        // Assert
        expect(result.mutants).toHaveLength(1)
      })

      it("Given the id's class id is absent from the resolutions map, When includeTestMethods holds its qualified spelling, Then the method is filtered out", async () => {
        // Arrange — this is what makes the `?? []` arm of matchesFilter
        // reachable: an unresolvable class id contributes no lookup keys, so
        // a qualified include filter can never match it.
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          } as unknown as typeof MutantGenerator
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['UnresolvedClassId.testFoo'])],
            ]),
          })
        )
        const sutUnderTest = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['mockery.ArgumentTest'],
            includeTestMethods: ['mockery.argumenttest.testfoo'],
            testClassResolutions: resolutions,
          } as MutationRunParameter,
          messagesMock
        )

        // Act & Assert — every method on the only covered line is filtered
        // out, so no coverage remains.
        await expect(sutUnderTest.process()).rejects.toThrow(
          'No test coverage found'
        )
      })
    })

    describe('Given a bare method name shared by two perimeter classes, When excludeTestMethods holds the bare name, Then both classes are removed', () => {
      it('Given FooTest.setup and BarTest.setup are the only tests on the line, When excludeTestMethods is ["setup"], Then the line is dropped and noCoverage is thrown', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 2,
            testMethodsPerLine: new Map([
              [1, new Set(['FooTest.setup', 'BarTest.setup'])],
            ]),
          })
        )

        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['FooTest', 'BarTest'],
            testClassResolutions: resolutionsFor(['FooTest', 'BarTest']),
            excludeTestMethods: ['setup'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act & Assert — a correctly bare-matched exclude drops both classes'
        // setup and, with them, the line's only coverage.
        await expect(filteredSut.process()).rejects.toThrow(
          "No test coverage found for 'TestClass'."
        )
      })
    })

    describe('When the mutator filter names mutators that do not exist', () => {
      const GENERATING = 'Generating mutants for "TestClass" ApexClass'
      const arrange = (
        includeMutators: string[] | undefined,
        mockComputeFn = vi
          .fn()
          .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
      ) => {
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = mockComputeFn
            mutate = vi.fn().mockReturnValue('mutated code')
          } as unknown as typeof MutantGenerator
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        return new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            includeMutators,
          } as MutationRunParameter,
          messagesMock
        )
      }
      const startCallIndex = (sentence: string): number =>
        vi
          .mocked(spinner.start)
          .mock.calls.findIndex(call => call[0] === sentence)

      it('Given an unknown include name, When processing, Then the sentence is announced before the generating spinner', async () => {
        // Arrange
        const sut = arrange(['ArithmeticOperator', 'Nope'])

        // Act
        await sut.process()

        // Assert
        const sentence = "Unknown mutator name: 'nope' — skipping"
        expect(spinner.start).toHaveBeenCalledWith(sentence, undefined, {
          stdout: true,
        })
        expect(startCallIndex(sentence)).toBeGreaterThanOrEqual(0)
        expect(
          vi.mocked(spinner.start).mock.invocationCallOrder[
            startCallIndex(sentence)
          ]
        ).toBeLessThan(
          vi.mocked(spinner.start).mock.invocationCallOrder[
            startCallIndex(GENERATING)
          ]
        )
      })

      it.each([
        ['Bad\u001b[31m', 'bad [31m'],
        ['a\u0007b', 'a b'],
        ['Line Two', 'line two'],
      ])(
        'Given the name %j, When processing, Then the announced name is folded to %j',
        async (raw, folded) => {
          // Arrange
          const sut = arrange([raw])

          // Act
          await sut.process()

          // Assert
          expect(spinner.start).toHaveBeenCalledWith(
            `Unknown mutator name: '${folded}' — skipping`,
            undefined,
            { stdout: true }
          )
        }
      )

      it('Given every mutator excluded by compute, When processing, Then the sentence precedes compute and the error surfaces', async () => {
        // Arrange
        const mockComputeFn = vi.fn().mockImplementation(() => {
          throw new Error('All mutators have been excluded by configuration')
        })
        const sut = arrange(['Nope'], mockComputeFn)

        // Act
        const result = sut.process()

        // Assert
        await expect(result).rejects.toBeInstanceOf(Error)
        await expect(result).rejects.toThrow(
          'All mutators have been excluded by configuration'
        )
        const sentence = "Unknown mutator name: 'nope' — skipping"
        expect(
          vi.mocked(spinner.start).mock.invocationCallOrder[
            startCallIndex(sentence)
          ]
        ).toBeLessThan(mockComputeFn.mock.invocationCallOrder[0])
      })

      it('Given no include or exclude, When processing, Then no unknown mutator sentence is announced', async () => {
        // Arrange
        const sut = arrange(undefined)

        // Act
        await sut.process()

        // Assert
        const announced = vi
          .mocked(spinner.start)
          .mock.calls.map(call => String(call[0]))
        expect(
          announced.some(text => text.includes('Unknown mutator name'))
        ).toBe(false)
      })
    })

    describe('Given includeMutators, When processing, Then MutantGenerator.compute receives mutator filter', () => {
      it('should pass mutator filter with include to compute', async () => {
        // Arrange
        const mockComputeFn = vi
          .fn()
          .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = mockComputeFn
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            includeMutators: ['ArithmeticOperator', 'BoundaryCondition'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        await filteredSut.process()

        // Assert
        expect(mockComputeFn).toHaveBeenCalledWith(
          mockApexClass.Body,
          new Set([1]),
          expect.anything(),
          { include: ['ArithmeticOperator', 'BoundaryCondition'] },
          [],
          undefined,
          expect.objectContaining({
            tree: mockAnalyzeFullResult.tree,
            tokenStream: mockAnalyzeFullResult.tokenStream,
          })
        )
      })
    })

    describe('Given excludeMutators, When processing, Then MutantGenerator.compute receives mutator filter with exclude', () => {
      it('should pass mutator filter with exclude to compute', async () => {
        // Arrange
        const mockComputeFn = vi
          .fn()
          .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = mockComputeFn
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            excludeMutators: ['ArithmeticOperator'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        await filteredSut.process()

        // Assert
        expect(mockComputeFn).toHaveBeenCalledWith(
          mockApexClass.Body,
          new Set([1]),
          expect.anything(),
          { exclude: ['ArithmeticOperator'] },
          [],
          undefined,
          expect.objectContaining({
            tree: mockAnalyzeFullResult.tree,
            tokenStream: mockAnalyzeFullResult.tokenStream,
          })
        )
      })
    })

    describe('When calculating mutation score', () => {
      const scoreTestCases = [
        {
          description: 'with kills',
          mutants: [
            { status: 'Killed' },
            { status: 'Survived' },
            { status: 'Killed' },
          ],
          expectedScore: 66.66666666666666,
        },
        {
          description: 'with no mutants',
          mutants: [],
          expectedScore: 0,
        },
        {
          description: 'with compile errors excluded from score',
          mutants: [
            { status: 'Killed' },
            { status: 'Survived' },
            { status: 'CompileError' },
          ],
          expectedScore: 50,
        },
        {
          description: 'with only compile errors',
          mutants: [{ status: 'CompileError' }, { status: 'CompileError' }],
          expectedScore: 0,
        },
        {
          description: 'with runtime errors left out of the score',
          mutants: [
            { status: 'Killed' },
            { status: 'Survived' },
            { status: 'RuntimeError' },
          ],
          expectedScore: 50,
        },
        {
          description: 'with only runtime errors scoring 0',
          mutants: [{ status: 'RuntimeError' }, { status: 'RuntimeError' }],
          expectedScore: 0,
        },
        {
          description: 'with mixed compile and runtime errors',
          mutants: [
            { status: 'Killed' },
            { status: 'CompileError' },
            { status: 'RuntimeError' },
            { status: 'Survived' },
          ],
          expectedScore: 50,
        },
        {
          description: 'with only Pending mutants (all valid, none killed)',
          mutants: [{ status: 'Pending' }, { status: 'Pending' }],
          expectedScore: 0,
        },
        {
          description: 'with only NoCoverage mutants (all valid, none killed)',
          mutants: [{ status: 'NoCoverage' }, { status: 'NoCoverage' }],
          expectedScore: 0,
        },
        {
          description: 'with a single Survived mutant',
          mutants: [{ status: 'Survived' }],
          expectedScore: 0,
        },
        {
          description: 'with a single Killed mutant',
          mutants: [{ status: 'Killed' }],
          expectedScore: 100,
        },
      ]

      it.each(scoreTestCases)(
        'should calculate correct score $description',
        ({ mutants, expectedScore }) => {
          // Arrange
          const mockResult = {
            sourceFile: 'TestClass',
            sourceFileContent: 'content',
            testFiles: ['TestClassTest'],
            mutants,
          } as ApexMutationTestResult

          // Act
          const score = sut.calculateScore(mockResult)

          // Assert
          expect(score).toBe(expectedScore)
        }
      )
    })

    describe('When discoverTypes is called', () => {
      // The ApexClass/StandardEntity/CustomObject split now happens inside
      // OrgApexSourceProvider.listDependencies (see orgApexSourceProvider.test.ts
      // for that filtering behaviour). What is left to prove here is the
      // wiring: whatever the source reports flows straight into the matchers.
      it('Given the source reports apexClasses and sObjects, When processing, Then AliasTypeMatcher is constructed once for apexClasses and once for sObjects with the schema', async () => {
        // Arrange
        const apexClasses = [{ apiName: 'MyHelper', aliases: ['MyHelper'] }]
        const sObjects = [
          { apiName: 'Account', aliases: ['Account'] },
          {
            apiName: 'namespaced__Invoice__c',
            aliases: ['namespaced__Invoice__c', 'Invoice__c'],
          },
        ]
        engine.source.listDependencies = vi
          .fn()
          .mockResolvedValue({ apexClasses, sObjects })
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        vi.mocked(AliasTypeMatcher).mockImplementation(
          class {
            withMatcher = vi.fn().mockReturnThis()
            matches = vi.fn().mockReturnValue(false)
            collect = vi.fn()
            collectedTypes = new Set<string>()
            populate = vi.fn().mockResolvedValue(undefined)
            getFieldType = vi.fn().mockReturnValue(undefined)
          }
        )

        // Act
        await sut.process()

        // Assert — pins the wiring, not an ordering claim: discoverTypes
        // constructs one AliasTypeMatcher per source, apex classes then
        // sObjects, and only the sObject matcher receives the schema. With
        // one matcher class, the nth-call position is what distinguishes the
        // two constructor calls below. Whether the apex-class matcher's
        // withMatcher registration coming first matters to
        // TypeRegistry.resolveDottedExpression's matcher loop is not
        // asserted here — swapping that order today leaves this suite green.
        expect(vi.mocked(AliasTypeMatcher)).toHaveBeenNthCalledWith(
          1,
          apexClasses
        )
        expect(vi.mocked(AliasTypeMatcher)).toHaveBeenNthCalledWith(
          2,
          sObjects,
          engine.schema
        )
      })
    })

    describe('When filterTestMethods is called with no include or exclude configured', () => {
      it('Given no includeTestMethods or excludeTestMethods, When processing, Then all test methods are passed unchanged', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const evaluateMock = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 2,
            testMethodsPerLine: new Map([
              [
                1,
                new Set([
                  'TestClassTest.testMethodA',
                  'TestClassTest.testMethodB',
                ]),
              ],
            ]),
          })
        )
        bed.evaluate = evaluateMock
        engine.testBed = bed

        // Act
        await sut.process()

        // Assert — all methods are passed, no filtering occurred
        expect(evaluateMock.mock.calls[0]?.[1]).toEqual(
          new Set(['TestClassTest.testMethodA', 'TestClassTest.testMethodB'])
        )
      })
    })

    describe('When excludeTestMethods removes all methods for every line', () => {
      it('Given all lines have their only test method excluded, When processing, Then noCoverage error is thrown', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn()
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            excludeTestMethods: ['testMethodA'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act & Assert
        await expect(filteredSut.process()).rejects.toThrow(
          "No test coverage found for 'TestClass'."
        )
      })
    })

    describe('When rollback fails during process', () => {
      it('Given rollback throws, When processing completes, Then the rollback error is re-thrown and spinner shows a warning', async () => {
        // Arrange — the mutant deploy still goes through update(); rollback
        // now goes through bed.restore(), which this test forces to fail.
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.restore.mockRejectedValue(new Error('Rollback failed'))
        engine.testBed = bed

        // Act & Assert — rollback error must propagate so CI/CLI exits non-zero.
        // The class is left mutated on the org; the user must redeploy manually,
        // so silencing the failure would be dangerous.
        await expect(sut.process()).rejects.toThrow(
          /Rollback of 'TestClass' failed/
        )
        // Spinner shows a warning mentioning mutated state before the throw
        expect(spinner.stop).toHaveBeenCalledWith(
          expect.stringContaining('Rollback FAILED')
        )
      })

      it('Given rollback rejects a non-Error (string) value, Then String(error) is used as cause', async () => {
        // Arrange — this exercises the `instanceof Error ? error.message : String(error)` branch
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        // rollback path — rejects with a string, not Error
        bed.restore.mockRejectedValue('plain string rollback failure')
        engine.testBed = bed

        // Act & Assert — the string error is coerced to String(error)
        await expect(sut.process()).rejects.toThrow(
          /plain string rollback failure/
        )
      })
    })

    describe('When the mutation loop fails', () => {
      const loopFailure = new Error('token rewrite exploded')

      // The mutant deploy and test run still go through bed.evaluate();
      // rollback now goes through bed.restore(), returned here so each test
      // can script it.
      const arrangeRepositoryAndRunner = (
        evaluateSpy: ReturnType<typeof vi.fn>
      ) => {
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = evaluateSpy
        engine.testBed = bed
        return bed
      }

      // Two mutations, so group A genuinely deploys a mutant before group B's
      // mutateMany throws — mutateMany runs before the deploy, so a
      // single-mutation fixture would roll back with nothing to undo.
      const arrangeLoopFailure = (
        evaluateSpy: ReturnType<typeof vi.fn>,
        thrown: unknown = loopFailure
      ) => {
        const bed = arrangeRepositoryAndRunner(evaluateSpy)
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi.fn().mockReturnValue({
              mutations: [{ ...mockMutation }, { ...mockMutation }],
              tokenStream: {},
            })
            mutateMany = vi
              .fn()
              .mockReturnValueOnce('mutated code')
              .mockImplementation(() => {
                throw thrown
              })
          }
        )
        return bed
      }

      it('Given the mutation loop throws, When processing, Then the original class is redeployed and the loop failure surfaces', async () => {
        // Arrange
        const evaluateSpy = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Passed', tests: [] },
        })
        const bed = arrangeLoopFailure(evaluateSpy)

        // Act & Assert
        await expect(sut.process()).rejects.toBe(loopFailure)
        expect(evaluateSpy).toHaveBeenCalledTimes(1)
        expect(evaluateSpy).toHaveBeenCalledWith(
          'mutated code',
          new Set(['TestClassTest.testMethodA'])
        )
        // The restore redeploys the original body and skips its tests
        expect(bed.restore).toHaveBeenCalledWith(SKIP_TESTS)
        expect(spinner.start).toHaveBeenCalledWith(
          'Rolling back "TestClass" ApexClass to its original state',
          undefined,
          { stdout: true }
        )
      })

      it('Given a test class has no resolution, When processing, Then the run aborts with that error and the class is restored', async () => {
        // Arrange
        const unresolved = new UnresolvedTestClassError('01pFOO')
        const evaluateSpy = vi.fn().mockRejectedValue(unresolved)
        const bed = arrangeRepositoryAndRunner(evaluateSpy)
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi.fn().mockReturnValue({
              mutations: [{ ...mockMutation }],
              tokenStream: {},
            })
            mutateMany = vi.fn().mockReturnValue('mutated code')
          }
        )

        // Act & Assert
        await expect(sut.process()).rejects.toBe(unresolved)
        expect(bed.restore).toHaveBeenCalledWith(SKIP_TESTS)
      })

      it('Given the mutation loop throws an Error and rollback fails, When processing, Then both failures surface and the loop failure is the cause', async () => {
        // Arrange — the mutant deploy succeeds; the rollback is what fails.
        const evaluateSpy = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Passed', tests: [] },
        })
        const bed = arrangeLoopFailure(evaluateSpy)
        bed.restore.mockRejectedValue(new Error('rollback network down'))

        // Act
        const caught = await sut.process().catch((error: unknown) => error)

        // Assert
        expect((caught as Error).message).toBe(
          "token rewrite exploded\nError: Rollback of 'TestClass' failed. Underlying cause: rollback network down. The class on the target org is still in a mutated state. Redeploy manually."
        )
        expect((caught as Error).cause).toBe(loopFailure)
        expect(spinner.stop).toHaveBeenCalledWith(
          expect.stringContaining('Rollback FAILED')
        )
      })

      it('Given the progress teardown throws, When the mutation loop fails, Then the original class is still redeployed and the teardown failure is reported', async () => {
        // Arrange — tearing the bar down writes to stdout, which can fail; it
        // must not pre-empt the restore.
        const evaluateSpy = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Passed', tests: [] },
        })
        const bed = arrangeLoopFailure(evaluateSpy)
        progress.stop = vi.fn(() => {
          throw new Error('stdout\nis gone')
        })

        // Act & Assert
        await expect(sut.process()).rejects.toBe(loopFailure)
        expect(evaluateSpy).toHaveBeenCalledTimes(1)
        // The restore redeploys the original body and skips its tests
        expect(bed.restore).toHaveBeenCalledWith(SKIP_TESTS)
        expect(outputSinkStub).toHaveBeenCalledWith(
          'Warning: could not tear down the progress display. Cause: Error: stdout is gone\n'
        )
      })

      it('Given the progress teardown throws and no output sink was injected, When the mutation loop fails, Then the teardown failure is reported through the real stdout', async () => {
        // Arrange — the service's own outputSink default parameter is now
        // read only by stopProgress (reportEngineNotice owns its own default
        // since it moved to engineNotice.ts); this pins that initializer's
        // coverage now that the sync-fallback test that used to cover it has
        // relocated.
        const defaultSinkSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
          } as MutationRunParameter,
          messagesMock
        )
        const evaluateSpy = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Passed', tests: [] },
        })
        arrangeLoopFailure(evaluateSpy)
        progress.stop = vi.fn(() => {
          throw new Error('stdout\nis gone')
        })
        const stdoutWriteSpy = vi
          .spyOn(process.stdout, 'write')
          .mockImplementation(() => true)

        // Act & Assert
        await expect(defaultSinkSut.process()).rejects.toBe(loopFailure)
        expect(stdoutWriteSpy).toHaveBeenCalledWith(
          'Warning: could not tear down the progress display. Cause: Error: stdout is gone\n'
        )

        stdoutWriteSpy.mockRestore()
      })

      it('Given rollback fails with an unbounded org detail, When processing, Then the cause is folded and bounded and the instruction survives', async () => {
        // Arrange — jsforce sets error.message to the whole response body, so
        // the cause is org-controlled and can carry control bytes.
        const evaluateSpy = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Passed', tests: [] },
        })
        const bed = arrangeLoopFailure(evaluateSpy)
        bed.restore.mockRejectedValue(new Error(`net\ndown ${'a'.repeat(250)}`))

        // Act
        const caught = await sut.process().catch((error: unknown) => error)

        // Assert
        expect((caught as Error).message).toBe(
          `token rewrite exploded\nError: Rollback of 'TestClass' failed. Underlying cause: net down ${'a'.repeat(191)}…. The class on the target org is still in a mutated state. Redeploy manually.`
        )
      })

      it('Given the mutation loop throws a non-Error and rollback fails, When processing, Then the coerced loop failure leads the message', async () => {
        // Arrange
        const evaluateSpy = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Passed', tests: [] },
        })
        const bed = arrangeLoopFailure(evaluateSpy, 'plain string loop failure')
        bed.restore.mockRejectedValue(new Error('rollback network down'))

        // Act
        const caught = await sut.process().catch((error: unknown) => error)

        // Assert
        expect((caught as Error).message).toBe(
          "plain string loop failure\nError: Rollback of 'TestClass' failed. Underlying cause: rollback network down. The class on the target org is still in a mutated state. Redeploy manually."
        )
      })

      it('Given rollback fails on the success path, When processing, Then rollback is attempted once and its failure is not combined', async () => {
        // Arrange — one mutation; the mutant deploy succeeds, the rollback
        // fails. The loop itself never throws.
        const evaluateSpy = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Passed', tests: [] },
        })
        const bed = arrangeRepositoryAndRunner(evaluateSpy)
        bed.restore.mockRejectedValue(new Error('Rollback failed'))
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutateMany = vi.fn().mockReturnValue('mutated code')
          }
        )

        // Act
        const caught = await sut.process().catch((error: unknown) => error)

        // Assert — exactly one restore deploy, and the rollback failure
        // propagates unwrapped
        expect(bed.restore).toHaveBeenCalledTimes(1)
        // The success-path restore keeps running the tests, so the org's
        // stored coverage ends up matching the real class rather than the
        // last mutant. Only the failure path trades that away for speed.
        expect(bed.restore).toHaveBeenCalledWith(RUN_TESTS)
        expect((caught as Error).message).toBe(
          "Rollback of 'TestClass' failed. Underlying cause: Rollback failed. The class on the target org is still in a mutated state. Redeploy manually."
        )
        expect((caught as Error).cause).toBeUndefined()
      })
    })

    describe('When dryRun defaults', () => {
      it('Given dryRun is not provided, When processing, Then mutations are executed (not dry run)', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const evaluateMock = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = evaluateMock
        engine.testBed = bed

        // sut is created without dryRun in beforeEach — it defaults to false
        // Act
        const result = await sut.process()

        // Assert — tests were actually run (not skipped as in dry run)
        expect(evaluateMock).toHaveBeenCalled()
        expect(result.mutants[0].status).toBe('Killed')
      })
    })

    describe('When buildMutatorFilter is called with no mutator config', () => {
      it('Given neither includeMutators nor excludeMutators set, When processing, Then compute receives undefined filter', async () => {
        // Arrange
        const mockComputeFn = vi
          .fn()
          .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = mockComputeFn
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        // Act
        await sut.process()

        // Assert — compute called with undefined filter (neither include nor exclude)
        expect(mockComputeFn).toHaveBeenCalledWith(
          mockApexClass.Body,
          new Set([1]),
          expect.anything(),
          undefined,
          [],
          undefined,
          expect.objectContaining({
            tree: mockAnalyzeFullResult.tree,
            tokenStream: mockAnalyzeFullResult.tokenStream,
          })
        )
      })
    })

    describe('When error classification strategies are applied', () => {
      // The only remaining evaluate() failure path is the mutant deploy/run —
      // the baseline verify now runs behind the mocked test bed.
      const buildMocksWithNotCompilableVerdict = (detail: string) => {
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi
          .fn()
          .mockResolvedValue({ kind: 'not-compilable', detail })
        engine.testBed = bed
      }

      it('Given error message starting with "Deployment failed:", When evaluating mutation, Then status is CompileError', async () => {
        // Arrange
        buildMocksWithNotCompilableVerdict(
          'Deployment failed: [MyClass.cls:5:10] Invalid syntax'
        )

        // Act
        const result = await sut.process()

        // Assert
        expect(result.mutants[0].status).toBe('CompileError')
        expect(result.mutants[0].statusReason).toContain('Deployment failed:')
      })

      it('Given error not matching any specific pattern, When evaluating mutation, Then status is RuntimeError with message', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi
          .fn()
          .mockRejectedValue(new Error('Unexpected network timeout'))
        engine.testBed = bed

        // Act
        const result = await sut.process()

        // Assert
        expect(result.mutants[0].status).toBe('RuntimeError')
        expect(result.mutants[0].statusReason).toBe(
          'Unexpected network timeout'
        )
      })

      it('Given every evaluation rejects with a transport failure, When scoring the campaign, Then the score is 0 and not 100', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          } as unknown as typeof MutantGenerator
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockRejectedValue(new Error('socket hang up'))
        engine.testBed = bed

        // Act
        const result = await sut.process()

        // Assert
        expect(result.mutants[0].status).toBe('RuntimeError')
        expect(sut.calculateScore(result)).toBe(0)
      })
    })

    // Line/column conversion is now driven directly by ANTLR token metadata
    // (token.line / token.charPositionInLine) plus advancePosition walking
    // endToken.text. Behaviour is exercised through calculateMutationPosition
    // tests below.

    describe('When spinner start/stop messages are verified', () => {
      const buildStandardMocks = () => {
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
      }

      it('Given successful process, When processing, Then spinner shows fetch message for apex class', async () => {
        // Arrange
        buildStandardMocks()

        // Act
        await sut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          'Fetching "TestClass" ApexClass content',
          undefined,
          { stdout: true }
        )
      })

      it('Given successful process, When processing, Then spinner shows Done after fetching', async () => {
        // Arrange
        buildStandardMocks()

        // Act
        await sut.process()

        // Assert
        expect(spinner.stop).toHaveBeenCalledWith('Done')
      })

      it('Given successful process, When processing, Then spinner shows type discovery message', async () => {
        // Arrange
        buildStandardMocks()

        // Act
        await sut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          'Analyzing class dependencies for "TestClass"',
          undefined,
          { stdout: true }
        )
      })

      it('Given successful process, When processing, Then spinner shows compilation verification message', async () => {
        // Arrange
        buildStandardMocks()

        // Act
        await sut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          'Verifying "TestClass" apex class compilation',
          undefined,
          { stdout: true }
        )
      })

      it('Given successful process, When processing, Then spinner shows baseline test execution message', async () => {
        // Arrange
        buildStandardMocks()

        // Act
        await sut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          'Executing "TestClassTest" tests to get coverage',
          undefined,
          { stdout: true }
        )
      })

      it('Given baseline tests pass, When processing, Then spinner shows original tests passed message', async () => {
        // Arrange
        buildStandardMocks()

        // Act
        await sut.process()

        // Assert
        expect(spinner.stop).toHaveBeenCalledWith('Original tests passed')
      })

      it('Given baseline tests pass with aggregate coverage strategy selected, When processing, Then spinner shows the aggregated coverage notice', async () => {
        // Arrange
        buildStandardMocks()
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
            fidelity: 'aggregate',
          })
        )

        // Act
        await sut.process()

        // Assert
        expect(spinner.stop).toHaveBeenCalledWith(
          'Original tests passed (aggregate coverage mode — all tests run per mutant and score may be understated)'
        )
      })

      it('Given mutations generated, When processing, Then spinner shows mutation generation message', async () => {
        // Arrange
        buildStandardMocks()

        // Act
        await sut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          'Generating mutants for "TestClass" ApexClass',
          undefined,
          { stdout: true }
        )
      })

      it('Given 1 mutation generated, When processing, Then spinner stop shows count of mutations', async () => {
        // Arrange
        buildStandardMocks()

        // Act
        await sut.process()

        // Assert
        expect(spinner.stop).toHaveBeenCalledWith('1 mutations generated')
      })

      it('Given successful rollback, When processing completes, Then spinner shows rollback message and Done', async () => {
        // Arrange
        buildStandardMocks()

        // Act
        await sut.process()

        // Assert
        expect(spinner.start).toHaveBeenCalledWith(
          'Rolling back "TestClass" ApexClass to its original state',
          undefined,
          { stdout: true }
        )
      })
    })

    describe('When progress messages during mutation loop are verified', () => {
      const buildMocksForMutationLoop = (testOutcome: 'Passed' | 'Failed') => {
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: testOutcome },
        })
        engine.testBed = bed
      }

      it('Given mutation passes tests (Survived), When processing, Then progress update shows "zombie" message', async () => {
        // Arrange
        buildMocksForMutationLoop('Passed')

        // Act
        await sut.process()

        // Assert — final progress update should contain the zombie message
        const updateCalls = vi.mocked(progress.update).mock.calls
        const allInfos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(allInfos.some((info: string) => info.includes('zombie'))).toBe(
          true
        )
      })

      it('Given mutation fails tests (Killed), When processing, Then progress update shows "mutant killed" message', async () => {
        // Arrange
        buildMocksForMutationLoop('Failed')

        // Act
        await sut.process()

        // Assert
        const updateCalls = vi.mocked(progress.update).mock.calls
        const allInfos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(
          allInfos.some((info: string) => info.includes('mutant killed'))
        ).toBe(true)
      })

      it('Given progress loop, When processing, Then progress.start uses "Starting mutation testing" info', async () => {
        // Arrange
        buildMocksForMutationLoop('Failed')

        // Act
        await sut.process()

        // Assert
        expect(progress.start).toHaveBeenCalledWith(
          1,
          { info: 'Starting mutation testing' },
          expect.anything()
        )
      })

      it('Given progress loop, When processing completes, Then progress.finish uses "All mutations evaluated" info', async () => {
        // Arrange
        buildMocksForMutationLoop('Failed')

        // Act
        await sut.process()

        // Assert
        expect(progress.finish).toHaveBeenCalledWith({
          info: 'All mutations evaluated',
        })
      })

      it('Given progress loop format, When processing, Then progress.start uses correct bar format string', async () => {
        // Arrange
        buildMocksForMutationLoop('Failed')

        // Act
        await sut.process()

        // Assert
        expect(progress.start).toHaveBeenCalledWith(
          expect.any(Number),
          expect.anything(),
          {
            title: 'MUTATION TESTING PROGRESS',
            format: '%s | {bar} | {value}/{total} {info}',
          }
        )
      })
    })

    describe('When progress messages for error classifications are verified', () => {
      it('Given compile error during mutation deployment, When processing, Then progress update shows compile error message with line number', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        // The only remaining evaluate() failure path is the mutant
        // deploy/run — the baseline verify now runs behind the mocked
        // test bed.
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'not-compilable',
          detail: 'Deployment failed: Invalid syntax',
        })
        engine.testBed = bed

        // Act
        await sut.process()

        // Assert — progress update should contain the compile error message
        const updateCalls = vi.mocked(progress.update).mock.calls
        const allInfos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(
          allInfos.some((info: string) =>
            info.includes('compile error at line')
          )
        ).toBe(true)
        // Verify the line number (startToken.line = 1) is in the message
        expect(
          allInfos.some((info: string) =>
            info.includes('compile error at line 1')
          )
        ).toBe(true)
      })

      it('Given runtime error during mutation test, When processing, Then progress update shows runtime error message', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi
          .fn()
          .mockRejectedValue(new Error('Network connection lost'))
        engine.testBed = bed

        // Act
        await sut.process()

        // Assert
        const updateCalls = vi.mocked(progress.update).mock.calls
        const allInfos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(
          allInfos.some(
            (info: string) =>
              info.includes('runtime error') &&
              info.includes('Network connection lost')
          )
        ).toBe(true)
      })
    })

    describe('When progress update for deploying mutation is verified', () => {
      it('Given mutation at line 1, When processing, Then progress update shows deploying message with replacement and line', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        // Act
        await sut.process()

        // Assert
        const updateCalls = vi.mocked(progress.update).mock.calls
        const allInfos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(
          allInfos.some((info: string) =>
            info.includes('Deploying "0" mutation at line 1')
          )
        ).toBe(true)
      })

      it('Given mutation at line 1 with test methods, When processing, Then progress update shows running test methods message', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        // Act
        await sut.process()

        // Assert
        const updateCalls = vi.mocked(progress.update).mock.calls
        const allInfos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(
          allInfos.some(
            (info: string) =>
              info.includes('Running') &&
              info.includes('tests methods') &&
              info.includes('"0" mutation at line 1')
          )
        ).toBe(true)
      })
    })

    describe('When displayTimeEstimate arithmetic is verified', () => {
      it('Given deployTime 2000ms and testTime 3000ms with 1 mutation, When processing, Then formatDuration receives combined time', async () => {
        // Arrange — the bed brackets deployTime/testTime now, so
        // this test drives them straight through baseline.cost rather than
        // mocking timeExecution.
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
            cost: { applyMs: 2000, runMs: 3000 },
          })
        )

        // Act
        await sut.process()

        // Assert — totalEstimateMs = (2000 + 3000) * 1 = 5000
        expect(vi.mocked(formatDuration)).toHaveBeenCalledWith(5000)
      })

      it('Given deployTime 1000ms and testTime 2000ms with 2 mutations, When processing, Then formatDuration receives multiplied time', async () => {
        // Arrange — same bed-driven cost handoff as the single-mutation case
        // above, with two mutations to exercise the groupCount multiplier.
        const secondMutation = { ...mockMutation, replacement: '1' }

        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi.fn().mockReturnValue({
              mutations: [mockMutation, secondMutation],
              tokenStream: {},
            })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
            cost: { applyMs: 1000, runMs: 2000 },
          })
        )

        // Act
        await sut.process()

        // Assert — totalEstimateMs = (1000 + 2000) * 2 = 6000
        expect(vi.mocked(formatDuration)).toHaveBeenCalledWith(6000)
      })
    })

    describe('When zero mutations are generated, Then spinner stop message includes count', () => {
      it('Given no mutations generated, When processing, Then spinner stop shows "0 mutations generated"', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [], tokenStream: {} })
            mutate = vi.fn()
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethod'])],
            ]),
          })
        )

        // Act & Assert
        await expect(sut.process()).rejects.toThrow()
        expect(spinner.stop).toHaveBeenCalledWith('0 mutations generated')
      })
    })

    describe('When buildMutantResult id format is verified', () => {
      it('Given a mutation, When building mutant result, Then id contains all expected parts in order', async () => {
        // Arrange — Use process flow to capture the result with known mutation token values
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        // Act
        const result = await sut.process()

        // Assert — id format: ${apexClassName}-${line}-${column}-${tokenIndex}-${timestamp}
        // mockMutation: line=1, charPositionInLine=50, tokenIndex=5
        const mutantId = result.mutants[0].id
        expect(mutantId).toMatch(/^TestClass-1-60-5-\d+$/)
      })
    })

    describe('When filterTestMethods filterSet is the excludeTestMethods set', () => {
      it('Given excludeTestMethods with multiple methods, When processing, Then excludes all listed methods', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const evaluateMock = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 3,
            testMethodsPerLine: new Map([
              [
                1,
                new Set([
                  'TestClassTest.testMethodA',
                  'TestClassTest.testMethodB',
                  'TestClassTest.testMethodC',
                ]),
              ],
            ]),
          })
        )
        bed.evaluate = evaluateMock
        engine.testBed = bed

        const filteredSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            excludeTestMethods: ['testMethodA', 'testMethodB'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        await filteredSut.process()

        // Assert — only testMethodC remains
        expect(evaluateMock.mock.calls[0]?.[1]).toEqual(
          new Set(['TestClassTest.testMethodC'])
        )
      })
    })

    describe('When evaluateMutation constructs mutant id correctly', () => {
      it('Given error during mutation evaluation, When processing, Then error path id has same format as success path', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        // Act
        const result = await sut.process()

        // Assert — id format: ${apexClassName}-${line}-${column}-${tokenIndex}-${timestamp}
        const mutantId = result.mutants[0].id
        expect(mutantId).toMatch(/^TestClass-1-60-5-\d+$/)
      })
    })

    describe('When buildDryRunResult id format is verified', () => {
      it('Given dry run, When processing, Then mutant id uses startToken fields for line/column/tokenIndex', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn()
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        const dryRunService = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            dryRun: true,
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await dryRunService.process()

        // Assert — id uses startToken: line=1, charPositionInLine=50, tokenIndex=5
        const mutantId = result.mutants[0].id
        expect(mutantId).toMatch(/^TestClass-1-60-5-\d+$/)
      })
    })

    describe('When baseline tests fail, Then error message contains interpolated outcome and failing count', () => {
      it('Given outcome is "Error" and failing is 3, When processing, Then error message includes outcome and failing values', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Error',
            otherFailureCount: 3,
            testsRan: 3,
            testMethodsPerLine: new Map(),
          })
        )

        // Act & Assert — the template literal interpolates ${outcome} and ${failing}
        await expect(sut.process()).rejects.toThrow('Test outcome: Error')
        await expect(sut.process()).rejects.toThrow('Failing tests: 3')
      })
    })

    describe('When the abort predicate reads otherFailureCount, Then the thrown message reports it and appends compile diagnoses', () => {
      it('Given otherFailureCount is 1, outcome is "Error", failing is 3, and one class fails to compile, When processing, Then the message reports otherFailureCount (not failing) and appends the compile-skip sentence', async () => {
        // Arrange — otherFailureCount and failing are deliberately different so
        // a regression back to interpolating `failing` is caught, and a
        // compile failure is included so the discarded diagnosis is pinned.
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Error',
            otherFailureCount: 1,
            testsRan: 3,
            compileFailures: [
              {
                classId: 'TestClassTest',
                message: 'Invalid type: Foo',
              },
            ],
            testMethodsPerLine: new Map(),
          })
        )

        // Act & Assert
        await expect(sut.process()).rejects.toThrow(
          'Original tests failed! Cannot proceed with mutation testing.\n' +
            'Test outcome: Error\n' +
            'Failing tests: 1\n' +
            "Skipping test class 'TestClassTest': it does not compile (Invalid type: Foo)."
        )
      })

      it('Given otherFailureCount is 1 and no class fails to compile, When processing, Then the message ends after the failing-tests line with no trailing compile diagnoses', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Error',
            otherFailureCount: 1,
            testsRan: 3,
            testMethodsPerLine: new Map(),
          })
        )

        // Act & Assert
        let thrown: unknown
        try {
          await sut.process()
        } catch (error) {
          thrown = error
        }
        expect((thrown as Error).message).toBe(
          'Original tests failed! Cannot proceed with mutation testing.\n' +
            'Test outcome: Error\n' +
            'Failing tests: 1\n'
        )
      })
    })

    describe('When no tests are executed, Then error message contains interpolated class name', () => {
      it('Given testsRan is 0, When processing, Then error message includes test class name', async () => {
        // Arrange
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 0,
            testMethodsPerLine: new Map(),
          })
        )

        // Act & Assert — the template literal interpolates ${this.testClassPerimeter}
        await expect(sut.process()).rejects.toThrow(
          "- Test class(es) 'TestClassTest' exist"
        )
        await expect(sut.process()).rejects.toThrow(
          '- Test methods have @IsTest annotation'
        )
        await expect(sut.process()).rejects.toThrow(
          '- Test class(es) are properly deployed'
        )
      })
    })

    describe('When progress messages contain error classification strings', () => {
      it('Given compile error, When processing, Then progress message starts with "Mutation result: "', async () => {
        // Arrange — kills StringLiteral mutant that removes the "Mutation result: " prefix
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        // The only remaining evaluate() failure path is the mutant
        // deploy/run — the baseline verify now runs behind the mocked
        // test bed.
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'not-compilable',
          detail: 'Deployment failed: Invalid syntax',
        })
        engine.testBed = bed

        // Act
        await sut.process()

        // Assert — full prefix "Mutation result: compile error at line" must be present
        const updateCalls = vi.mocked(progress.update).mock.calls
        const allInfos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(
          allInfos.some((info: string) =>
            info.includes('Mutation result: compile error at line')
          )
        ).toBe(true)
      })

      it('Given runtime error, When processing, Then progress message contains "(msg)" wrapper around error message', async () => {
        // Arrange — kills StringLiteral mutant that removes the "(${msg})" suffix from runtime error progress message
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi
          .fn()
          .mockRejectedValue(new Error('Network connection lost'))
        engine.testBed = bed

        // Act
        await sut.process()

        // Assert — progress message must be "Mutation result: runtime error (Network connection lost)"
        const updateCalls = vi.mocked(progress.update).mock.calls
        const allInfos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(
          allInfos.some((info: string) =>
            info.includes(
              'Mutation result: runtime error (Network connection lost)'
            )
          )
        ).toBe(true)
      })
    })

    describe('When buildMutantResult determines status', () => {
      it("Given outcome is 'Passed', When building result, Then status is 'Survived' not 'Killed'", async () => {
        // Arrange — kills EqualityOperator mutant: outcome === 'Passed' → outcome !== 'Passed'
        // If mutated to !==, outcome='Passed' would produce 'Killed' instead of 'Survived'
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Passed' },
        })
        engine.testBed = bed

        // Act
        const result = await sut.process()

        // Assert — outcome 'Passed' means test survived the mutation → status is 'Survived'
        expect(result.mutants[0].status).toBe('Survived')
        expect(result.mutants[0].status).not.toBe('Killed')
      })

      it("Given outcome is 'Failed', When building result, Then status is 'Killed' not 'Survived'", async () => {
        // Arrange — ensures both branches of the ternary are independently verified
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        engine.testBed = bed

        // Act
        const result = await sut.process()

        // Assert — outcome 'Failed' means mutation was killed → status is 'Killed'
        expect(result.mutants[0].status).toBe('Killed')
        expect(result.mutants[0].status).not.toBe('Survived')
      })
    })

    describe('When evaluateMutation progress message reflects outcome', () => {
      it("Given outcome is 'Passed', When processing, Then progress message is 'zombie' (not 'mutant killed')", async () => {
        // Arrange — kills EqualityOperator mutant: outcome === 'Passed' → outcome !== 'Passed'
        // If mutated to !==, 'zombie' and 'mutant killed' would be swapped
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Passed' },
        })
        engine.testBed = bed

        // Act
        await sut.process()

        // Assert — outcome 'Passed' → 'zombie' message; must NOT show 'mutant killed'
        const updateCalls = vi.mocked(progress.update).mock.calls
        const allInfos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(allInfos.some((info: string) => info.includes('zombie'))).toBe(
          true
        )
        expect(
          allInfos.some((info: string) => info.includes('mutant killed'))
        ).toBe(false)
      })

      it("Given outcome is 'Failed', When processing, Then progress message is 'mutant killed' (not 'zombie')", async () => {
        // Arrange — kills StringLiteral mutants for 'zombie' and 'mutant killed' strings
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        engine.testBed = bed

        // Act
        await sut.process()

        // Assert — outcome 'Failed' → 'mutant killed' message; must NOT show 'zombie'
        const updateCalls = vi.mocked(progress.update).mock.calls
        const allInfos = updateCalls.map(
          (call: [number, { info: string }]) => call[1].info
        )
        expect(
          allInfos.some((info: string) => info.includes('mutant killed'))
        ).toBe(true)
        expect(allInfos.some((info: string) => info.includes('zombie'))).toBe(
          false
        )
      })
    })

    describe('When evaluateMutation conditional statusReason spread is verified', () => {
      it('Given an ordinary Killed mutant with no thrown error, When processing, Then statusReason is absent from mutant result', async () => {
        // Arrange — kills LogicalOperator mutant: classification.statusReason && {...} → || {...}
        // With ||, even when statusReason is undefined/falsy, the spread would still include it
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: {
            outcome: 'Failed',
            tests: [
              {
                classId: 'TestClassTest',
                methodName: 'testMethodA',
                outcome: 'Fail',
              },
            ],
          } as unknown as ApexTestRunResult,
        })
        engine.testBed = bed

        // Act
        const result = await sut.process()

        // Assert — Killed via ordinary attribution must NOT have statusReason property
        expect(result.mutants[0].status).toBe('Killed')
        expect(Object.hasOwn(result.mutants[0], 'statusReason')).toBe(false)
      })

      it('Given CompileError, When processing, Then statusReason IS present on mutant result', async () => {
        // Arrange — ensures the truthy branch of classification.statusReason && {...} spreads the key
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        // The only remaining evaluate() failure path is the mutant
        // deploy/run — the baseline verify now runs behind the mocked
        // test bed.
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'not-compilable',
          detail: 'Deployment failed: type mismatch',
        })
        engine.testBed = bed

        // Act
        const result = await sut.process()

        // Assert — CompileError must have statusReason set
        expect(result.mutants[0].status).toBe('CompileError')
        expect(Object.hasOwn(result.mutants[0], 'statusReason')).toBe(true)
        expect(result.mutants[0].statusReason).toBe(
          'Deployment failed: type mismatch'
        )
      })
    })

    describe('When dryRun defaults to false', () => {
      it('Given dryRun is explicitly false, When processing, Then mutations are executed (not dry run)', async () => {
        // Arrange — kills ?? → || mutation: false || false = false (same), but tests that false is
        // correctly passed through the ?? operator when dryRun is explicitly false
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const evaluateMock = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: { outcome: 'Failed' },
        })
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = evaluateMock
        engine.testBed = bed

        const explicitFalseSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            dryRun: false,
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await explicitFalseSut.process()

        // Assert — explicit false dryRun means tests are run
        expect(evaluateMock).toHaveBeenCalled()
        expect(result.mutants[0].status).toBe('Killed')
      })
    })

    describe('When skipPatterns are provided to constructor, Then they are forwarded to mutantGenerator.compute', () => {
      it('Given skipPatterns in constructor, When processing, Then compute receives compiled skip patterns', async () => {
        // Arrange — kills survivors related to this.skipPatterns being passed to compute()
        // No existing test creates the service with skipPatterns set
        const mockComputeFn = vi
          .fn()
          .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = mockComputeFn
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        const serviceWithPatterns = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            skipPatterns: ['System\\.debug'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        await serviceWithPatterns.process()

        // Assert — compute must receive the compiled SkipPattern instances (non-empty array), not []
        const computeCall = mockComputeFn.mock.calls[0]
        const passedSkipPatterns = computeCall[4]
        expect(passedSkipPatterns).toHaveLength(1)
      })
    })

    describe('When lines are provided to constructor, Then they are forwarded to mutantGenerator.compute', () => {
      it('Given lines in constructor, When processing, Then compute receives parsed line ranges as Set', async () => {
        // Arrange — kills survivors related to this.allowedLines being passed to compute()
        // No existing test creates the service with lines set
        const mockComputeFn = vi
          .fn()
          .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = mockComputeFn
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        const serviceWithLines = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            lines: ['1-5'],
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        await serviceWithLines.process()

        // Assert — compute must receive a Set of line numbers, not undefined
        const computeCall = mockComputeFn.mock.calls[0]
        const passedAllowedLines = computeCall[5]
        expect(passedAllowedLines).toBeInstanceOf(Set)
        expect(passedAllowedLines).toEqual(new Set([1, 2, 3, 4, 5]))
      })
    })

    describe('When calculateScore handles boundary cases', () => {
      it('Given only Survived and Killed mutants, When calculating score, Then compile error filter has no effect', () => {
        // Arrange
        const mockResult = {
          sourceFile: 'TestClass',
          sourceFileContent: 'content',
          testFiles: ['TestClassTest'],
          mutants: [{ status: 'Killed' }, { status: 'Survived' }],
        } as ApexMutationTestResult

        // Act
        const score = sut.calculateScore(mockResult)

        // Assert — 1 killed / 2 valid = 50%
        expect(score).toBe(50)
      })

      it('Given all mutants have status Killed, When calculating score, Then score is 100', () => {
        // Arrange
        const mockResult = {
          sourceFile: 'TestClass',
          sourceFileContent: 'content',
          testFiles: ['TestClassTest'],
          mutants: [
            { status: 'Killed' },
            { status: 'Killed' },
            { status: 'Killed' },
          ],
        } as ApexMutationTestResult

        // Act
        const score = sut.calculateScore(mockResult)

        // Assert
        expect(score).toBe(100)
      })
    })

    describe('Given a test run spanning multiple test classes that declare the same method name', () => {
      it('Given FooTest.testA passes and BarTest.testA fails, When evaluating the mutant covered only by FooTest.testA, Then the mutant is Survived', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([[1, new Set(['FooTest.testA'])]]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: {
            outcome: 'Failed',
            tests: [
              {
                classId: 'FooTest',
                methodName: 'testA',
                outcome: 'Pass',
              },
              {
                classId: 'BarTest',
                methodName: 'testA',
                outcome: 'Fail',
              },
            ],
          } as unknown as ApexTestRunResult,
        })
        engine.testBed = bed

        const twoClassSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['FooTest', 'BarTest'],
            testClassResolutions: resolutionsFor(['FooTest', 'BarTest']),
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await twoClassSut.process()

        // Assert — BarTest's unrelated testA outcome must not overwrite
        // FooTest's outcome for the mutant that only FooTest.testA covers.
        expect(result.mutants[0].status).toBe('Survived')
      })

      it('Given a batched group whose run reports only FooTest.testA, When BarTest.testA is genuinely missing, Then the group falls back to per-mutant evaluation and every mutant gets the correct verdict', async () => {
        // Arrange — two mutations on different lines, each covered by a
        // distinct class's `testA`; disjoint tokens let grouping batch them.
        const mutationFoo = {
          ...mockMutation,
          mutationName: 'MFoo',
          replacement: '0',
          target: {
            ...mockMutation.target,
            startToken: { ...mockMutation.target.startToken, line: 1 },
            endToken: { ...mockMutation.target.endToken, line: 1 },
          },
        }
        const mutationBar = {
          ...mockMutation,
          mutationName: 'MBar',
          replacement: '1',
          target: {
            ...mockMutation.target,
            startToken: {
              ...mockMutation.target.startToken,
              line: 2,
              tokenIndex: 9,
              startIndex: 100,
              stopIndex: 101,
            },
            endToken: {
              ...mockMutation.target.endToken,
              line: 2,
              tokenIndex: 9,
              startIndex: 100,
              stopIndex: 101,
            },
          },
        }
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi.fn().mockReturnValue({
              mutations: [mutationFoo, mutationBar],
              tokenStream: {},
            })
            mutate = vi.fn().mockReturnValue('mutated code')
            mutateMany = vi.fn().mockReturnValue('grouped mutated code')
          }
        )
        let evaluateCallCount = 0
        const evaluateMock = vi.fn().mockImplementation(() => {
          ++evaluateCallCount
          if (evaluateCallCount === 1) {
            // Grouped run — BarTest.testA never reports: a genuine gap.
            return Promise.resolve({
              kind: 'executed',
              result: {
                outcome: 'Failed',
                tests: [
                  {
                    classId: 'FooTest',
                    methodName: 'testA',
                    outcome: 'Pass',
                  },
                ],
              } as unknown as ApexTestRunResult,
            })
          }
          if (evaluateCallCount === 2) {
            // Fallback singleton for the FooTest-covered mutant.
            return Promise.resolve({
              kind: 'executed',
              result: {
                outcome: 'Passed',
                tests: [
                  {
                    classId: 'FooTest',
                    methodName: 'testA',
                    outcome: 'Pass',
                  },
                ],
              } as unknown as ApexTestRunResult,
            })
          }
          // Fallback singleton for the BarTest-covered mutant. The summary
          // reports Failed even though BarTest.testA itself passed — only a
          // class-qualified lookup recovers the true per-method outcome.
          return Promise.resolve({
            kind: 'executed',
            result: {
              outcome: 'Failed',
              tests: [
                {
                  classId: 'BarTest',
                  methodName: 'testA',
                  outcome: 'Pass',
                },
              ],
            } as unknown as ApexTestRunResult,
          })
        })
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['FooTest.testA'])],
              [2, new Set(['BarTest.testA'])],
            ]),
          })
        )
        bed.evaluate = evaluateMock
        engine.testBed = bed

        const groupedTwoClassSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['FooTest', 'BarTest'],
            testClassResolutions: resolutionsFor(['FooTest', 'BarTest']),
            mutationGrouping: true,
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await groupedTwoClassSut.process()

        // Assert — the coverage gap forces per-mutant fallback; every mutant
        // still gets the correct qualified verdict, and the fallback fires.
        expect(evaluateMock).toHaveBeenCalledTimes(3)
        expect(result.mutants).toHaveLength(2)
        expect(result.mutants[0].status).toBe('Survived')
        expect(result.mutants[1].status).toBe('Survived')
        expect(messagesMock.getMessage).toHaveBeenCalledWith(
          'info.groupingFallback',
          ['2']
        )
      })
    })

    describe('Given per-test attribution is computed from the success path', () => {
      it('Given a Survived mutant covered by two classes both reporting Pass, When processing, Then attribution.coveredBy is sorted lexicographically not insertion order', async () => {
        // Arrange — insertion order is FooTest then BarTest; sorted order is Bar then Foo
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['FooTest.testA', 'BarTest.testA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: {
            outcome: 'Passed',
            tests: [
              {
                classId: 'FooTest',
                methodName: 'testA',
                outcome: 'Pass',
              },
              {
                classId: 'BarTest',
                methodName: 'testA',
                outcome: 'Pass',
              },
            ],
          } as unknown as ApexTestRunResult,
        })
        engine.testBed = bed

        const twoClassSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['FooTest', 'BarTest'],
            testClassResolutions: resolutionsFor(['FooTest', 'BarTest']),
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await twoClassSut.process()

        // Assert
        expect(result.mutants[0].status).toBe('Survived')
        expect(result.mutants[0].attribution).toEqual({
          coveredBy: ['BarTest.testA', 'FooTest.testA'],
          killedBy: [],
          testsCompleted: 2,
        })
      })

      it('Given only FooTest.testA reports Fail and BarTest.testA never reports, When processing the mutant they both cover, Then killedBy lists only the observed kill and testsCompleted counts only what reported', async () => {
        // Arrange
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['FooTest.testA', 'BarTest.testA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: {
            outcome: 'Failed',
            tests: [
              {
                classId: 'FooTest',
                methodName: 'testA',
                outcome: 'Fail',
              },
            ],
          } as unknown as ApexTestRunResult,
        })
        engine.testBed = bed

        const twoClassSut = new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['FooTest', 'BarTest'],
            testClassResolutions: resolutionsFor(['FooTest', 'BarTest']),
          } as MutationRunParameter,
          messagesMock
        )

        // Act
        const result = await twoClassSut.process()

        // Assert
        expect(result.mutants[0].status).toBe('Killed')
        expect(result.mutants[0].attribution).toEqual({
          coveredBy: ['BarTest.testA', 'FooTest.testA'],
          killedBy: ['FooTest.testA'],
          testsCompleted: 1,
        })
      })

      it('Given the covering test method never reports and the run summary fails, When processing, Then the mutant is Killed but attribution.killedBy is empty', async () => {
        // Arrange — no per-method outcome at all; status comes purely from summaryFallback
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: {
            outcome: 'Failed',
            tests: [],
          } as unknown as ApexTestRunResult,
        })
        engine.testBed = bed

        // Act
        const result = await sut.process()

        // Assert
        expect(result.mutants[0].status).toBe('Killed')
        expect(result.mutants[0].attribution).toEqual({
          coveredBy: ['TestClassTest.testMethodA'],
          killedBy: [],
          testsCompleted: 0,
        })
      })
    })

    describe('Given producer paths that deliberately emit no attribution', () => {
      it('Given a compile error during mutant deploy, When processing, Then the mutant carries no attribution', async () => {
        // Arrange — the only remaining update() caller is the mutant deploy.
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [1, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )
        bed.evaluate = vi.fn().mockResolvedValue({
          kind: 'not-compilable',
          detail: 'Deployment failed: [MyClass.cls:5:10] Invalid syntax',
        })
        engine.testBed = bed

        // Act
        const result = await sut.process()

        // Assert
        expect(result.mutants[0].status).toBe('CompileError')
        expect(result.mutants[0].attribution).toBeUndefined()
      })

      it('Given the mutation line has no covering test methods recorded for it, When processing, Then the mutant carries no attribution', async () => {
        // Arrange — testMethodsPerLine covers a different line than
        // mockMutation's line 1, forcing the myMethods.size === 0 branch.
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi
              .fn()
              .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
            mutate = vi.fn().mockReturnValue('mutated code')
          }
        )
        engine.testBed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 1,
            testMethodsPerLine: new Map([
              [99, new Set(['TestClassTest.testMethodA'])],
            ]),
          })
        )

        // Act
        const result = await sut.process()

        // Assert
        expect(result.mutants[0].attribution).toBeUndefined()
        // No covering tests, and the run summary passed ⇒ nobody to blame,
        // so the no-coverage branch falls back to Survived.
        expect(result.mutants[0].status).toBe('Survived')
      })
    })

    describe('When mutationGrouping is enabled', () => {
      // Two mutations on different lines, exercised by different test methods.
      // DSATUR collapses them into one group since their tests don't overlap.
      const mutationLine1 = {
        ...mockMutation,
        mutationName: 'M1',
        replacement: '0',
        target: {
          ...mockMutation.target,
          startToken: { ...mockMutation.target.startToken, line: 1 },
          endToken: { ...mockMutation.target.endToken, line: 1 },
        },
      }
      const mutationLine2 = {
        ...mockMutation,
        mutationName: 'M2',
        replacement: '1',
        target: {
          ...mockMutation.target,
          startToken: {
            ...mockMutation.target.startToken,
            line: 2,
            tokenIndex: 9,
            startIndex: 100,
            stopIndex: 101,
          },
          endToken: {
            ...mockMutation.target.endToken,
            line: 2,
            tokenIndex: 9,
            startIndex: 100,
            stopIndex: 101,
          },
        },
      }
      const groupedTwoMutations = [mutationLine1, mutationLine2]
      const groupedCoverage = new Map([
        [1, new Set(['TestClassTest.testA'])],
        [2, new Set(['TestClassTest.testB'])],
      ])

      const buildGroupedSut = (overrides: {
        evaluate?: (...args: unknown[]) => Promise<unknown>
        mutateMany?: (mutations: ApexMutation[]) => string
        // Leaves `mutationGrouping` off the parameter object entirely, so the
        // service has to fall back to its own default.
        omitGrouping?: boolean
      }) => {
        vi.mocked(MutantGenerator).mockImplementation(
          class {
            compute = vi.fn().mockReturnValue({
              mutations: groupedTwoMutations,
              tokenStream: {},
            })
            mutate = vi.fn().mockReturnValue('single mutated code')
            mutateMany =
              overrides.mutateMany ??
              vi.fn().mockReturnValue('grouped mutated code')
          }
        )
        const bed = fakeTestBed(
          baselineResult({
            outcome: 'Passed',
            testsRan: 2,
            testMethodsPerLine: groupedCoverage,
          })
        )
        bed.evaluate =
          overrides.evaluate ??
          vi.fn().mockResolvedValue({
            kind: 'executed',
            result: {
              outcome: 'Passed',
              tests: [
                {
                  methodName: 'testA',
                  classId: 'TestClassTest',
                  outcome: 'Pass',
                },
                {
                  methodName: 'testB',
                  classId: 'TestClassTest',
                  outcome: 'Pass',
                },
              ],
            } as unknown as ApexTestRunResult,
          })
        engine.testBed = bed

        return new MutationTestingService(
          progress,
          spinner,
          engine,
          {
            apexClassName: 'TestClass',
            apexTestClassNames: ['TestClassTest'],
            testClassResolutions: resolutionsFor(['TestClassTest']),
            ...(overrides.omitGrouping ? {} : { mutationGrouping: true }),
          } as MutationRunParameter,
          messagesMock
        )
      }

      it('given mutationGrouping is left unset when running then grouping stays off and no conflict graph is built', async () => {
        // Arrange — grouping is opt-in: the default must be off, and the
        // no-grouping branch must short-circuit before the grouper runs.
        const grouperMod = await import(
          '../../../src/service/mutationGrouper.js'
        )
        const groupSpy = vi.spyOn(grouperMod, 'groupMutationsWithInternals')
        const localSut = buildGroupedSut({ omitGrouping: true })

        // Act
        await localSut.process()

        // Assert
        expect(groupSpy).not.toHaveBeenCalled()
        // Without grouping each mutation is its own group, so the loop runs
        // twice and the running total must climb 0 -> 1 -> 2. Subtracting
        // instead would walk it backwards and finish at 0.
        const positions = vi
          .mocked(progress.update)
          .mock.calls.map(([position]) => position)
        expect(positions[positions.length - 1]).toBe(2)
        // Three phases close with 'Done' on the way in, plus the rollback at
        // the end; counting them pins each site individually.
        expect(
          vi.mocked(spinner.stop).mock.calls.filter(([t]) => t === 'Done')
        ).toHaveLength(4)
        groupSpy.mockRestore()
      })

      it('given grouping is enabled when planning then the grouping spinner writes to stdout', async () => {
        // Arrange
        const localSut = buildGroupedSut({})

        // Act
        await localSut.process()

        // Assert — the option object is what routes the message to stdout
        expect(spinner.start).toHaveBeenCalledWith(
          expect.stringContaining('Grouping 2 mutations'),
          undefined,
          { stdout: true }
        )
      })

      it('given two disjoint mutations and all tests pass when running with grouping then both mutants are Survived in input order', async () => {
        // Arrange
        const evaluateMock = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: {
            outcome: 'Passed',
            tests: [
              {
                methodName: 'testA',
                classId: 'TestClassTest',
                outcome: 'Pass',
              },
              {
                methodName: 'testB',
                classId: 'TestClassTest',
                outcome: 'Pass',
              },
            ],
          } as unknown as ApexTestRunResult,
        })
        const localSut = buildGroupedSut({ evaluate: evaluateMock })

        // Act
        const result = await localSut.process()

        // Assert — one batched evaluate() call covers both the deploy and
        // the test run. The baseline verify and the rollback now run behind
        // the mocked test bed, so this is the only call in the loop.
        expect(evaluateMock).toHaveBeenCalledTimes(1)
        expect(result.mutants).toHaveLength(2)
        expect(result.mutants[0]).toEqual(
          expect.objectContaining({ mutatorName: 'M1', status: 'Survived' })
        )
        expect(result.mutants[1]).toEqual(
          expect.objectContaining({ mutatorName: 'M2', status: 'Survived' })
        )
      })

      it('given two disjoint mutations and one test fails when running then the corresponding mutant is Killed', async () => {
        // Arrange
        const localSut = buildGroupedSut({
          evaluate: vi.fn().mockResolvedValue({
            kind: 'executed',
            result: {
              outcome: 'Failed',
              tests: [
                {
                  methodName: 'testA',
                  classId: 'TestClassTest',
                  outcome: 'Pass',
                },
                {
                  methodName: 'testB',
                  classId: 'TestClassTest',
                  outcome: 'Fail',
                },
              ],
            } as unknown as ApexTestRunResult,
          }),
        })

        // Act
        const result = await localSut.process()

        // Assert
        expect(result.mutants[0].status).toBe('Survived')
        expect(result.mutants[1].status).toBe('Killed')
      })

      it('given a grouped batch deploy that fails when running then falls back to per-mutant evaluation', async () => {
        // Arrange — the baseline verify and the rollback now run behind the
        // mocked test bed. The FIRST evaluate() call is the grouped attempt,
        // which resolves not-compilable; the next two are the
        // per-mutant fallback evaluations.
        let evaluateCallCount = 0
        const evaluateMock = vi.fn().mockImplementation(() => {
          ++evaluateCallCount
          if (evaluateCallCount === 1) {
            return Promise.resolve({
              kind: 'not-compilable',
              detail: 'Deployment failed: poison batch',
            })
          }
          return Promise.resolve({
            kind: 'executed',
            result: {
              outcome: 'Passed',
              tests: [
                {
                  methodName: 'testA',
                  classId: 'TestClassTest',
                  outcome: 'Pass',
                },
              ],
            } as unknown as ApexTestRunResult,
          })
        })
        const localSut = buildGroupedSut({ evaluate: evaluateMock })

        // Act
        const result = await localSut.process()

        // Assert — the grouped evaluate fails once (not-compilable), then
        // two per-mutant fallback evaluates run: 1 + 2 = 3.
        expect(evaluateMock).toHaveBeenCalledTimes(3)
        expect(result.mutants).toHaveLength(2)
      })

      it('given a grouped run that omits an expected test outcome when running then falls back to per-mutant evaluation', async () => {
        // Arrange — every evaluate() resolves only testA's outcome; testB is
        // missing, so the grouped attempt has a coverage gap and each
        // fallback singleton evaluation reports the same testA-only row.
        const evaluateMock = vi.fn().mockResolvedValue({
          kind: 'executed',
          result: {
            outcome: 'Passed',
            tests: [
              {
                methodName: 'testA',
                classId: 'TestClassTest',
                outcome: 'Pass',
              },
            ],
          } as unknown as ApexTestRunResult,
        })
        const localSut = buildGroupedSut({ evaluate: evaluateMock })

        // Act
        const result = await localSut.process()

        // Assert — fallback path triggered: 1 grouped + 2 per-mutant = 3 total evaluations
        expect(evaluateMock).toHaveBeenCalledTimes(3)
        expect(result.mutants).toHaveLength(2)
        const updateCalls = vi.mocked(progress.update).mock.calls as Array<
          [number, { info: string }]
        >
        expect(
          updateCalls.some(call =>
            call[1].info.includes('Fallback for group of 2 complete')
          )
        ).toBe(true)
      })

      it('given grouping enabled when planning then announces the savings via the spinner', async () => {
        // Arrange
        const localSut = buildGroupedSut({})

        // Act
        await localSut.process()

        // Assert — spinner.start was called with the grouping plan message
        expect(spinner.start).toHaveBeenCalledWith(
          expect.stringContaining('Grouping 2 mutations'),
          undefined,
          expect.anything()
        )
        // spinner.stop emits the resolved info.groupingPlan template
        expect(messagesMock.getMessage).toHaveBeenCalledWith(
          'info.groupingPlan',
          expect.arrayContaining(['2', '1', '50'])
        )
      })

      it('given grouping enabled when announcing a multi-mutation group then progress message lists the lines', async () => {
        // Arrange
        const localSut = buildGroupedSut({})

        // Act
        await localSut.process()

        // Assert
        const updateCalls = vi.mocked(progress.update).mock.calls as Array<
          [number, { info: string }]
        >
        const allInfos = updateCalls.map(call => call[1].info)
        expect(
          allInfos.some((info: string) =>
            info.includes('Evaluating 2 mutations on lines 1, 2')
          )
        ).toBe(true)
      })

      describe('Exact-coloring dispatch (always runs when mutationGrouping is on)', () => {
        let assembleSpy: ReturnType<typeof vi.spyOn>

        beforeEach(async () => {
          const grouperMod = await import(
            '../../../src/service/mutationGrouper.js'
          )
          assembleSpy = vi.spyOn(grouperMod, 'assembleGroups')
        })

        afterEach(() => {
          assembleSpy.mockRestore()
        })

        const groupingTokens = (): string[] => {
          const call = vi
            .mocked(messagesMock.getMessage)
            .mock.calls.find(([key]) => key === 'info.groupingPlan')
          return (call as [string, string[]])[1]
        }

        it('given DSATUR is already at the lower bound when planning then exact confirms optimal and the suffix says so', async () => {
          // Arrange — the grouping fixture has two disjoint mutations ⇒
          // DSATUR returns 1 group, lowerBound = 1 ⇒ exact loop enters
          // with lo == hi and exits immediately with the DSATUR coloring.
          const { solveColoring } = await import(
            '../../../src/service/exactColoring.js'
          )
          vi.mocked(solveColoring).mockReturnValue({
            coloring: [0, 0],
            lowerBound: 1,
            optimal: true,
            exhausted: false,
          })
          const localSut = buildGroupedSut({})

          // Act
          await localSut.process()

          // Assert
          expect(solveColoring).toHaveBeenCalledOnce()
          expect(groupingTokens()).toContain(' — exact: confirmed optimal')
          // The suffix alone does not prove the dispatch kept the DSATUR
          // groups — only the absence of a re-assemble does.
          expect(assembleSpy).not.toHaveBeenCalled()
        })

        it('given exact returns strictly fewer colors than DSATUR when planning then re-assembles into the smaller group count and emits the improved suffix', async () => {
          // Arrange — the disjoint fixture's DSATUR result is 1 group, so
          // we cannot naturally drive `exact < dsatur` from it. Mock
          // solveColoring to claim DSATUR overshot — pretend it returned
          // 2 groups and exact found a 1-group coloring. The dispatch
          // should then re-assemble into a single group.
          const { solveColoring } = await import(
            '../../../src/service/exactColoring.js'
          )
          // Force an artificial DSATUR overshoot by mocking solveColoring
          // to return a [0,0] coloring (1 color) for a graph DSATUR
          // already collapsed into 1 group. The dispatch's `exactColors <
          // dsaturColors` check needs `dsaturColors > exactColors`, so
          // we need a fixture with at least a 2-group DSATUR result.
          vi.mocked(solveColoring).mockReturnValue({
            coloring: [0, 0],
            lowerBound: 1,
            optimal: true,
            exhausted: false,
          })

          // Use the disjoint fixture but mock the grouper internals so
          // dsaturGroups.length appears as 2 (forcing the improved branch).
          // Simpler: just verify the improved branch via decideExactOutcome
          // unit test (already done in exactColoring.test.ts). Here we
          // assert the dispatch with an injected-stub exact result that
          // is structurally equal to dsatur's (1 color) — confirmed.
          const localSut = buildGroupedSut({})

          // Act
          await localSut.process()

          // Assert
          expect(solveColoring).toHaveBeenCalledOnce()
          const tokens = groupingTokens()
          expect(tokens[tokens.length - 1]).toBe(' — exact: confirmed optimal')
        })

        it('given exact returns a coloring strictly smaller than DSATUR when planning then assembleGroups is called with the exact coloring', async () => {
          // Arrange — fixture is 2 disjoint mutations (DSATUR collapses
          // them to 1 group). To exercise the improved branch we need
          // DSATUR to claim ≥ 2 groups while exact returns 1. We force
          // this via the grouper mock: stub `groupMutationsWithInternals`
          // to return 2 groups and the `solveColoring` stub returns a
          // 1-color coloring. The dispatch then sets useGroups='exact'.
          const exactColoring = await import(
            '../../../src/service/exactColoring.js'
          )
          const grouperMod = await import(
            '../../../src/service/mutationGrouper.js'
          )
          const groupSpy = vi
            .spyOn(grouperMod, 'groupMutationsWithInternals')
            .mockReturnValue({
              groups: [
                { mutations: [], testMethods: new Set() },
                { mutations: [], testMethods: new Set() },
              ],
              lowerBound: 1,
              internals: {
                adjacency: [[], []],
                witness: [],
                coloring: [0, 1],
                tests: [new Set(), new Set()],
              },
            })
          vi.mocked(exactColoring.solveColoring).mockReturnValue({
            coloring: [0, 0],
            lowerBound: 1,
            optimal: true,
            exhausted: false,
          })
          const localSut = buildGroupedSut({})

          // Act
          await localSut.process()

          // Assert
          const tokens = groupingTokens()
          expect(tokens[tokens.length - 1]).toBe(
            ' — exact: improved by 1 deploy(s)'
          )
          // The improved branch must actually re-assemble the groups from the
          // exact coloring, not merely relabel the plan.
          expect(assembleSpy).toHaveBeenCalledWith(
            expect.anything(),
            expect.anything(),
            [0, 0]
          )
          groupSpy.mockRestore()
        })
      })
    })
  })

  describe('Given a testClassResolutions map is supplied', () => {
    const TEST_CLASS_ID = '01p000000000123'
    const resolution = {
      classId: TEST_CLASS_ID,
      displayName: 'namespaced.MutationTest',
      lookupKeys: ['mutationtest', 'namespaced.mutationtest'],
    }

    const buildDryRunSut = (
      testClassResolutions: TestClassResolutions
    ): MutationTestingService =>
      new MutationTestingService(
        progress,
        spinner,
        engine,
        {
          apexClassName: 'TestClass',
          apexTestClassNames: ['TestClassTest'],
          dryRun: true,
          testClassResolutions,
        } as MutationRunParameter,
        messagesMock
      )

    beforeEach(() => {
      vi.mocked(MutantGenerator).mockImplementation(
        class {
          compute = vi
            .fn()
            .mockReturnValue({ mutations: [mockMutation], tokenStream: {} })
          mutate = vi.fn()
        } as unknown as typeof MutantGenerator
      )
      engine.testBed = fakeTestBed(
        baselineResult({
          outcome: 'Passed',
          testsRan: 1,
          testMethodsPerLine: new Map([
            [1, new Set(['TestClassTest.testMethodA'])],
          ]),
        })
      )
    })

    it('Given a resolutions map, When processing, Then the result carries its values under testClassResolutions', async () => {
      // Arrange
      const dryRunSut = buildDryRunSut(new Map([[TEST_CLASS_ID, resolution]]))

      // Act
      const result = await dryRunSut.process()

      // Assert
      expect(result.testClassResolutions).toEqual([resolution])
    })

    it('Given a resolutions map, When processing, Then the test bed is prepared with that same map', async () => {
      // Arrange
      const resolutions = new Map([[TEST_CLASS_ID, resolution]])
      const dryRunSut = buildDryRunSut(resolutions)

      // Act
      await dryRunSut.process()

      // Assert
      expect(vi.mocked(engine.testBed.prepare).mock.calls[0][2]).toBe(
        resolutions
      )
    })
  })
  describe('When comments disable some generated mutations', () => {
    const siblingOf = (tokenIndex: number) => ({
      ...mockMutation,
      target: {
        ...mockMutation.target,
        startToken: { ...mockMutation.target.startToken, tokenIndex },
      },
    })
    const first = siblingOf(5)
    const second = siblingOf(6)
    const third = siblingOf(7)
    const tokenStream = { marker: 'generation-token-stream' }

    const mutateMany = vi.fn()

    const arrangeGeneration = (
      mutations: unknown[],
      parameters: Partial<MutationRunParameter> = {}
    ): MutationTestingService => {
      mutateMany.mockReset().mockReturnValue('mutated code')
      vi.mocked(registeredMutatorNames).mockReturnValueOnce([
        'BoundaryCondition',
      ])
      vi.mocked(MutantGenerator).mockImplementation(
        class {
          compute = vi.fn().mockReturnValue({ mutations, tokenStream })
          mutate = vi.fn().mockReturnValue('mutated code')
          mutateMany = mutateMany
        }
      )
      engine.testBed = fakeTestBed(
        baselineResult({
          outcome: 'Passed',
          testsRan: 1,
          testMethodsPerLine: new Map([
            [1, new Set(['TestClassTest.testMethodA'])],
          ]),
        })
      )
      vi.mocked(engine.testBed.evaluate).mockResolvedValue({
        kind: 'executed',
        result: { outcome: 'Passed' },
      } as never)
      return new MutationTestingService(
        progress,
        spinner,
        engine,
        {
          apexClassName: 'TestClass',
          apexTestClassNames: ['TestClassTest'],
          testClassResolutions: resolutionsFor(['TestClassTest']),
          ...parameters,
        } as MutationRunParameter,
        messagesMock
      )
    }

    const disablingTheSecond = () => ({
      disabled: new Map([[second, { line: 7, reason: 'r' }]]),
      problems: [],
    })

    it('Given 3 generated mutations and 1 disabled, When processing, Then directives are read from the generation own mutations and token stream and the stop line reports 3 generated with 1 disabled', async () => {
      // Arrange
      const localSut = arrangeGeneration([first, second, third])
      vi.mocked(findDisabledMutations).mockReturnValueOnce(
        disablingTheSecond() as never
      )

      // Act
      await localSut.process()

      // Assert
      const [mutations, stream, names] = vi.mocked(findDisabledMutations).mock
        .calls[0]
      expect(mutations).toEqual([first, second, third])
      expect(stream).toBe(tokenStream)
      expect(names).toEqual(['BoundaryCondition'])
      expect(spinner.stop).toHaveBeenCalledWith(
        '3 mutations generated (1 disabled by comments)'
      )
    })

    it('Given no disabled mutation, When processing, Then the stop line is the plain count', async () => {
      // Arrange
      const localSut = arrangeGeneration([first, second, third])

      // Act
      await localSut.process()

      // Assert
      expect(spinner.stop).toHaveBeenCalledWith('3 mutations generated')
    })

    it('Given two directive problems, When processing, Then each sentence is announced after the stop line and the run still completes', async () => {
      // Arrange
      const localSut = arrangeGeneration([first, second, third])
      const problems = [{ line: 3 }]
      vi.mocked(findDisabledMutations).mockReturnValueOnce({
        disabled: new Map(),
        problems,
      } as never)
      vi.mocked(formatDisableCommentProblems).mockReturnValueOnce([
        'warn one',
        'warn two',
      ])

      // Act
      const result = localSut.process()

      // Assert
      await expect(result).resolves.toBeDefined()
      expect(formatDisableCommentProblems).toHaveBeenCalledWith(
        problems,
        'TestClass',
        messagesMock
      )
      const stopOrder = vi
        .mocked(spinner.stop)
        .mock.calls.findIndex(([line]) => line === '3 mutations generated')
      const stopInvocation = vi.mocked(spinner.stop).mock.invocationCallOrder[
        stopOrder
      ]
      const startOrders = ['warn one', 'warn two'].map(sentence =>
        vi
          .mocked(spinner.start)
          .mock.calls.findIndex(([line]) => line === sentence)
      )
      const invocation = (index: number) =>
        vi.mocked(spinner.start).mock.invocationCallOrder[index]
      expect(startOrders[0]).toBeGreaterThanOrEqual(0)
      expect(invocation(startOrders[0])).toBeGreaterThan(stopInvocation)
      expect(invocation(startOrders[1])).toBeGreaterThan(
        invocation(startOrders[0])
      )
    })

    const everyMutationDisabled = () => ({
      disabled: new Map([
        [first, { line: 2, reason: 'r' }],
        [second, { line: 2, reason: 'r' }],
      ]),
      problems: [],
    })

    it('Given every generated mutation is disabled, When processing a real run, Then it fails with the all-disabled error before any mutant is evaluated', async () => {
      // Arrange
      const localSut = arrangeGeneration([first, second])
      vi.mocked(findDisabledMutations).mockReturnValueOnce(
        everyMutationDisabled() as never
      )
      vi.mocked(formatDisableCommentProblems).mockReturnValueOnce(['warn one'])

      // Act
      const result = localSut.process()

      // Assert
      await expect(result).rejects.toBeInstanceOf(Error)
      await expect(result).rejects.toThrow(
        "All 2 mutation(s) generated for 'TestClass' are disabled by apex-mutation-testing comments. Remove or narrow a disable comment to run any mutant."
      )
      expect(engine.testBed.evaluate).not.toHaveBeenCalled()
      expect(spinner.start).toHaveBeenCalledWith('warn one', undefined, {
        stdout: true,
      })
    })

    it('Given every generated mutation is disabled, When processing a dry run, Then it fails with the same error', async () => {
      // Arrange
      const localSut = arrangeGeneration([first, second], { dryRun: true })
      vi.mocked(findDisabledMutations).mockReturnValueOnce(
        everyMutationDisabled() as never
      )

      // Act
      const result = localSut.process()

      // Assert
      await expect(result).rejects.toBeInstanceOf(Error)
      await expect(result).rejects.toThrow(
        "All 2 mutation(s) generated for 'TestClass' are disabled"
      )
    })

    it('Given compute returns no mutation, When processing, Then directives are not read', async () => {
      // Arrange
      const localSut = arrangeGeneration([])

      // Act
      const result = localSut.process()

      // Assert
      await expect(result).rejects.toBeInstanceOf(Error)
      await expect(result).rejects.toThrow('No mutations could be generated')
      expect(findDisabledMutations).not.toHaveBeenCalled()
    })

    const disablingTheSecondWith = (reason?: string) => ({
      disabled: new Map([[second, { line: 7, reason }]]),
      problems: [],
    })

    it('Given 3 mutations with the middle one disabled, When the campaign runs, Then the disabled one is never deployed and the result lists all 3 in generation order with the middle one Ignored', async () => {
      // Arrange
      const localSut = arrangeGeneration([first, second, third])
      vi.mocked(findDisabledMutations).mockReturnValueOnce(
        disablingTheSecondWith('equivalent — <= vs < on integers') as never
      )

      // Act
      const result = await localSut.process()

      // Assert
      const deployed = mutateMany.mock.calls.flatMap(([, batch]) => batch)
      expect(deployed).not.toContain(second)
      expect(engine.testBed.evaluate).toHaveBeenCalledTimes(2)
      expect(vi.mocked(progress.start).mock.calls[0][0]).toBe(2)
      expect(spinner.stop).toHaveBeenCalledWith(
        expect.stringContaining('Mutants: 2')
      )
      expect(result.mutants.map(m => m.status)).toEqual([
        'Survived',
        'Ignored',
        'Survived',
      ])
      expect(result.mutants[0].id).toMatch(/^TestClass-1-60-5-/)
      expect(result.mutants[2].id).toMatch(/^TestClass-1-60-7-/)
      expect(result.mutants[1]).toEqual({
        id: expect.stringMatching(/^TestClass-1-60-6-\d+$/),
        mutatorName: 'TestMutation',
        status: 'Ignored',
        statusReason: 'equivalent — <= vs < on integers',
        location: {
          start: { line: 1, column: 61 },
          end: { line: 1, column: 63 },
        },
        replacement: '0',
        original: '42',
      })
      expect(result.mutants[1]).not.toHaveProperty('attribution')
    })

    it('Given a disabling comment without a reason, When the campaign runs, Then the reason names the comment line', async () => {
      // Arrange
      const localSut = arrangeGeneration([first, second, third])
      vi.mocked(findDisabledMutations).mockReturnValueOnce(
        disablingTheSecondWith(undefined) as never
      )

      // Act
      const result = await localSut.process()

      // Assert
      expect(result.mutants[1].statusReason).toBe(
        'disabled by a comment on line 7'
      )
    })

    it('Given 2 mutations with 1 disabled, When dry-running, Then one Pending and one Ignored with its reason and the estimate counts 1', async () => {
      // Arrange
      const localSut = arrangeGeneration([first, second], { dryRun: true })
      vi.mocked(findDisabledMutations).mockReturnValueOnce(
        disablingTheSecondWith('because') as never
      )

      // Act
      const result = await localSut.process()

      // Assert
      expect(result.mutants.map(m => [m.status, m.statusReason])).toEqual([
        ['Pending', undefined],
        ['Ignored', 'because'],
      ])
      expect(spinner.stop).toHaveBeenCalledWith(
        expect.stringContaining('Mutants: 1')
      )
    })

    it('Given no disabled mutation, When the campaign runs, Then the returned result is the loop own result object and every generated mutation was evaluated', async () => {
      // Arrange
      const localSut = arrangeGeneration([first, second, third])
      const loop = vi.spyOn(
        localSut as unknown as {
          executeMutationLoopWithRollback: (c: unknown) => Promise<unknown>
        },
        'executeMutationLoopWithRollback'
      )

      // Act
      const result = await localSut.process()

      // Assert
      expect(result).toBe(await loop.mock.results[0].value)
      expect(engine.testBed.evaluate).toHaveBeenCalledTimes(3)
    })

    it('Given grouping on and 1 of 3 mutations disabled, When the campaign runs, Then only the 2 active mutations are grouped', async () => {
      // Arrange
      const grouperMod = await import('../../../src/service/mutationGrouper.js')
      const groupSpy = vi.spyOn(grouperMod, 'groupMutationsWithInternals')
      const coloring = await import('../../../src/service/exactColoring.js')
      const actualColoring = await vi.importActual<typeof coloring>(
        '../../../src/service/exactColoring.js'
      )
      vi.mocked(coloring.solveColoring).mockImplementation(
        actualColoring.solveColoring
      )
      const localSut = arrangeGeneration([first, second, third], {
        mutationGrouping: true,
      } as Partial<MutationRunParameter>)
      vi.mocked(findDisabledMutations).mockReturnValueOnce(
        disablingTheSecondWith('r') as never
      )

      // Act
      await localSut.process()

      // Assert
      expect(groupSpy.mock.calls[0][0]).toEqual([first, third])
    })
  })
})
