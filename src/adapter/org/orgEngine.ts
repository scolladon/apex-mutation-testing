import type {
  EngineBundle,
  EngineContext,
  FlowEngineBundle,
} from '../../port/executionEngine.js'
import {
  FlowApiVersionTooLowError,
  FlowNamespacedOrgError,
} from '../../port/flowErrors.js'
import { ProductionOrgError } from '../../port/organizationErrors.js'
import { ApexClassCompiler } from './apexClassCompiler.js'
import { ApexClassDeployer } from './apexClassDeployer.js'
import { ApexClassRepository } from './apexClassRepository.js'
import { ApexSettingsRepository } from './apexSettingsRepository.js'
import { ApexTestRunner } from './apexTestRunner.js'
import { ApexTestSuiteRepository } from './apexTestSuiteRepository.js'
import {
  CompositeContainerRoute,
  ContainerRoute,
  DirectCompileRoute,
} from './deployRoutes.js'
import { EntityDefinitionRepository } from './entityDefinitionRepository.js'
import { FlowMetadataRepository } from './flowMetadataRepository.js'
import { FlowTestDiscovery } from './flowTestDiscovery.js'
import { FlowTestResultRepository } from './flowTestResultRepository.js'
import { FlowVersionRepository } from './flowVersionRepository.js'
import { OrgApexSourceProvider } from './orgApexSourceProvider.js'
import {
  type OrganizationKind,
  OrganizationRepository,
} from './organizationRepository.js'
import { OrgFlowSourceProvider } from './orgFlowSourceProvider.js'
import { OrgFlowTestBed } from './orgFlowTestBed.js'
import { OrgMutationTestBed } from './orgMutationTestBed.js'
import { OrgSObjectSchemaProvider } from './orgSObjectSchemaProvider.js'

// The orgs a run may target: sandboxes and scratch orgs, and Developer
// Edition orgs — Trailhead playgrounds included — which report
// IsSandbox = false. An allow-list with no bypass: production has no way in.
const DEVELOPER_EDITION = 'Developer Edition'

const isMutationTestingOrg = ({
  isSandbox,
  organizationType,
}: OrganizationKind): boolean =>
  isSandbox || organizationType === DEVELOPER_EDITION

// The first org round-trip of every run, and the one both engines wait for
// before they build anything: a mutant is live code in the org while its
// tests run, so an org outside the allow-list never gets a port, dry runs
// included. Fails closed — a read that fails proves nothing about the org,
// so its rejection stops the run as it is.
const readAllowedOrganization = async (
  ctx: EngineContext
): Promise<OrganizationKind> => {
  const kind = await new OrganizationRepository(
    ctx.connection
  ).readOrganizationKind()
  if (!isMutationTestingOrg(kind)) {
    throw new ProductionOrgError()
  }
  return kind
}

const buildTestRunner = (ctx: EngineContext): ApexTestRunner =>
  new ApexTestRunner(ctx.connection, {
    onSyncFallback: error =>
      ctx.notify({ kind: 'sync-transport-fallback', error }),
  })

const buildSourceProvider = (
  ctx: EngineContext,
  apexClassRepository: ApexClassRepository,
  orgNamespace: string | null
): OrgApexSourceProvider =>
  new OrgApexSourceProvider(
    apexClassRepository,
    new ApexTestSuiteRepository(ctx.connection),
    new EntityDefinitionRepository(ctx.connection),
    ctx.notify,
    orgNamespace
  )

// The order is the strategy, fastest first: one synchronous compile call,
// then a container deploy submitted in one request, and as last resort the
// container deploy every org offers. A route the org cannot serve is given
// up for the rest of the run, and said so once.
const buildDeployer = (
  ctx: EngineContext,
  apexClassRepository: ApexClassRepository,
  orgNamespace: string | null
): ApexClassDeployer =>
  new ApexClassDeployer(
    [
      new DirectCompileRoute(
        new ApexClassCompiler(ctx.connection),
        orgNamespace
      ),
      new CompositeContainerRoute(apexClassRepository),
    ],
    new ContainerRoute(apexClassRepository),
    (kind, error) => ctx.notify({ kind, error })
  )

const buildTestBed = (
  ctx: EngineContext,
  apexClassRepository: ApexClassRepository,
  apexTestRunner: ApexTestRunner,
  orgNamespace: string | null
): OrgMutationTestBed =>
  new OrgMutationTestBed(
    apexTestRunner,
    new ApexSettingsRepository(ctx.connection),
    buildDeployer(ctx, apexClassRepository, orgNamespace)
  )

export const createOrgEngine = async (
  ctx: EngineContext
): Promise<EngineBundle> => {
  // The same read that admits the org gives its namespace, once per run and
  // never per class or per mutant: a bare spelling is only legal source for
  // the org's own namespace, and every class mutated in this run shares the
  // same org.
  const { namespacePrefix: orgNamespace } = await readAllowedOrganization(ctx)
  const apexClassRepository = new ApexClassRepository(ctx.connection)
  const apexTestRunner = buildTestRunner(ctx)
  return {
    source: buildSourceProvider(ctx, apexClassRepository, orgNamespace),
    schema: new OrgSObjectSchemaProvider(
      ctx.connection,
      ctx.notify,
      orgNamespace
    ),
    testBed: buildTestBed(
      ctx,
      apexClassRepository,
      apexTestRunner,
      orgNamespace
    ),
  }
}

// The Test Discovery resource that lists a flow's FlowTests by name, and the
// FlowTest field that associates a test with one flow version, both arrive
// with API 66.0: below it the engine could neither find nor pin the tests.
export const MINIMUM_FLOW_API_VERSION = '66.0'

// Fail-closed: a version that is not a number is no proof of 66.0 either.
const assertFlowApiVersion = (apiVersion: string): void => {
  if (!(Number(apiVersion) >= Number(MINIMUM_FLOW_API_VERSION))) {
    throw new FlowApiVersionTooLowError(apiVersion, MINIMUM_FLOW_API_VERSION)
  }
}

// Every check that must hold before the Flow engine may exist runs here,
// before any port is handed out: an org outside the allow-list never gets a
// test bed, and neither does a dry run against one.
export const createOrgFlowEngine = async (
  ctx: EngineContext
): Promise<FlowEngineBundle> => {
  assertFlowApiVersion(ctx.connection.getApiVersion())
  const kind = await readAllowedOrganization(ctx)
  // The test runner refuses every name the plugin can give a FlowTest in a
  // namespaced org ("Invalid ID or name"), so such an org is refused before
  // anything is read from it.
  if (kind.namespacePrefix !== null) {
    throw new FlowNamespacedOrgError(kind.namespacePrefix)
  }
  const metadata = new FlowMetadataRepository(ctx.connection)
  return {
    source: new OrgFlowSourceProvider(
      metadata,
      new FlowTestDiscovery(ctx.connection)
    ),
    testBed: new OrgFlowTestBed(
      metadata,
      new FlowVersionRepository(ctx.connection),
      new FlowTestResultRepository(ctx.connection),
      buildTestRunner(ctx)
    ),
  }
}
