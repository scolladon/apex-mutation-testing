import type { ApexClassDeployer } from '../../../../src/adapter/org/apexClassDeployer.js'
import {
  DeploymentFailedError,
  PollTimeoutError,
} from '../../../../src/adapter/org/apexClassRepository.js'
import type { ApexSettingsRepository } from '../../../../src/adapter/org/apexSettingsRepository.js'
import type { ApexTestRunner } from '../../../../src/adapter/org/apexTestRunner.js'
import { OrgMutationTestBed } from '../../../../src/adapter/org/orgMutationTestBed.js'
import {
  CompilationCheckFailedError,
  UnresolvedTestClassError,
} from '../../../../src/port/mutationTestBed.js'
import {
  AggregateCoverageStrategy,
  PerTestCoverageStrategy,
} from '../../../../src/service/coverageStrategy.js'
import { timeExecution } from '../../../../src/service/timeUtils.js'
import type { ApexClass } from '../../../../src/type/ApexClass.js'
import type { ApexTestRunResult } from '../../../../src/type/ApexTestRunResult.js'
import type { TestClassResolutions } from '../../../../src/type/TestClassResolution.js'

vi.mock('../../../../src/service/timeUtils.js')

const CLASS_API_VERSION = 66
const mockOriginal: ApexClass = {
  Id: '123',
  Body: 'class Foo {}',
  ApiVersion: CLASS_API_VERSION,
}
// 18-character org Id, deliberately shaped nothing like the class name so a
// mutant passing the name instead of the Id is caught.
const TARGET_CLASS_ID = '01pjV000000EE9ZQAW'
// A second, differently-shaped org Id — proves the assertion below is a real
// join on the resolved class's Id rather than one that would pass no matter
// which classId a coverage row carries.
const FOREIGN_CLASS_ID = '01pjV000000EE9bQAG'
const RESOLUTIONS: TestClassResolutions = new Map([
  [
    FOREIGN_CLASS_ID,
    {
      classId: FOREIGN_CLASS_ID,
      displayName: 'namespaced.MutationTest',
      lookupKeys: ['mutationtest', 'namespaced.mutationtest'],
    },
  ],
])

const baselineTestResult = {
  outcome: 'Passed',
  testsRan: 1,
  compileFailures: [],
  otherFailureCount: 0,
  testMethodsPerLine: new Map(),
}

// Records hook order the same way MutationTestingService's arrangement does,
// so a test can assert both "which hooks fired" and "in which order".
const recordingHooks = () => {
  const calls: string[] = []
  return {
    calls,
    hooks: {
      onVerifying: vi.fn(() => calls.push('onVerifying')),
      onVerified: vi.fn(() => calls.push('onVerified')),
      onBaselineStarting: vi.fn(() => calls.push('onBaselineStarting')),
    },
  }
}

describe('OrgMutationTestBed', () => {
  let deployer: { deploy: ReturnType<typeof vi.fn> }
  let runner: {
    getTestMethodsPerLines: ReturnType<typeof vi.fn>
    runTestMethods: ReturnType<typeof vi.fn>
  }
  let settings: { isAggregateCoverageOnly: ReturnType<typeof vi.fn> }
  let sut: OrgMutationTestBed

  beforeEach(() => {
    deployer = { deploy: vi.fn().mockResolvedValue(undefined) }
    runner = {
      getTestMethodsPerLines: vi.fn().mockResolvedValue(baselineTestResult),
      runTestMethods: vi
        .fn()
        .mockResolvedValue({ outcome: 'Passed', tests: [] }),
    }
    settings = { isAggregateCoverageOnly: vi.fn().mockResolvedValue(false) }
    sut = new OrgMutationTestBed(
      runner as unknown as ApexTestRunner,
      settings as unknown as ApexSettingsRepository,
      deployer as unknown as ApexClassDeployer
    )

    let call = 0
    vi.mocked(timeExecution).mockImplementation(async fn => {
      call += 1
      const result = await fn()
      return { result, durationMs: call === 1 ? 11 : 22 }
    })
  })

  describe('prepare', () => {
    it('Given a compiling class and per-test coverage, When prepare runs, Then the hooks fire in order and the baseline carries per-test fidelity and bracketed cost', async () => {
      // Arrange
      const { hooks, calls } = recordingHooks()

      // Act
      const result = await sut.prepare(
        mockOriginal,
        ['TestClassTest'],
        RESOLUTIONS,
        hooks
      )

      // Assert
      expect(calls).toEqual(['onVerifying', 'onVerified', 'onBaselineStarting'])
      expect(deployer.deploy).toHaveBeenCalledExactlyOnceWith(mockOriginal)
      expect(settings.isAggregateCoverageOnly).toHaveBeenCalled()
      expect(runner.getTestMethodsPerLines).toHaveBeenCalledWith(
        ['TestClassTest'],
        expect.any(PerTestCoverageStrategy)
      )
      expect(result).toEqual({
        ...baselineTestResult,
        fidelity: 'per-test',
        cost: { applyMs: 11, runMs: 22 },
      })
    })

    it('Given a resolved class Id, When prepare runs, Then the coverage strategy is built from that Id and not from any name', async () => {
      // Arrange — Body and the perimeter entry are name-shaped so a mutant
      // that threads a name into the strategy instead of the Id is caught.
      const { hooks } = recordingHooks()
      const resolvedClass: ApexClass = {
        Id: TARGET_CLASS_ID,
        Body: 'class MutationTest {}',
        ApiVersion: CLASS_API_VERSION,
      }

      // Act
      await sut.prepare(resolvedClass, ['MutationTestTest'], RESOLUTIONS, hooks)

      // Assert — pinned through the public surface rather than reaching
      // into the private targetClassId field: a coverage row carrying the
      // resolved class's Id joins, one carrying the name-shaped foreign Id
      // ('MutationTestTest' itself, the perimeter entry) does not.
      const strategyArg = runner.getTestMethodsPerLines.mock.calls[0][1]
      expect(strategyArg).toBeInstanceOf(PerTestCoverageStrategy)
      const strategy = strategyArg as PerTestCoverageStrategy
      const matchingResult = {
        tests: [
          {
            classId: FOREIGN_CLASS_ID,
            methodName: 'testMethodA',
            coverage: [
              {
                classId: TARGET_CLASS_ID,
                testMethodName: 'testMethodA',
                detail: { coveredLines: [1] },
              },
            ],
          },
        ],
      } as unknown as ApexTestRunResult
      expect(strategy.getTestMethodsPerLine(matchingResult).size).toBe(1)

      const nonMatchingResult = {
        tests: [
          {
            classId: FOREIGN_CLASS_ID,
            methodName: 'testMethodA',
            coverage: [
              {
                classId: 'MutationTestTest',
                testMethodName: 'testMethodA',
                detail: { coveredLines: [1] },
              },
            ],
          },
        ],
      } as unknown as ApexTestRunResult
      expect(strategy.getTestMethodsPerLine(nonMatchingResult).size).toBe(0)
    })

    it('Given the org settings enable aggregate coverage only, When prepare runs, Then the baseline carries aggregate fidelity', async () => {
      // Arrange
      settings.isAggregateCoverageOnly.mockResolvedValue(true)
      const { hooks } = recordingHooks()

      // Act
      const result = await sut.prepare(
        mockOriginal,
        ['TestClassTest'],
        RESOLUTIONS,
        hooks
      )

      // Assert
      expect(runner.getTestMethodsPerLines).toHaveBeenCalledWith(
        ['TestClassTest'],
        expect.any(AggregateCoverageStrategy)
      )
      expect(result.fidelity).toBe('aggregate')
    })

    it('Given the compile deploy rejects with an Error, When prepare runs, Then it throws CompilationCheckFailedError carrying that error and never proceeds to the baseline', async () => {
      // Arrange
      const reason = new Error('compile boom')
      deployer.deploy.mockRejectedValue(reason)
      const { hooks } = recordingHooks()

      // Act & Assert
      const caught = await sut
        .prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
        .catch((error: unknown) => error)
      expect(caught).toBeInstanceOf(CompilationCheckFailedError)
      expect((caught as CompilationCheckFailedError).reason).toBe(reason)
      expect(hooks.onVerified).not.toHaveBeenCalled()
      expect(runner.getTestMethodsPerLines).not.toHaveBeenCalled()
    })

    it('Given the compile deploy rejects with a non-Error value, When prepare runs, Then the wrapped reason message is String(the thrown value)', async () => {
      // Arrange
      deployer.deploy.mockRejectedValue('plain string compile failure')
      const { hooks } = recordingHooks()

      // Act & Assert
      const caught = await sut
        .prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
        .catch((error: unknown) => error)
      expect(caught).toBeInstanceOf(CompilationCheckFailedError)
      expect((caught as CompilationCheckFailedError).reason.message).toBe(
        'plain string compile failure'
      )
    })

    it('Given a compile deploy still in flight, When prepare runs, Then the coverage setting is already being read', async () => {
      // Arrange
      let settleDeploy: (value: unknown) => void = () => undefined
      deployer.deploy.mockReturnValue(
        new Promise(resolve => {
          settleDeploy = resolve
        })
      )
      const { hooks } = recordingHooks()

      // Act
      const preparing = sut.prepare(
        mockOriginal,
        ['TestClassTest'],
        RESOLUTIONS,
        hooks
      )
      await Promise.resolve()

      // Assert
      expect(settings.isAggregateCoverageOnly).toHaveBeenCalledOnce()
      expect(hooks.onVerified).not.toHaveBeenCalled()
      settleDeploy({})
      await preparing
    })

    it('Given both the compile deploy and the coverage setting read reject, When prepare runs, Then the compile failure is the one reported and the setting read is not left unhandled', async () => {
      // Arrange — the setting read is never awaited on this path; left
      // without a handler it would surface as a Node `unhandledRejection`,
      // which only a process-wide listener can see — and only for a promise
      // nobody else observes: a vi.fn follows the promise it returns, which
      // is a handler of its own, so the setting read is a plain function here.
      const unhandled: unknown[] = []
      const onUnhandledRejection = (reason: unknown): void => {
        unhandled.push(reason)
      }
      process.on('unhandledRejection', onUnhandledRejection)
      const reason = new Error('compile boom')
      deployer.deploy.mockRejectedValue(reason)
      const failingSettingsSut = new OrgMutationTestBed(
        runner as unknown as ApexTestRunner,
        {
          isAggregateCoverageOnly: () =>
            Promise.reject(new Error('settings boom')),
        } as unknown as ApexSettingsRepository,
        deployer as unknown as ApexClassDeployer
      )
      const { hooks } = recordingHooks()

      try {
        // Act
        const caught = await failingSettingsSut
          .prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
          .catch((error: unknown) => error)
        await new Promise(resolve => setImmediate(resolve))

        // Assert
        expect(caught).toBeInstanceOf(CompilationCheckFailedError)
        expect((caught as CompilationCheckFailedError).reason).toBe(reason)
        expect(unhandled).toEqual([])
      } finally {
        process.off('unhandledRejection', onUnhandledRejection)
      }
    })

    it('Given a compiling class and a coverage setting read that rejects, When prepare runs, Then that rejection propagates once the compile check is announced done', async () => {
      // Arrange
      settings.isAggregateCoverageOnly.mockRejectedValue(
        new Error('settings boom')
      )
      const { hooks, calls } = recordingHooks()

      // Act & Assert
      await expect(
        sut.prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
      ).rejects.toThrow('settings boom')
      expect(calls).toEqual(['onVerifying', 'onVerified'])
      expect(runner.getTestMethodsPerLines).not.toHaveBeenCalled()
    })
  })

  describe('evaluate', () => {
    it('Given the mutant deploy rejects with DeploymentFailedError, When evaluate runs, Then it resolves to a not-compilable verdict without running tests', async () => {
      // Arrange
      const { hooks } = recordingHooks()
      await sut.prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
      const deployError = new DeploymentFailedError(
        'Deployment failed:\n[classes/Mutation.cls:10:9] Expression cannot be a statement.'
      )
      deployer.deploy.mockRejectedValueOnce(deployError)

      // Act
      const result = await sut.evaluate('mutated body', new Set(['a.b']))

      // Assert
      expect(result).toEqual({
        kind: 'not-compilable',
        detail:
          'Deployment failed:\n[classes/Mutation.cls:10:9] Expression cannot be a statement.',
      })
      expect(runner.runTestMethods).not.toHaveBeenCalled()
    })

    it('Given the mutant deploy rejects with a PollTimeoutError, When evaluate runs, Then the error is rethrown by identity', async () => {
      // Arrange
      const { hooks } = recordingHooks()
      await sut.prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
      const timeoutError = new PollTimeoutError('req-1', 'Queued')
      deployer.deploy.mockRejectedValueOnce(timeoutError)

      // Act & Assert
      await expect(sut.evaluate('mutated body', new Set(['a.b']))).rejects.toBe(
        timeoutError
      )
    })

    it('Given the mutant deploy rejects with a plain Error, When evaluate runs, Then the error is rethrown by identity', async () => {
      // Arrange
      const { hooks } = recordingHooks()
      await sut.prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
      const runtimeError = new Error('network down')
      deployer.deploy.mockRejectedValueOnce(runtimeError)

      // Act & Assert
      await expect(sut.evaluate('mutated body', new Set(['a.b']))).rejects.toBe(
        runtimeError
      )
    })

    it('Given the test run rejects, When evaluate runs, Then the error is rethrown by identity and never classified as not-compilable', async () => {
      // Arrange — a DeploymentFailedError is used here even though the test
      // runner never really raises one: it is the one error type the catch
      // arm would misclassify as not-compilable if the try block widened to
      // cover the test run too, so it is what actually kills that mutant. A
      // plain Error would pass unchanged either way and prove nothing about
      // the try block's scope.
      const { hooks } = recordingHooks()
      await sut.prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
      const testRunError = new DeploymentFailedError('Deployment failed:\nboom')
      runner.runTestMethods.mockRejectedValueOnce(testRunError)

      // Act
      const result = await sut
        .evaluate('mutated body', new Set(['a.b']))
        .catch((error: unknown) => error)

      // Assert
      expect(result).toBe(testRunError)
    })

    it('Given an original carrying its namespace, When evaluate runs, Then the mutant is deployed as that same class with only its body replaced', async () => {
      // Arrange — the namespace is what the deployer picks its route on.
      const { hooks } = recordingHooks()
      const namespaced: ApexClass = {
        Id: TARGET_CLASS_ID,
        Body: 'class Original {}',
        ApiVersion: CLASS_API_VERSION,
        NamespacePrefix: 'acme',
      }
      await sut.prepare(namespaced, ['TestClassTest'], RESOLUTIONS, hooks)

      // Act
      await sut.evaluate('mutated body', new Set(['a.b']))

      // Assert
      expect(deployer.deploy).toHaveBeenLastCalledWith({
        Id: TARGET_CLASS_ID,
        Body: 'mutated body',
        ApiVersion: CLASS_API_VERSION,
        NamespacePrefix: 'acme',
      })
    })

    it('Given a prepared run, When evaluate runs, Then the runner receives the run resolutions', async () => {
      // Arrange
      const { hooks } = recordingHooks()
      await sut.prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
      const tests = new Set(['a.b'])

      // Act
      await sut.evaluate('mutated body', tests)

      // Assert
      expect(runner.runTestMethods).toHaveBeenCalledWith(tests, RESOLUTIONS)
      expect(runner.runTestMethods.mock.calls[0][1]).toBe(RESOLUTIONS)
    })

    it('Given the runner rejects with an unresolved class, When evaluate runs, Then the same instance is rethrown', async () => {
      // Arrange
      const { hooks } = recordingHooks()
      await sut.prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
      const unresolved = new UnresolvedTestClassError('01pX')
      runner.runTestMethods.mockRejectedValueOnce(unresolved)

      // Act
      const result = await sut
        .evaluate('mutated body', new Set(['a.b']))
        .catch((error: unknown) => error)

      // Assert
      expect(result).toBe(unresolved)
    })

    it('Given the mutant compiles and the tests run, When evaluate runs, Then it resolves to an executed verdict and deploys the mutated body under the original id', async () => {
      // Arrange
      const { hooks } = recordingHooks()
      await sut.prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
      const testResult = { outcome: 'Failed', tests: [] }
      runner.runTestMethods.mockResolvedValueOnce(testResult)

      // Act
      const result = await sut.evaluate('mutated body', new Set(['a.b']))

      // Assert
      expect(result).toEqual({ kind: 'executed', result: testResult })
      expect(deployer.deploy).toHaveBeenLastCalledWith({
        Id: mockOriginal.Id,
        Body: 'mutated body',
        ApiVersion: CLASS_API_VERSION,
      })
    })
  })

  describe('restore', () => {
    it.each(['run-tests', 'skip-tests'] as const)(
      'Given prepare already ran, When restore is called with the %s policy, Then the original class is deployed back naming that policy',
      async policy => {
        // Arrange — naming a policy is what keeps the restore off the direct
        // compile and on a container route
        const { hooks } = recordingHooks()
        await sut.prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
        deployer.deploy.mockClear()

        // Act
        await sut.restore(policy)

        // Assert
        expect(deployer.deploy).toHaveBeenCalledExactlyOnceWith(
          mockOriginal,
          policy
        )
      }
    )

    it('Given a restore the org refuses, When restore is called, Then that failure propagates untouched', async () => {
      // Arrange
      const { hooks } = recordingHooks()
      await sut.prepare(mockOriginal, ['TestClassTest'], RESOLUTIONS, hooks)
      const failure = new Error('container boom')
      deployer.deploy.mockRejectedValueOnce(failure)

      // Act & Assert
      await expect(sut.restore('run-tests')).rejects.toBe(failure)
    })

    it('Given prepare has not run, When evaluate is called, Then it rejects rather than deploying', async () => {
      // Arrange & Act
      const result = sut.evaluate('mutated body', new Set(['a.b']))

      // Assert
      await expect(result).rejects.toBeInstanceOf(Error)
      await expect(result).rejects.toThrow(
        'prepare() must run before evaluate() or restore()'
      )
      expect(deployer.deploy).not.toHaveBeenCalled()
    })

    it('Given prepare has not run, When restore is called, Then it rejects rather than deploying', async () => {
      // Arrange & Act & Assert
      await expect(sut.restore('run-tests')).rejects.toThrow(
        'prepare() must run before evaluate() or restore()'
      )
      expect(deployer.deploy).not.toHaveBeenCalled()
    })
  })
})
