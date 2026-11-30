import type { RestorePolicy } from '../../port/mutationTestBed.js'
import type { ApexClass } from '../../type/ApexClass.js'
import type { ApexClassCompiler } from './apexClassCompiler.js'
import {
  type ApexClassRepository,
  DeploymentFailedError,
  type DeploySubmission,
} from './apexClassRepository.js'
import { isOwnNamespace } from './orgTypeNames.js'

// What a deploy asks for: the class to save and, for the restore that ends a
// run, the test policy that restore names.
export interface DeployRequest {
  apexClass: ApexClass
  restorePolicy?: RestorePolicy
}

// Either the class is saved, or the org cannot be reached this way at all —
// a fact about the org, not about the class. A refusal to compile is not an
// outcome of a route: it is thrown, as the answer about that body, and so is
// any failure of a deploy the org has already taken.
export type RouteOutcome =
  | { kind: 'deployed' }
  | { kind: 'unavailable'; reason: Error }

// The notice a route is given up with.
type RouteFallbackNotice =
  | 'direct-compile-fallback'
  | 'composite-deploy-fallback'

// A way of saving a class that an org may not offer.
export interface DeployRoute {
  readonly fallbackNotice: RouteFallbackNotice
  carries(request: DeployRequest): boolean
  attempt(request: DeployRequest): Promise<RouteOutcome>
}

// The way every org offers: nothing comes after it, so it has no outcome to
// report — it deploys or it throws.
export interface LastResortRoute {
  deploy(request: DeployRequest): Promise<void>
}

const DEPLOYED: RouteOutcome = { kind: 'deployed' }

const toError = (value: unknown): Error =>
  value instanceof Error ? value : new Error(String(value))

const unavailable = (failure: unknown): RouteOutcome => ({
  kind: 'unavailable',
  reason: toError(failure),
})

// One synchronous call that compiles and saves the body.
export class DirectCompileRoute implements DeployRoute {
  public readonly fallbackNotice = 'direct-compile-fallback'

  constructor(
    private readonly compiler: ApexClassCompiler,
    private readonly orgNamespace: string | null
  ) {}

  // A direct compile names its class by the source alone, and the org
  // resolves that name in its own namespace. A class another namespace owns
  // would be compiled as a new class of the org's namespace instead of
  // replacing the one under mutation, so it only ever goes by its Id. And it
  // has no place for a test policy, so the restore is not its to carry.
  public carries({ apexClass, restorePolicy }: DeployRequest): boolean {
    return (
      restorePolicy === undefined &&
      isOwnNamespace(apexClass.NamespacePrefix ?? null, this.orgNamespace)
    )
  }

  public async attempt({ apexClass }: DeployRequest): Promise<RouteOutcome> {
    try {
      await this.compiler.compile(apexClass.Body)
      return DEPLOYED
    } catch (failure: unknown) {
      // A refusal to compile is the answer about this body, and any other
      // route would give the same one.
      if (failure instanceof DeploymentFailedError) {
        throw failure
      }
      return unavailable(failure)
    }
  }
}

// A container deploy whose three records are submitted in one request.
export class CompositeContainerRoute implements DeployRoute {
  public readonly fallbackNotice = 'composite-deploy-fallback'

  constructor(private readonly repository: ApexClassRepository) {}

  public carries(_request: DeployRequest): boolean {
    return true
  }

  // Only the submission can make the route unavailable: it is all or none,
  // so a submission that did not go through left nothing behind. Once the
  // org has taken the deploy, its failure is the deploy's own — another
  // route would only deploy the same class again.
  public async attempt({
    apexClass,
    restorePolicy,
  }: DeployRequest): Promise<RouteOutcome> {
    const submission = await this.submit(apexClass, restorePolicy)
    if (submission instanceof Error) {
      return unavailable(submission)
    }
    await this.repository.completeDeploy(submission)
    return DEPLOYED
  }

  private submit(
    apexClass: ApexClass,
    restorePolicy: RestorePolicy | undefined
  ): Promise<DeploySubmission | Error> {
    return this.repository
      .submitInOneRequest(apexClass, restorePolicy)
      .catch(toError)
  }
}

// The container deploy every org offers: one request per record.
export class ContainerRoute implements LastResortRoute {
  constructor(private readonly repository: ApexClassRepository) {}

  public async deploy({
    apexClass,
    restorePolicy,
  }: DeployRequest): Promise<void> {
    await this.repository.update(apexClass, restorePolicy)
  }
}
