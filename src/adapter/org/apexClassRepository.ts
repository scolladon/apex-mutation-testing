import { Connection } from '@salesforce/core'
import { mapLimit } from 'async'
import { type RestorePolicy, RUN_TESTS } from '../../port/mutationTestBed.js'
import { ApexClass } from '../../type/ApexClass.js'
import { bareApexClassName } from '../../type/ApexClassName.js'
import { ApexClassIdentity } from './ApexClassIdentity.js'
import type { ApexClassCandidate } from './apexClassMutability.js'
import { MetadataComponentDependency } from './MetadataComponentDependency.js'
import { chunk } from './queryChunking.js'
import { assertSoqlLiteralSafe } from './soqlLiteral.js'

const DEFAULT_POLL_INITIAL_INTERVAL_MS = 100
const DEFAULT_POLL_MAX_INTERVAL_MS = 2000
const DEFAULT_POLL_TIMEOUT_MS = 5 * 60 * 1000 // 5 minutes
const POLL_BACKOFF_FACTOR = 1.5
const TERMINAL_STATES = new Set([
  'Completed',
  'Failed',
  'Error',
  'Aborted',
]) as ReadonlySet<string>

// SOQL caps statement length, so a large perimeter must be queried in
// batches.
const IDENTITY_QUERY_CHUNK_SIZE = 200

// Bounds the fan-out of concurrent identity queries: chunk count is
// user-controlled (one chunk per 200 perimeter classes), so an unbounded
// Promise.all would let the perimeter size dictate concurrent Tooling API
// load. Matches the bounded idiom in sObjectDescribeRepository.ts.
const MAX_CONCURRENT_IDENTITY_QUERIES = 25

// A named projection is load-bearing here (RefMetadataComponentNamespace is
// consumed downstream), and naming it also avoids the describe round-trip an
// unprojected find resolves through — see readBodyCandidates below for the
// other query this repository projects for the same reason.
const DEPENDENCY_PROJECTION = [
  'Id',
  'RefMetadataComponentType',
  'RefMetadataComponentName',
  'RefMetadataComponentNamespace',
]

const BODY_CANDIDATE_PROJECTION = [
  'Id',
  'Body',
  'NamespacePrefix',
  'ManageableState',
  'ApiVersion',
]

// A deploy submitted in one composite request: its three records cost one
// round-trip instead of three and are created all or none.
const CONTAINER_REFERENCE = 'container'
const MEMBER_REFERENCE = 'member'
const REQUEST_REFERENCE = 'request'
const CONTAINER_ID_REFERENCE = `@{${CONTAINER_REFERENCE}.id}`
// What the org answers for every step other than the one it refused.
const PROCESSING_HALTED = 'PROCESSING_HALTED'

interface CompositeError {
  errorCode: string
  message: string
}

interface CompositeSubresponse {
  referenceId: string
  // The created record on success, the list of errors on refusal.
  body: { id?: string } | CompositeError[]
}

interface CompositeResult {
  compositeResponse: CompositeSubresponse[]
}

// The org refused one step of a deploy submission. Carries that step's own
// code and message, as the single-record create rejects with.
class DeploySubmissionRefusedError extends Error {
  constructor(
    public readonly errorCode: string,
    message: string
  ) {
    super(message)
    this.name = 'DeploySubmissionRefusedError'
  }
}

const createRecord = (
  toolingPath: string,
  sObjectType: string,
  referenceId: string,
  body: Record<string, unknown>
) => ({
  method: 'POST',
  url: `${toolingPath}/sobjects/${sObjectType}`,
  referenceId,
  body,
})

// The three records of one deploy, the member and the request pointing at the
// container created just before them in the same request.
const deploySubmission = (
  toolingPath: string,
  apexClass: ApexClass,
  testPolicy: RestorePolicy
) => [
  createRecord(toolingPath, 'MetadataContainer', CONTAINER_REFERENCE, {
    Name: `MutationTest_${Date.now()}`,
  }),
  createRecord(toolingPath, 'ApexClassMember', MEMBER_REFERENCE, {
    MetadataContainerId: CONTAINER_ID_REFERENCE,
    ContentEntityId: apexClass.Id,
    Body: apexClass.Body,
  }),
  createRecord(toolingPath, 'ContainerAsyncRequest', REQUEST_REFERENCE, {
    IsCheckOnly: false,
    MetadataContainerId: CONTAINER_ID_REFERENCE,
    IsRunTests: testPolicy === RUN_TESTS,
  }),
]

// A deploy the org has accepted and not yet completed.
export interface DeploySubmission {
  containerId: string
  requestId: string
}

export interface ApexClassBodyCandidate extends ApexClassCandidate {
  Id: string
  Body: string
  ApiVersion: number
}

interface PollOptions {
  initialIntervalMs?: number
  maxIntervalMs?: number
  timeoutMs?: number
}

export class PollTimeoutError extends Error {
  constructor(
    public readonly requestId: string,
    public readonly lastState: string
  ) {
    super(
      `Tooling API ContainerAsyncRequest ${requestId} did not reach a terminal state within the poll timeout (last state: ${lastState})`
    )
    this.name = 'PollTimeoutError'
  }
}

// Distinguishes a plugin-authored deploy failure from an org-thrown error
// structurally, so callers never have to match on this message's text (which
// is never localised, but is not a reliable discriminator either).
export class DeploymentFailedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DeploymentFailedError'
  }
}

export class ApexClassRepository {
  constructor(
    protected readonly connection: Connection,
    private readonly pollOptions: PollOptions = {}
  ) {
    // Validate poll configuration eagerly so misconfiguration fails fast
    // at construction rather than mid-deploy with non-deterministic behaviour.
    // The `!== undefined` halves below are required by the type system, not by
    // the logic: `undefined < 0` and `undefined === 0` are both false, so
    // dropping them would not change behaviour for an unset option.
    const { initialIntervalMs, maxIntervalMs, timeoutMs } = pollOptions
    // Stryker disable next-line ConditionalExpression: type narrowing only.
    if (initialIntervalMs !== undefined && initialIntervalMs < 0) {
      throw new Error(
        `pollOptions.initialIntervalMs must be >= 0 (got ${initialIntervalMs})`
      )
    }
    // Stryker disable next-line ConditionalExpression: type narrowing only.
    if (maxIntervalMs !== undefined && maxIntervalMs < 0) {
      throw new Error(
        `pollOptions.maxIntervalMs must be >= 0 (got ${maxIntervalMs})`
      )
    }
    // timeoutMs <= 0 allowed only for test harnesses that want an instant
    // timeout; reject 0 which is the racy value (deadline == now).
    // Stryker disable next-line ConditionalExpression: type narrowing only.
    if (timeoutMs !== undefined && timeoutMs === 0) {
      throw new Error(
        `pollOptions.timeoutMs must be non-zero (0 is racy); use a negative value for immediate timeout or a positive value for a real budget`
      )
    }
  }

  // The candidate rows of one bare class name, across every namespace, with
  // the fields a mutation run needs once a candidate is selected.
  // No namespace or ManageableState predicate: either filter would make a
  // managed class and a genuinely absent class both come back as zero rows,
  // collapsing the very distinction a discriminated verdict exists to
  // preserve. Classification happens in memory, over every row returned.
  // A managed row's Body reads back as the literal string "(hidden)", but
  // that hazard cannot reach the parser here: the row count is bounded to one
  // per namespace and an `installed` row is excluded by state before any body
  // is used.
  // Guards the sink rather than trusting a caller's name to always be
  // truthy: jsforce drops a predicate whose value is undefined, which would
  // turn this into an unfiltered org-wide read — the first mutable row of
  // the whole org, handed back (body included) as if it were the requested
  // class.
  public async readBodyCandidates(
    name: string
  ): Promise<ApexClassBodyCandidate[]> {
    if (!name) {
      return []
    }
    return (await this.connection.tooling
      .sobject('ApexClass')
      .find({ Name: assertSoqlLiteralSafe(name) }, BODY_CANDIDATE_PROJECTION)
      .execute()) as unknown as ApexClassBodyCandidate[]
  }

  // No namespace pin here, matching readBodyCandidates above,
  // and no `ManageableState` predicate either: either filter would make a
  // managed class and a nonexistent class both come back as zero rows,
  // destroying the not-found / not-accessible distinction this query exists
  // to preserve.
  // `ApexClass.Name` is always bare on the org, so every spelling is
  // bare-ified before the query; deduped afterwards since `-t Foo -t
  // mockery.Foo` is a legal perimeter that maps to one bare SOQL term.
  public async readIdentities(
    spellings: string[]
  ): Promise<ApexClassIdentity[]> {
    const chunks = chunk(
      [...new Set(spellings.map(bareApexClassName))],
      IDENTITY_QUERY_CHUNK_SIZE
    )
    const rows = await mapLimit(
      chunks,
      MAX_CONCURRENT_IDENTITY_QUERIES,
      async (chunkNames: string[]) => this.queryIdentities(chunkNames)
    )
    return rows.flat()
  }

  // Guards the sink rather than trusting `chunk`'s emptiness semantics: an
  // empty `$in` makes jsforce drop the whole WHERE clause, turning this into
  // an unfiltered org-wide read that would classify every perimeter entry as
  // accessible.
  private async queryIdentities(names: string[]): Promise<ApexClassIdentity[]> {
    if (names.length === 0) {
      return []
    }
    return (await this.connection.tooling
      .sobject('ApexClass')
      .find({ Name: { $in: names.map(name => assertSoqlLiteralSafe(name)) } }, [
        'Id',
        'Name',
        'NamespacePrefix',
        'ManageableState',
      ])
      .execute()) as unknown as ApexClassIdentity[]
  }

  // The only unguarded sink in this file until now: jsforce drops a
  // predicate whose value is `undefined`, which would turn this into an
  // unfiltered org-wide read, matching the guard style the sibling ApexClass
  // and EntityDefinition queries already carry against their own empty-`$in`
  // hazard.
  public async getApexClassDependencies(
    classId: string
  ): Promise<MetadataComponentDependency[]> {
    if (!classId) {
      return []
    }
    return (await this.connection.tooling
      .sobject('MetadataComponentDependency')
      .find({ MetadataComponentId: classId }, DEPENDENCY_PROJECTION)
      .execute()) as MetadataComponentDependency[]
  }

  // Deploys ask the org to run the class's tests, which is what leaves the
  // org's stored coverage matching the body just deployed. Callers that are
  // abandoning a run pass SKIP_TESTS: the org is then often out of test quota,
  // which makes a test-running deploy the request most likely to be refused,
  // and a restore that is refused is one that leaves a mutant behind.
  public async update(
    apexClass: ApexClass,
    testPolicy: RestorePolicy = RUN_TESTS
  ) {
    return this.deployToContainer(apexClass, testPolicy)
  }

  // The container → member → request → poll → cleanup cycle a single class
  // deploy runs to verify compilation and pick up its coverage.
  private async deployToContainer(
    apexClass: ApexClass,
    testPolicy: RestorePolicy
  ) {
    const containerId = await this.createContainer()
    try {
      await this.addMembers(containerId, apexClass)
      const requestId = await this.createDeployRequest(containerId, testPolicy)
      return await this.awaitSuccessfulDeploy(requestId)
    } finally {
      // Fire-and-forget cleanup: awaiting this would add a full Tooling API
      // round-trip to every deploy (500 extra calls on a 500-mutant run).
      // If the delete fails, Salesforce reaps the MetadataContainer after 24h.
      this.deleteContainer(containerId)
    }
  }

  // Container, member and deploy request in one composite round-trip, all or
  // none: a refused step rolls the others back, so nothing is left to clean.
  // It only submits — completeDeploy waits for the outcome — so a caller can
  // tell a submission that did not go through, which says nothing about the
  // class, from a deploy the org has taken and then failed.
  public async submitInOneRequest(
    apexClass: ApexClass,
    testPolicy: RestorePolicy = RUN_TESTS
  ): Promise<DeploySubmission> {
    const toolingPath = `/services/data/v${this.connection.getApiVersion()}/tooling`
    const { compositeResponse } =
      await this.connection.tooling.request<CompositeResult>({
        method: 'POST',
        url: `${toolingPath}/composite`,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          allOrNone: true,
          compositeRequest: deploySubmission(
            toolingPath,
            apexClass,
            testPolicy
          ),
        }),
      })
    this.assertSubmissionAccepted(compositeResponse)
    return this.submissionOf(compositeResponse)
  }

  // Waits for a submitted deploy and releases its container whatever the
  // outcome, as the three-request deploy does.
  public async completeDeploy({ containerId, requestId }: DeploySubmission) {
    try {
      return await this.awaitSuccessfulDeploy(requestId)
    } finally {
      this.deleteContainer(containerId)
    }
  }

  // Only the refused step says why: every other one reports
  // PROCESSING_HALTED, which is the rollback, not the cause.
  private assertSubmissionAccepted(responses: CompositeSubresponse[]): void {
    const cause = responses
      .flatMap(({ body }) => (Array.isArray(body) ? body : []))
      .find(error => error.errorCode !== PROCESSING_HALTED)
    if (cause) {
      throw new DeploySubmissionRefusedError(cause.errorCode, cause.message)
    }
  }

  private submissionOf(responses: CompositeSubresponse[]): DeploySubmission {
    return {
      containerId: this.createdId(
        responses,
        CONTAINER_REFERENCE,
        'MetadataContainer'
      ),
      requestId: this.createdId(
        responses,
        REQUEST_REFERENCE,
        'ContainerAsyncRequest'
      ),
    }
  }

  private createdId(
    responses: CompositeSubresponse[],
    referenceId: string,
    sObjectType: string
  ): string {
    const body = responses.find(
      response => response.referenceId === referenceId
    )?.body
    const id = Array.isArray(body) ? undefined : body?.id
    if (!id) {
      throw new Error(`${sObjectType} did not return an ID`)
    }
    return id
  }

  private async createContainer(): Promise<string> {
    const container = await this.connection.tooling
      .sobject('MetadataContainer')
      .create({
        Name: `MutationTest_${Date.now()}`,
      })

    if (!container.id) {
      throw new Error('MetadataContainer did not return an ID')
    }
    return container.id
  }

  private async addMembers(
    containerId: string,
    apexClass: ApexClass
  ): Promise<void> {
    await this.connection.tooling.sobject('ApexClassMember').create({
      MetadataContainerId: containerId,
      ContentEntityId: apexClass.Id,
      Body: apexClass.Body,
    })
  }

  private async createDeployRequest(
    containerId: string,
    testPolicy: RestorePolicy
  ): Promise<string> {
    const asyncRequest = await this.connection.tooling
      .sobject('ContainerAsyncRequest')
      .create({
        IsCheckOnly: false,
        MetadataContainerId: containerId,
        IsRunTests: testPolicy === RUN_TESTS,
      })

    if (!asyncRequest.id) {
      throw new Error('ContainerAsyncRequest did not return an ID')
    }
    return asyncRequest.id
  }

  private async awaitSuccessfulDeploy(requestId: string) {
    const result = await this.pollForCompletion(requestId)

    if (result['State'] === 'Failed') {
      const messages = result['DeployDetails']?.['allComponentMessages']
      const formattedErrors = Array.isArray(messages)
        ? messages
            .map(
              m =>
                `[${m.fileName}:${m.lineNumber}:${m.columnNumber}] ${m.problem}`
            )
            .join('\n')
        : result['ErrorMsg'] || 'Unknown error'

      throw new DeploymentFailedError(`Deployment failed:\n${formattedErrors}`)
    }

    return result
  }

  private deleteContainer(containerId: string): void {
    this.connection.tooling
      .sobject('MetadataContainer')
      .delete(containerId)
      .catch(() => {
        // Non-fatal: swallow so the unhandled rejection does not surface
        // and the container gets reaped by Salesforce after 24h.
      })
  }

  private async pollForCompletion(requestId: string) {
    const initialIntervalMs =
      this.pollOptions.initialIntervalMs ?? DEFAULT_POLL_INITIAL_INTERVAL_MS
    const maxIntervalMs =
      this.pollOptions.maxIntervalMs ?? DEFAULT_POLL_MAX_INTERVAL_MS
    const timeoutMs = this.pollOptions.timeoutMs ?? DEFAULT_POLL_TIMEOUT_MS
    const deadline = Date.now() + timeoutMs

    let intervalMs = initialIntervalMs
    let result = await this.connection.tooling
      .sobject('ContainerAsyncRequest')
      .retrieve(requestId)

    while (!TERMINAL_STATES.has(result['State'] as string)) {
      if (Date.now() > deadline) {
        throw new PollTimeoutError(requestId, String(result['State']))
      }
      await this.delay(intervalMs)
      intervalMs = Math.min(
        Math.floor(intervalMs * POLL_BACKOFF_FACTOR),
        maxIntervalMs
      )
      result = await this.connection.tooling
        .sobject('ContainerAsyncRequest')
        .retrieve(requestId)
    }

    return result
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }
}
