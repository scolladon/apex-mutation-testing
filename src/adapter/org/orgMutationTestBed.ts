import {
  type Baseline,
  CompilationCheckFailedError,
  type MutantVerdict,
  type MutationTestBed,
  type PrepareHooks,
  type RestorePolicy,
} from '../../port/mutationTestBed.js'
import {
  AggregateCoverageStrategy,
  PerTestCoverageStrategy,
} from '../../service/coverageStrategy.js'
import { timeExecution } from '../../service/timeUtils.js'
import type { ApexClass } from '../../type/ApexClass.js'
import type { TestClassResolutions } from '../../type/TestClassResolution.js'
import type { TestMethodId } from '../../type/TestMethodId.js'
import type { ApexClassDeployer } from './apexClassDeployer.js'
import { DeploymentFailedError } from './apexClassRepository.js'
import { ApexSettingsRepository } from './apexSettingsRepository.js'
import { ApexTestRunner } from './apexTestRunner.js'

interface PreparedRun {
  original: ApexClass
  resolutions: TestClassResolutions
}

export class OrgMutationTestBed implements MutationTestBed {
  private prepared: PreparedRun | undefined

  constructor(
    private readonly runner: ApexTestRunner,
    private readonly settings: ApexSettingsRepository,
    // Carries every deploy of the run: the compile check, each mutant, and
    // the restore — which names its test policy, and so only ever takes a
    // container route.
    private readonly deployer: ApexClassDeployer
  ) {}

  public async prepare(
    original: ApexClass,
    perimeter: string[],
    resolutions: TestClassResolutions,
    hooks: PrepareHooks
  ): Promise<Baseline> {
    this.prepared = { original, resolutions }
    hooks.onVerifying()
    // Independent of the compile check, so it is read while that deploy runs
    // instead of adding a round-trip after it. Awaited below, where its
    // rejection propagates; the handler here only keeps that rejection from
    // being reported unhandled when the deploy fails first and wins.
    const aggregateCoverageOnly = this.settings.isAggregateCoverageOnly()
    aggregateCoverageOnly.catch(() => undefined)
    let applyMs: number
    try {
      applyMs = (await timeExecution(() => this.deployer.deploy(original)))
        .durationMs
    } catch (error: unknown) {
      throw new CompilationCheckFailedError(
        error instanceof Error ? error : new Error(String(error))
      )
    }
    hooks.onVerified()

    const strategy = (await aggregateCoverageOnly)
      ? new AggregateCoverageStrategy(original.Id)
      : new PerTestCoverageStrategy(original.Id)

    hooks.onBaselineStarting()
    const { result, durationMs: runMs } = await timeExecution(() =>
      this.runner.getTestMethodsPerLines(perimeter, strategy)
    )
    return { ...result, fidelity: strategy.fidelity, cost: { applyMs, runMs } }
  }

  public async evaluate(
    mutatedBody: string,
    tests: ReadonlySet<TestMethodId>
  ): Promise<MutantVerdict> {
    const { original, resolutions } = this.requirePrepared()
    try {
      await this.deployer.deploy({
        ...original,
        Body: mutatedBody,
      })
    } catch (error: unknown) {
      // DeploymentFailedError — a compile error, whichever route deployed the
      // body — is matched by type rather than message text, because Salesforce
      // localises platform API error text to the org user's language: a
      // message match observed on an English-locale org would silently stop
      // matching on any other.
      if (error instanceof DeploymentFailedError) {
        return { kind: 'not-compilable', detail: error.message }
      }
      throw error
    }
    return {
      kind: 'executed',
      result: await this.runner.runTestMethods(tests, resolutions),
    }
  }

  public async restore(policy: RestorePolicy): Promise<void> {
    await this.deployer.deploy(this.requirePrepared().original, policy)
  }

  private requirePrepared(): PreparedRun {
    if (!this.prepared) {
      throw new Error(
        'OrgMutationTestBed: prepare() must run before evaluate() or restore()'
      )
    }
    return this.prepared
  }
}
