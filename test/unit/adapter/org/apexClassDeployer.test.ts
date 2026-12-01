import type { Mock } from 'vitest'
import { ApexClassDeployer } from '../../../../src/adapter/org/apexClassDeployer.js'
import { DeploymentFailedError } from '../../../../src/adapter/org/apexClassRepository.js'
import type {
  DeployRoute,
  LastResortRoute,
} from '../../../../src/adapter/org/deployRoutes.js'
import { SKIP_TESTS } from '../../../../src/port/mutationTestBed.js'
import type { ApexClass } from '../../../../src/type/ApexClass.js'

const CLASS_API_VERSION = 66
const apexClass: ApexClass = {
  Id: '01p',
  Body: 'public class A {}',
  ApiVersion: CLASS_API_VERSION,
}
const request = { apexClass, restorePolicy: undefined }

const DEPLOYED = { kind: 'deployed' as const }
const unavailable = (reason: Error) => ({
  kind: 'unavailable' as const,
  reason,
})

interface RouteStub {
  fallbackNotice: DeployRoute['fallbackNotice']
  carries: ReturnType<typeof vi.fn>
  attempt: ReturnType<typeof vi.fn>
}

type OnFallback = ConstructorParameters<typeof ApexClassDeployer>[2]

describe('ApexClassDeployer', () => {
  let first: RouteStub
  let second: RouteStub
  let lastResort: { deploy: ReturnType<typeof vi.fn> }
  let onFallback: Mock<OnFallback>
  let sut: ApexClassDeployer

  const build = (routes: RouteStub[] = [first, second]) =>
    new ApexClassDeployer(
      routes as unknown as DeployRoute[],
      lastResort as unknown as LastResortRoute,
      onFallback
    )

  beforeEach(() => {
    first = {
      fallbackNotice: 'direct-compile-fallback',
      carries: vi.fn().mockReturnValue(true),
      attempt: vi.fn().mockResolvedValue(DEPLOYED),
    }
    second = {
      fallbackNotice: 'composite-deploy-fallback',
      carries: vi.fn().mockReturnValue(true),
      attempt: vi.fn().mockResolvedValue(DEPLOYED),
    }
    lastResort = { deploy: vi.fn().mockResolvedValue(undefined) }
    onFallback = vi.fn<OnFallback>()
    sut = build()
  })

  describe('Given a first route that deploys the class', () => {
    it('When deployed, Then that route alone is attempted and nothing is reported', async () => {
      // Act
      await sut.deploy(apexClass)

      // Assert
      expect(first.attempt).toHaveBeenCalledExactlyOnceWith(request)
      expect(second.attempt).not.toHaveBeenCalled()
      expect(lastResort.deploy).not.toHaveBeenCalled()
      expect(onFallback).not.toHaveBeenCalled()
    })
  })

  describe('Given a route that does not carry the deploy', () => {
    it('When deployed, Then it is passed over without being attempted or given up', async () => {
      // Arrange — not carrying a class is a property of that class, not a
      // failure of the route
      first.carries.mockReturnValue(false)

      // Act
      await sut.deploy(apexClass)

      // Assert
      expect(first.carries).toHaveBeenCalledWith(request)
      expect(first.attempt).not.toHaveBeenCalled()
      expect(second.attempt).toHaveBeenCalledExactlyOnceWith(request)
      expect(onFallback).not.toHaveBeenCalled()
    })

    it('When a later deploy is one it carries, Then it is attempted', async () => {
      // Arrange
      first.carries.mockReturnValueOnce(false)
      await sut.deploy(apexClass)

      // Act
      await sut.deploy(apexClass)

      // Assert
      expect(first.attempt).toHaveBeenCalledOnce()
    })

    it('When no preferred route carries it, Then the last resort deploys it', async () => {
      // Arrange
      first.carries.mockReturnValue(false)
      second.carries.mockReturnValue(false)

      // Act
      await sut.deploy(apexClass)

      // Assert
      expect(lastResort.deploy).toHaveBeenCalledExactlyOnceWith(request)
    })
  })

  describe('Given a restore naming a test policy', () => {
    it('When deployed, Then every route is asked about, and given, the class together with that policy', async () => {
      // Arrange
      const restore = { apexClass, restorePolicy: SKIP_TESTS }
      first.carries.mockReturnValue(false)
      second.attempt.mockResolvedValue(unavailable(new Error('404')))

      // Act
      await sut.deploy(apexClass, SKIP_TESTS)

      // Assert
      expect(first.carries).toHaveBeenCalledWith(restore)
      expect(second.attempt).toHaveBeenCalledExactlyOnceWith(restore)
      expect(lastResort.deploy).toHaveBeenCalledExactlyOnceWith(restore)
    })
  })

  describe('Given a route the org cannot serve', () => {
    it('When deployed, Then the next route carries the same deploy and the reason is reported once with the notice of the route given up', async () => {
      // Arrange
      const reason = new Error('Operation not implemented')
      first.attempt.mockResolvedValue(unavailable(reason))

      // Act
      await sut.deploy(apexClass)

      // Assert
      expect(second.attempt).toHaveBeenCalledExactlyOnceWith(request)
      expect(lastResort.deploy).not.toHaveBeenCalled()
      expect(onFallback).toHaveBeenCalledExactlyOnceWith(
        'direct-compile-fallback',
        reason
      )
    })

    it('When every preferred route is unavailable, Then the last resort deploys the class and each route given up is reported in turn', async () => {
      // Arrange
      const firstReason = new Error('Operation not implemented')
      const secondReason = new Error('tooling resource not found')
      first.attempt.mockResolvedValue(unavailable(firstReason))
      second.attempt.mockResolvedValue(unavailable(secondReason))

      // Act
      await sut.deploy(apexClass)

      // Assert
      expect(lastResort.deploy).toHaveBeenCalledExactlyOnceWith(request)
      expect(onFallback.mock.calls).toEqual([
        ['direct-compile-fallback', firstReason],
        ['composite-deploy-fallback', secondReason],
      ])
    })

    it('When another class is deployed afterwards, Then the route given up is not attempted again and nothing more is reported', async () => {
      // Arrange — an org that cannot serve a route will not start to mid-run:
      // one wasted call per run, not one per mutant
      first.attempt.mockResolvedValue(unavailable(new Error('501')))
      await sut.deploy(apexClass)

      // Act
      await sut.deploy(apexClass)

      // Assert
      expect(first.attempt).toHaveBeenCalledOnce()
      expect(second.attempt).toHaveBeenCalledTimes(2)
      expect(onFallback).toHaveBeenCalledOnce()
    })

    it('When deployed, Then the next route is engaged before the reason is reported', async () => {
      // Arrange
      first.attempt.mockResolvedValue(unavailable(new Error('501')))

      // Act
      await sut.deploy(apexClass)

      // Assert
      expect(second.attempt.mock.invocationCallOrder[0]).toBeLessThan(
        onFallback.mock.invocationCallOrder[0]
      )
    })

    it('When reporting the reason throws, Then the next route was already engaged and its own rejection stays handled', async () => {
      // Arrange — the report is the caller's callback; were it to throw
      // before the next route is engaged, the class would not be deployed at
      // all. A deploy left without a handler would surface as a Node
      // `unhandledRejection`, which only a process-wide listener can see.
      const unhandled: unknown[] = []
      const onUnhandledRejection = (reason: unknown): void => {
        unhandled.push(reason)
      }
      process.on('unhandledRejection', onUnhandledRejection)
      const reportFailure = new Error('stdout closed')
      onFallback.mockImplementation(() => {
        throw reportFailure
      })
      first.attempt.mockResolvedValue(unavailable(new Error('501')))
      second.attempt.mockRejectedValue(new Error('container boom'))

      try {
        // Act
        const caught = await sut.deploy(apexClass).catch((e: unknown) => e)
        await new Promise(resolve => setImmediate(resolve))

        // Assert
        expect(caught).toBe(reportFailure)
        expect(second.attempt).toHaveBeenCalledExactlyOnceWith(request)
        expect(unhandled).toEqual([])
      } finally {
        process.off('unhandledRejection', onUnhandledRejection)
      }
    })
  })

  describe('Given a body the org refuses to compile', () => {
    it('When deployed, Then the refusal is the verdict: it propagates and no other route is tried', async () => {
      // Arrange
      const refusal = new DeploymentFailedError('Deployment failed:\n[x]')
      first.attempt.mockRejectedValueOnce(refusal)

      // Act & Assert
      await expect(sut.deploy(apexClass)).rejects.toBe(refusal)
      expect(second.attempt).not.toHaveBeenCalled()
      expect(lastResort.deploy).not.toHaveBeenCalled()
      expect(onFallback).not.toHaveBeenCalled()
    })

    it('When another class is deployed afterwards, Then the same route is still attempted', async () => {
      // Arrange
      first.attempt.mockRejectedValueOnce(new DeploymentFailedError('no'))
      await sut.deploy(apexClass).catch(() => undefined)

      // Act
      await sut.deploy(apexClass)

      // Assert
      expect(first.attempt).toHaveBeenCalledTimes(2)
      expect(second.attempt).not.toHaveBeenCalled()
    })
  })

  describe('Given no preferred route at all', () => {
    it('When deployed, Then the last resort deploys the class', async () => {
      // Arrange
      const lastResortOnly = build([])

      // Act
      await lastResortOnly.deploy(apexClass)

      // Assert
      expect(lastResort.deploy).toHaveBeenCalledExactlyOnceWith(request)
    })

    it('When the last resort fails, Then its failure propagates untouched', async () => {
      // Arrange
      const failure = new Error('container boom')
      lastResort.deploy.mockRejectedValueOnce(failure)
      const lastResortOnly = build([])

      // Act & Assert
      await expect(lastResortOnly.deploy(apexClass)).rejects.toBe(failure)
    })
  })
})
