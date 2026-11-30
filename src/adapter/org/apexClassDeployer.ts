import type { RestorePolicy } from '../../port/mutationTestBed.js'
import type { ApexClass } from '../../type/ApexClass.js'
import type {
  DeployRequest,
  DeployRoute,
  LastResortRoute,
} from './deployRoutes.js'

type OnFallback = (notice: DeployRoute['fallbackNotice'], reason: Error) => void

// Saves a class body on the org by the first route that can: the preferred
// routes in the order given — fastest first — then the one every org offers.
// A route stops the chain by deploying the class or by throwing (a refusal to
// compile is the answer about that body, whichever route asked); only a route
// the org cannot serve hands the deploy to the next one.
export class ApexClassDeployer {
  // Mutable instance state, deliberately: createOrgEngine builds one deployer
  // per command invocation, so this memory is session-scoped. A route the org
  // cannot serve (a backend without the Apex SOAP API or the composite
  // resource) will not start to mid-run, so it costs one wasted call per run
  // rather than one per mutant.
  private readonly givenUp = new Set<DeployRoute>()

  constructor(
    private readonly preferred: readonly DeployRoute[],
    private readonly lastResort: LastResortRoute,
    private readonly onFallback: OnFallback
  ) {}

  // Rejects with a DeploymentFailedError when the org refuses to compile the
  // body, whichever route carried it. A restore names its test policy; a
  // deploy that names none leaves it to the route.
  public async deploy(
    apexClass: ApexClass,
    restorePolicy?: RestorePolicy
  ): Promise<void> {
    const request = { apexClass, restorePolicy }
    await this.deployThrough(this.candidates(request), request)
  }

  private candidates(request: DeployRequest): DeployRoute[] {
    return this.preferred.filter(
      route => !this.givenUp.has(route) && route.carries(request)
    )
  }

  private async deployThrough(
    candidates: readonly DeployRoute[],
    request: DeployRequest
  ): Promise<void> {
    const [route, ...others] = candidates
    if (route === undefined) {
      await this.lastResort.deploy(request)
      return
    }
    const outcome = await route.attempt(request)
    if (outcome.kind === 'unavailable') {
      await this.fallBack(route, outcome.reason, others, request)
    }
  }

  // The next route is engaged before the reason is reported: the report is
  // the caller's own callback, and one that throws must not stop the class
  // from being deployed. The handler attached here only keeps that deploy's
  // rejection from going unhandled in that case — the `await` below still
  // rejects with it whenever the report does not throw.
  private async fallBack(
    route: DeployRoute,
    reason: Error,
    others: readonly DeployRoute[],
    request: DeployRequest
  ): Promise<void> {
    this.givenUp.add(route)
    const deploying = this.deployThrough(others, request)
    deploying.catch(() => undefined)
    this.onFallback(route.fallbackNotice, reason)
    await deploying
  }
}
