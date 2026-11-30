import type { Connection } from '@salesforce/core'
import { ApexClassCompiler } from '../../../../src/adapter/org/apexClassCompiler.js'
import { ApexClassDeployer } from '../../../../src/adapter/org/apexClassDeployer.js'
import { ApexClassRepository } from '../../../../src/adapter/org/apexClassRepository.js'
import { ApexSettingsRepository } from '../../../../src/adapter/org/apexSettingsRepository.js'
import { ApexTestRunner } from '../../../../src/adapter/org/apexTestRunner.js'
import { ApexTestSuiteRepository } from '../../../../src/adapter/org/apexTestSuiteRepository.js'
import {
  CompositeContainerRoute,
  ContainerRoute,
  DirectCompileRoute,
} from '../../../../src/adapter/org/deployRoutes.js'
import { EntityDefinitionRepository } from '../../../../src/adapter/org/entityDefinitionRepository.js'
import { OrgApexSourceProvider } from '../../../../src/adapter/org/orgApexSourceProvider.js'
import { OrganizationRepository } from '../../../../src/adapter/org/organizationRepository.js'
import { createOrgEngine } from '../../../../src/adapter/org/orgEngine.js'
import { OrgMutationTestBed } from '../../../../src/adapter/org/orgMutationTestBed.js'
import { OrgSObjectSchemaProvider } from '../../../../src/adapter/org/orgSObjectSchemaProvider.js'
import type { EngineContext } from '../../../../src/port/executionEngine.js'
import { ProductionOrgError } from '../../../../src/port/organizationErrors.js'

vi.mock('../../../../src/adapter/org/apexClassCompiler.js')
vi.mock('../../../../src/adapter/org/apexClassDeployer.js')
vi.mock('../../../../src/adapter/org/apexClassRepository.js')
vi.mock('../../../../src/adapter/org/apexSettingsRepository.js')
vi.mock('../../../../src/adapter/org/apexTestRunner.js')
vi.mock('../../../../src/adapter/org/apexTestSuiteRepository.js')
vi.mock('../../../../src/adapter/org/deployRoutes.js')
vi.mock('../../../../src/adapter/org/entityDefinitionRepository.js')
vi.mock('../../../../src/adapter/org/orgApexSourceProvider.js')
vi.mock('../../../../src/adapter/org/orgMutationTestBed.js')
vi.mock('../../../../src/adapter/org/orgSObjectSchemaProvider.js')
vi.mock('../../../../src/adapter/org/organizationRepository.js')

describe('createOrgEngine', () => {
  let ctx: EngineContext
  const orgNamespace = 'acme'
  const readOrganizationKind = vi.fn()

  beforeEach(() => {
    // Arrange
    ctx = {
      connection: {} as Connection,
      notify: vi.fn(),
    }
    readOrganizationKind.mockResolvedValue({
      isSandbox: true,
      organizationType: 'Enterprise Edition',
      namespacePrefix: orgNamespace,
    })
    vi.mocked(OrganizationRepository).mockImplementation(
      class {
        readOrganizationKind = readOrganizationKind
      } as unknown as new (
        connection: Connection
      ) => OrganizationRepository
    )
  })

  it('Given an engine context, When creating the org engine, Then the same ApexClassRepository instance reaches the source and both container routes', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert
    expect(vi.mocked(ApexClassRepository)).toHaveBeenCalledTimes(1)
    const repositoryInstance = vi.mocked(ApexClassRepository).mock.instances[0]
    expect(vi.mocked(OrgApexSourceProvider).mock.calls[0][0]).toBe(
      repositoryInstance
    )
    expect(vi.mocked(CompositeContainerRoute)).toHaveBeenCalledExactlyOnceWith(
      repositoryInstance
    )
    expect(vi.mocked(ContainerRoute)).toHaveBeenCalledExactlyOnceWith(
      repositoryInstance
    )
  })

  it('Given an engine context, When creating the org engine, Then exactly one ApexTestRunner is constructed', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert — the runner's two latches are session-scoped; a
    // second instance would re-emit the sync-fallback warning.
    expect(vi.mocked(ApexTestRunner)).toHaveBeenCalledTimes(1)
  })

  it('Given an engine context, When the runner reports a sync-transport fallback, Then ctx.notify receives the sync-transport-fallback notice carrying the raised error', async () => {
    // Act
    await createOrgEngine(ctx)
    const options = vi.mocked(ApexTestRunner).mock.calls[0][1]
    const fallbackError = new Error('View Setup permission required')
    options?.onSyncFallback?.(fallbackError)

    // Assert
    expect(ctx.notify).toHaveBeenCalledWith({
      kind: 'sync-transport-fallback',
      error: fallbackError,
    })
  })

  it('Given an engine context carrying no apex class name, When creating the org engine, Then the bundle builds and the test bed is constructed with exactly three arguments', async () => {
    // Act
    const engine = await createOrgEngine(ctx)

    // Assert
    expect(engine.testBed).toBeDefined()
    expect(vi.mocked(OrgMutationTestBed).mock.calls[0]).toHaveLength(3)
  })

  it('Given an engine context, When creating the org engine, Then the direct compile route is built from a compiler on the connection and the org namespace', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert
    expect(vi.mocked(ApexClassCompiler)).toHaveBeenCalledExactlyOnceWith(
      ctx.connection
    )
    expect(vi.mocked(DirectCompileRoute)).toHaveBeenCalledExactlyOnceWith(
      vi.mocked(ApexClassCompiler).mock.instances[0],
      orgNamespace
    )
  })

  it('Given an engine context, When creating the org engine, Then the test bed is handed one deployer that prefers the direct compile, then the single-request container deploy, and keeps the plain container deploy as last resort', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert — fastest first: the order is the whole strategy
    expect(vi.mocked(ApexClassDeployer)).toHaveBeenCalledOnce()
    const [preferred, lastResort] = vi.mocked(ApexClassDeployer).mock.calls[0]
    expect(preferred).toEqual([
      vi.mocked(DirectCompileRoute).mock.instances[0],
      vi.mocked(CompositeContainerRoute).mock.instances[0],
    ])
    expect(lastResort).toBe(vi.mocked(ContainerRoute).mock.instances[0])
    expect(vi.mocked(OrgMutationTestBed).mock.calls[0][2]).toBe(
      vi.mocked(ApexClassDeployer).mock.instances[0]
    )
  })

  it.each(['direct-compile-fallback', 'composite-deploy-fallback'] as const)(
    'Given an engine context, When the deployer gives a route up with the %s notice, Then ctx.notify receives that notice carrying the reason',
    async kind => {
      // Act
      await createOrgEngine(ctx)
      const onFallback = vi.mocked(ApexClassDeployer).mock.calls[0][2]
      const reason = new Error('Operation not implemented')
      onFallback(kind, reason)

      // Assert
      expect(ctx.notify).toHaveBeenCalledExactlyOnceWith({
        kind,
        error: reason,
      })
    }
  )

  it('Given an engine context, When creating the org engine, Then the source is composed from the repository and the suite repository', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert
    expect(vi.mocked(ApexTestSuiteRepository)).toHaveBeenCalledWith(
      ctx.connection
    )
    expect(vi.mocked(OrgApexSourceProvider).mock.calls[0][1]).toBe(
      vi.mocked(ApexTestSuiteRepository).mock.instances[0]
    )
  })

  it('Given an engine context, When creating the org engine, Then the source is composed from an EntityDefinitionRepository built from the connection', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert
    expect(vi.mocked(EntityDefinitionRepository)).toHaveBeenCalledWith(
      ctx.connection
    )
    expect(vi.mocked(OrgApexSourceProvider).mock.calls[0][2]).toBe(
      vi.mocked(EntityDefinitionRepository).mock.instances[0]
    )
  })

  it('Given an engine context, When creating the org engine, Then ctx.notify reaches the source construction', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert
    expect(vi.mocked(OrgApexSourceProvider).mock.calls[0][3]).toBe(ctx.notify)
  })

  it('Given an engine context, When creating the org engine, Then the schema is an OrgSObjectSchemaProvider built from the connection, notify and the org namespace', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert
    expect(vi.mocked(OrgSObjectSchemaProvider)).toHaveBeenCalledWith(
      ctx.connection,
      ctx.notify,
      orgNamespace
    )
  })

  it('Given an engine context, When creating the org engine, Then the organization repository is built from the connection and its namespace reaches the source', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert — the namespace is read exactly once and threaded to every
    // consumer that decides own-versus-foreign, never re-derived per class.
    expect(vi.mocked(OrganizationRepository)).toHaveBeenCalledWith(
      ctx.connection
    )
    expect(vi.mocked(OrganizationRepository).mock.instances).toHaveLength(1)
    expect(vi.mocked(OrgApexSourceProvider).mock.calls[0][4]).toBe(orgNamespace)
  })

  it('Given an engine context, When creating the org engine, Then the settings repository is built from the connection and reaches the test bed', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert
    expect(vi.mocked(ApexSettingsRepository)).toHaveBeenCalledWith(
      ctx.connection
    )
    expect(vi.mocked(OrgMutationTestBed).mock.calls[0][1]).toBe(
      vi.mocked(ApexSettingsRepository).mock.instances[0]
    )
  })

  it('Given an engine context, When creating the org engine, Then the one test runner reaches the test bed', async () => {
    // Act
    await createOrgEngine(ctx)

    // Assert
    expect(vi.mocked(OrgMutationTestBed).mock.calls[0][0]).toBe(
      vi.mocked(ApexTestRunner).mock.instances[0]
    )
  })

  it('Given an org without a namespace, When creating the org engine, Then null reaches the source, the schema and the direct compile route', async () => {
    // Arrange
    readOrganizationKind.mockResolvedValue({
      isSandbox: true,
      organizationType: 'Developer Edition',
      namespacePrefix: null,
    })

    // Act
    await createOrgEngine(ctx)

    // Assert
    expect(vi.mocked(OrgApexSourceProvider).mock.calls[0][4]).toBeNull()
    expect(vi.mocked(OrgSObjectSchemaProvider).mock.calls[0][2]).toBeNull()
    expect(vi.mocked(DirectCompileRoute).mock.calls[0][1]).toBeNull()
  })

  describe('the org a run may target', () => {
    it.each([
      ['a sandbox of any edition', true, 'Enterprise Edition'],
      ['a scratch org', true, 'Developer Edition'],
      [
        'a Developer Edition org that is not a sandbox',
        false,
        'Developer Edition',
      ],
    ])(
      'Given %s, When creating the org engine, Then the engine is handed over',
      async (_label, isSandbox, organizationType) => {
        // Arrange
        readOrganizationKind.mockResolvedValue({
          isSandbox,
          organizationType,
          namespacePrefix: null,
        })

        // Act
        const sut = await createOrgEngine(ctx)

        // Assert
        expect(sut.testBed).toBe(
          vi.mocked(OrgMutationTestBed).mock.instances[0]
        )
      }
    )

    it.each([
      ['a production org', 'Enterprise Edition'],
      ['an org that reports no edition', null],
    ])(
      'Given %s that is not a sandbox, When creating the org engine, Then it refuses with a ProductionOrgError before any port exists',
      async (_label, organizationType) => {
        // Arrange
        readOrganizationKind.mockResolvedValue({
          isSandbox: false,
          organizationType,
          namespacePrefix: null,
        })

        // Act
        const caught = await createOrgEngine(ctx).catch(
          (error: unknown) => error
        )

        // Assert — no test bed means no write can reach the org, and no
        // source means a dry run cannot go on either
        expect(caught).toBeInstanceOf(ProductionOrgError)
        expect(vi.mocked(OrgMutationTestBed)).not.toHaveBeenCalled()
        expect(vi.mocked(OrgApexSourceProvider)).not.toHaveBeenCalled()
        expect(vi.mocked(OrgSObjectSchemaProvider)).not.toHaveBeenCalled()
      }
    )

    it('Given an org whose kind cannot be read, When creating the org engine, Then that failure stops the run: an unknown org is no proof of a sandbox', async () => {
      // Arrange
      const failure = new Error('INVALID_SESSION_ID')
      readOrganizationKind.mockRejectedValue(failure)

      // Act
      const caught = await createOrgEngine(ctx).catch((error: unknown) => error)

      // Assert
      expect(caught).toBe(failure)
      expect(vi.mocked(OrgMutationTestBed)).not.toHaveBeenCalled()
      expect(ctx.notify).not.toHaveBeenCalled()
    })
  })
})
