import type { ApexClassCompiler } from '../../../../src/adapter/org/apexClassCompiler.js'
import type { ApexClassRepository } from '../../../../src/adapter/org/apexClassRepository.js'
import {
  DeploymentFailedError,
  PollTimeoutError,
} from '../../../../src/adapter/org/apexClassRepository.js'
import {
  CompositeContainerRoute,
  ContainerRoute,
  type DeployRequest,
  DirectCompileRoute,
} from '../../../../src/adapter/org/deployRoutes.js'
import {
  type RestorePolicy,
  RUN_TESTS,
  SKIP_TESTS,
} from '../../../../src/port/mutationTestBed.js'
import type { ApexClass } from '../../../../src/type/ApexClass.js'

const ORG_NAMESPACE = 'namespaced'

const CLASS_API_VERSION = 66

const ownClass: ApexClass = {
  Id: '01pOwn',
  Body: 'public class Own {}',
  ApiVersion: CLASS_API_VERSION,
  NamespacePrefix: ORG_NAMESPACE,
}

const DEPLOYED = { kind: 'deployed' }

describe('DirectCompileRoute', () => {
  let compiler: { compile: ReturnType<typeof vi.fn> }

  const build = (orgNamespace: string | null = ORG_NAMESPACE) =>
    new DirectCompileRoute(
      compiler as unknown as ApexClassCompiler,
      orgNamespace
    )

  beforeEach(() => {
    compiler = { compile: vi.fn().mockResolvedValue(undefined) }
  })

  describe('the deploys it carries', () => {
    it.each([
      ['a class of the org namespace', ORG_NAMESPACE, ORG_NAMESPACE],
      [
        'a namespace the org spells in another case',
        'NAMESPACED',
        ORG_NAMESPACE,
      ],
      ['no namespace on either side', null, null],
      ['a class read without any namespace field', null, undefined],
    ])(
      'Given %s, When asked, Then it carries the deploy',
      (_, orgNamespace, classNamespace) => {
        // Arrange
        const sut = build(orgNamespace)
        const apexClass: ApexClass = {
          Id: '01p',
          Body: 'class A {}',
          ApiVersion: CLASS_API_VERSION,
          NamespacePrefix: classNamespace,
        }

        // Act
        const result = sut.carries({ apexClass })

        // Assert
        expect(result).toBe(true)
      }
    )

    it.each([
      ['a packaged class in an org without a namespace', null, 'mockery'],
      ['a class of another namespace than the org', ORG_NAMESPACE, 'mockery'],
      ['a class without a namespace in a namespaced org', ORG_NAMESPACE, null],
    ])(
      'Given %s, When asked, Then it does not carry the deploy',
      (_, orgNamespace, classNamespace) => {
        // Arrange — a direct compile addresses the class by the name in its
        // body, which the org resolves in its own namespace: for a class owned
        // elsewhere that is another class.
        const sut = build(orgNamespace)
        const apexClass: ApexClass = {
          Id: '01pForeign',
          Body: 'public class Foreign {}',
          ApiVersion: CLASS_API_VERSION,
          NamespacePrefix: classNamespace,
        }

        // Act
        const result = sut.carries({ apexClass })

        // Assert
        expect(result).toBe(false)
      }
    )

    it.each<RestorePolicy>([RUN_TESTS, SKIP_TESTS])(
      'Given a restore naming the %s policy, When asked, Then it does not carry it, even for a class of the org namespace',
      restorePolicy => {
        // Arrange — a direct compile has no place for a test policy
        const sut = build()

        // Act
        const result = sut.carries({ apexClass: ownClass, restorePolicy })

        // Assert
        expect(result).toBe(false)
      }
    )
  })

  describe('an attempt', () => {
    it('Given an own-namespace class saved at 66, When attempted, Then the compiler receives the body and version of that class and the class is deployed', async () => {
      // Arrange
      const sut = build()

      // Act
      const result = await sut.attempt({ apexClass: ownClass })

      // Assert
      expect(result).toEqual(DEPLOYED)
      expect(compiler.compile).toHaveBeenCalledExactlyOnceWith(ownClass)
    })

    it('Given a body the org refuses to compile, When attempted, Then the refusal is thrown: it is the answer about that body, not about the route', async () => {
      // Arrange
      const refusal = new DeploymentFailedError('Deployment failed:\n[x]')
      compiler.compile.mockRejectedValueOnce(refusal)
      const sut = build()

      // Act & Assert
      await expect(sut.attempt({ apexClass: ownClass })).rejects.toBe(refusal)
    })

    it('Given a call that fails without a verdict, When attempted, Then the route is reported unavailable for that reason', async () => {
      // Arrange
      const failure = new Error('Operation not implemented')
      compiler.compile.mockRejectedValueOnce(failure)
      const sut = build()

      // Act
      const result = await sut.attempt({ apexClass: ownClass })

      // Assert
      expect(result).toEqual({ kind: 'unavailable', reason: failure })
    })

    it('Given a call that rejects with something that is not an Error, When attempted, Then the reason is an Error carrying it', async () => {
      // Arrange
      compiler.compile.mockRejectedValueOnce('socket hang up')
      const sut = build()

      // Act
      const result = await sut.attempt({ apexClass: ownClass })

      // Assert
      expect(result).toEqual({
        kind: 'unavailable',
        reason: new Error('socket hang up'),
      })
    })
  })

  it('Given the route, When it is given up, Then it names the direct-compile notice', () => {
    // Act
    const sut = build()

    // Assert
    expect(sut.fallbackNotice).toBe('direct-compile-fallback')
  })
})

describe('CompositeContainerRoute', () => {
  const submission = { containerId: '1dc', requestId: '1dr' }
  let repository: {
    submitInOneRequest: ReturnType<typeof vi.fn>
    completeDeploy: ReturnType<typeof vi.fn>
  }
  let sut: CompositeContainerRoute

  beforeEach(() => {
    repository = {
      submitInOneRequest: vi.fn().mockResolvedValue(submission),
      completeDeploy: vi.fn().mockResolvedValue({}),
    }
    sut = new CompositeContainerRoute(
      repository as unknown as ApexClassRepository
    )
  })

  it.each<[string, DeployRequest]>([
    ['a class of the org', { apexClass: ownClass }],
    [
      'a class another namespace owns',
      { apexClass: { ...ownClass, NamespacePrefix: 'mockery' } },
    ],
    ['a restore', { apexClass: ownClass, restorePolicy: SKIP_TESTS }],
  ])(
    'Given %s, When asked, Then it carries the deploy: a container addresses the class by its Id',
    (_, request) => {
      // Act
      const result = sut.carries(request)

      // Assert
      expect(result).toBe(true)
    }
  )

  it('Given a submission the org accepts, When attempted, Then that very submission is completed and the class is deployed', async () => {
    // Act
    const result = await sut.attempt({ apexClass: ownClass })

    // Assert
    expect(result).toEqual(DEPLOYED)
    expect(repository.submitInOneRequest).toHaveBeenCalledExactlyOnceWith(
      ownClass,
      undefined
    )
    expect(repository.completeDeploy).toHaveBeenCalledExactlyOnceWith(
      submission
    )
  })

  it('Given a restore naming a test policy, When attempted, Then the submission carries that policy', async () => {
    // Act
    await sut.attempt({ apexClass: ownClass, restorePolicy: SKIP_TESTS })

    // Assert
    expect(repository.submitInOneRequest).toHaveBeenCalledExactlyOnceWith(
      ownClass,
      SKIP_TESTS
    )
  })

  it('Given a submission that does not go through, When attempted, Then the route is reported unavailable for that reason and nothing is waited for', async () => {
    // Arrange — nothing was created, so this says nothing about the class
    const failure = new Error('tooling resource not found')
    repository.submitInOneRequest.mockRejectedValueOnce(failure)

    // Act
    const result = await sut.attempt({ apexClass: ownClass })

    // Assert
    expect(result).toEqual({ kind: 'unavailable', reason: failure })
    expect(repository.completeDeploy).not.toHaveBeenCalled()
  })

  it('Given a submission that rejects with something that is not an Error, When attempted, Then the reason is an Error carrying it', async () => {
    // Arrange
    repository.submitInOneRequest.mockRejectedValueOnce('ECONNRESET')

    // Act
    const result = await sut.attempt({ apexClass: ownClass })

    // Assert
    expect(result).toEqual({
      kind: 'unavailable',
      reason: new Error('ECONNRESET'),
    })
  })

  it.each([
    [
      'refuses to compile',
      new DeploymentFailedError('Deployment failed:\n[x]'),
    ],
    ['never completes', new PollTimeoutError('1dr', 'Queued')],
  ])(
    'Given a deploy the org has taken and then %s, When attempted, Then that failure is thrown: the route worked, another one would only deploy the class again',
    async (_, failure) => {
      // Arrange
      repository.completeDeploy.mockRejectedValueOnce(failure)

      // Act & Assert
      await expect(sut.attempt({ apexClass: ownClass })).rejects.toBe(failure)
    }
  )

  it('Given the route, When it is given up, Then it names the composite-deploy notice', () => {
    // Assert
    expect(sut.fallbackNotice).toBe('composite-deploy-fallback')
  })
})

describe('ContainerRoute', () => {
  let repository: { update: ReturnType<typeof vi.fn> }
  let sut: ContainerRoute

  beforeEach(() => {
    repository = { update: vi.fn().mockResolvedValue({}) }
    sut = new ContainerRoute(repository as unknown as ApexClassRepository)
  })

  it('Given a class, When deployed, Then the repository deploys it by its Id with its own default policy', async () => {
    // Act
    await sut.deploy({ apexClass: ownClass })

    // Assert
    expect(repository.update).toHaveBeenCalledExactlyOnceWith(
      ownClass,
      undefined
    )
  })

  it('Given a restore naming a test policy, When deployed, Then the repository is given that policy', async () => {
    // Act
    await sut.deploy({ apexClass: ownClass, restorePolicy: RUN_TESTS })

    // Assert
    expect(repository.update).toHaveBeenCalledExactlyOnceWith(
      ownClass,
      RUN_TESTS
    )
  })

  it('Given a deploy that fails, When deployed, Then the failure propagates untouched: nothing comes after this route', async () => {
    // Arrange
    const failure = new DeploymentFailedError('Deployment failed:\n[x]')
    repository.update.mockRejectedValueOnce(failure)

    // Act & Assert
    await expect(sut.deploy({ apexClass: ownClass })).rejects.toBe(failure)
  })
})
