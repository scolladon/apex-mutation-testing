import type { Mock } from 'vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockMessages = vi.hoisted(() => ({
  getMessage: vi.fn((key: string, tokens?: string[]) => {
    const templates: Record<string, string> = {
      'info.testClassNotUsable': `Skipping test class '${tokens?.[0]}'${tokens?.[1]}: ${tokens?.[2]}.`,
      'info.contributedBySuite': `(contributed by test suite ${tokens?.[0]})`,
      'info.reasonNotFound': 'it could not be found on this org',
      'info.reasonNotAccessible': 'it is not accessible on this org',
      'info.reasonNoCoverage': 'it contributed no covered lines',
      'info.NoMutationScore': 'Mutation score: n/a (no mutant was scored)',
      'info.syncTransportFallback': `Synchronous test execution is unavailable (${tokens?.[0]}). Falling back to the asynchronous transport.`,
    }
    return templates[key] ?? 'mock message'
  }),
  getMessages: vi.fn().mockReturnValue(['mock example']),
  createError: vi.fn().mockImplementation((...args: unknown[]) => {
    const key = args[0]
    const tokens = args[1] as string[] | undefined
    return new Error(`${key}: ${tokens?.join(', ')}`)
  }),
}))

vi.mock('@salesforce/core', () => ({
  Messages: {
    importMessagesDirectoryFromMetaUrl: vi.fn(),
    loadMessages: vi.fn().mockReturnValue(mockMessages),
  },
  Logger: {
    childFromRoot: vi.fn().mockReturnValue({
      shouldLog: vi.fn().mockReturnValue(false),
      trace: vi.fn(),
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      fatal: vi.fn(),
    }),
  },
  LoggerLevel: {
    TRACE: 10,
    DEBUG: 20,
    INFO: 30,
    WARN: 40,
    ERROR: 50,
    FATAL: 60,
  },
  Connection: vi.fn(),
}))

vi.mock('@salesforce/sf-plugins-core', () => {
  class FakeSfCommand {
    progress = {
      start: vi.fn(),
      update: vi.fn(),
      finish: vi.fn(),
      stop: vi.fn(),
    }
    spinner = { start: vi.fn(), stop: vi.fn() }
    log = vi.fn()
    info = vi.fn()
    warn = vi.fn()
    parse = vi.fn()
    table = vi.fn()
    styledHeader = vi.fn()
  }

  return {
    SfCommand: FakeSfCommand,
    Flags: {
      // Echo the options back so the declaration itself is assertable; `parse`
      // is stubbed, so oclif never consumes these objects.
      string: vi.fn(options => options),
      boolean: vi.fn().mockReturnValue({}),
      directory: vi.fn().mockReturnValue({}),
      integer: vi.fn().mockReturnValue({}),
      file: vi.fn().mockReturnValue({}),
      requiredOrg: vi.fn().mockReturnValue({}),
      orgApiVersion: vi.fn().mockReturnValue({}),
    },
  }
})

vi.mock('../../src/service/apexClassValidator.js', () => ({
  ApexClassValidator: vi.fn(),
}))

vi.mock('../../src/service/mutationTestingService.js', () => ({
  MutationTestingService: vi.fn(),
}))

vi.mock('../../src/reporter/HTMLReporter.js', () => ({
  ApexMutationHTMLReporter: vi.fn(),
}))

const mockConfigReaderResolve = vi.hoisted(() => vi.fn())
vi.mock('../../src/service/configReader.js', () => ({
  ConfigReader: vi.fn(
    class {
      resolve = mockConfigReaderResolve
    }
  ),
}))

const mockTestSuiteResolve = vi.hoisted(() => vi.fn())
vi.mock('../../src/service/testSuiteResolver.js', () => ({
  TestSuiteResolver: vi.fn(
    class {
      resolve = mockTestSuiteResolve
    }
  ),
}))
vi.mock('../../src/adapter/org/orgEngine.js', () => ({
  createOrgEngine: vi.fn(),
}))

import { createOrgEngine } from '../../src/adapter/org/orgEngine.js'
import { default as ApexMutationTest } from '../../src/commands/apex/mutation/test/run.js'
import {
  ApexClassAmbiguousError,
  ApexClassNotFoundError,
  ApexClassNotMutableError,
  ApexClassUnqualifiedError,
} from '../../src/port/apexClassErrors.js'
import type { EngineBundle } from '../../src/port/executionEngine.js'
import { ProductionOrgError } from '../../src/port/organizationErrors.js'
import { ApexMutationHTMLReporter } from '../../src/reporter/HTMLReporter.js'
import { ApexClassValidator } from '../../src/service/apexClassValidator.js'
import { ConfigReader } from '../../src/service/configReader.js'
import { MutationTestingService } from '../../src/service/mutationTestingService.js'
import { TestSuiteResolver } from '../../src/service/testSuiteResolver.js'
import {
  fakeSchemaProvider,
  fakeSourceProvider,
  fakeTestBed,
  mockClassWith,
} from '../utils/testUtil.js'

describe('apex mutation test run NUT', () => {
  const mockConnection = {} as Record<string, unknown>
  const mockOrg = {
    getConnection: vi.fn().mockReturnValue(mockConnection),
  }
  // A fresh stub bundle per test — the identity that matters is that the
  // very same `source` reaches the validator, the suite resolver and the
  // service, exactly what createOrgEngine's shared-ApexClassRepository
  // guarantee looks like from the command's side of the port.
  let engine: EngineBundle

  beforeEach(() => {
    engine = {
      source: fakeSourceProvider(),
      schema: fakeSchemaProvider(),
      testBed: fakeTestBed(),
    }
    vi.mocked(createOrgEngine).mockResolvedValue(engine)
    mockConfigReaderResolve.mockImplementation((...args: unknown[]) =>
      Promise.resolve(args[0])
    )
    mockTestSuiteResolve.mockImplementation((...args: unknown[]) =>
      Promise.resolve(args[0])
    )
    mockClassWith(
      ApexClassValidator,
      class {
        validate = vi.fn().mockResolvedValue(undefined as never)
        assessPerimeter = vi
          .fn()
          .mockResolvedValue({ skipped: [], resolutions: [] } as never)
      }
    )
    mockClassWith(
      MutationTestingService,
      class {
        process = vi.fn().mockResolvedValue({
          sourceFile: 'TestClass',
          sourceFileContent: 'class TestClass {}',
          testFiles: ['TestClassTest'],
          mutants: [{ status: 'Killed' }, { status: 'Survived' }],
        } as never)
        calculateScore = vi.fn().mockReturnValue(50)
      }
    )
    mockClassWith(
      ApexMutationHTMLReporter,
      class {
        assertReportDirAllowed = vi.fn().mockResolvedValue(undefined as never)
        generateReport = vi.fn().mockResolvedValue(undefined as never)
      }
    )
  })

  // Mirrors oclif's `multiple: true, delimiter: ','` behaviour for a flag:
  // every occurrence contributes a value, each value is split on comma, and
  // an absent flag yields `undefined` — never `[]` — exactly like oclif's
  // own parser leaves an absent `multiple` flag with no default.
  function collectFlagValues(
    args: string[],
    names: string[]
  ): string[] | undefined {
    const rawValues = args.reduce<string[]>((values, arg, i) => {
      if (names.includes(arg)) {
        values.push(args[i + 1])
      }
      return values
    }, [])
    return rawValues.length === 0
      ? undefined
      : rawValues.flatMap(value => value.split(','))
  }

  function buildCommand(
    args: string[],
    flagOverrides: Record<string, unknown> = {}
  ) {
    const cmd = new ApexMutationTest(args, {} as never)
    ;(vi.spyOn(cmd as never, 'parse') as unknown as Mock).mockResolvedValue({
      flags: {
        'apex-class':
          args[args.indexOf('-c') + 1] ||
          args[args.indexOf('--apex-class') + 1],
        'test-class': collectFlagValues(args, ['-t', '--test-class']),
        'test-suite': collectFlagValues(args, ['--test-suite']),
        'report-dir': 'mutations',
        'target-org': mockOrg,
        ...flagOverrides,
      },
    } as never)
    vi.spyOn(cmd, 'log').mockImplementation(vi.fn() as never)
    vi.spyOn(cmd, 'info').mockImplementation(vi.fn() as never)
    Object.defineProperty(cmd, 'progress', {
      value: {
        start: vi.fn(),
        update: vi.fn(),
        finish: vi.fn(),
        stop: vi.fn(),
      },
    })
    Object.defineProperty(cmd, 'spinner', {
      value: {
        start: vi.fn(),
        stop: vi.fn(),
        // Models oclif's real pause(): invokes the callback synchronously,
        // which reportEngineNotice relies on to write its sink line inline.
        pause: vi.fn((fn: () => void) => fn()),
      },
    })
    return cmd
  }

  async function runCommand(
    args: string[],
    flagOverrides: Record<string, unknown> = {}
  ) {
    return buildCommand(args, flagOverrides).run()
  }

  async function runDryRunCommand(args: string[]) {
    return runCommand(args, { 'dry-run': true })
  }

  describe('Given valid flags, When running successfully', () => {
    let sut: { score: number }

    beforeEach(async () => {
      sut = (await runCommand([
        '-c',
        'MyClass',
        '-t',
        'MyClassTest',
      ])) as typeof sut
    })

    it('Then returns score', () => {
      expect(sut).toEqual({ score: 50 })
    })

    it('Then validates classes', () => {
      expect(ApexClassValidator).toHaveBeenCalledWith(engine.source)
      const validatorInstance = vi.mocked(ApexClassValidator).mock.results[0]
        .value as { validate: ReturnType<typeof vi.fn> }
      expect(validatorInstance.validate).toHaveBeenCalledWith(
        expect.objectContaining({
          apexClassName: 'MyClass',
          apexTestClassNames: ['MyClassTest'],
        })
      )
    })

    it('Then constructs exactly one org engine from a context carrying only the connection and notify, never a raw pre-validation class name', () => {
      expect(createOrgEngine).toHaveBeenCalledTimes(1)
      const ctx = vi.mocked(createOrgEngine).mock.calls[0][0]
      expect(ctx.connection).toBe(mockConnection)
      expect(Object.keys(ctx).sort()).toEqual(['connection', 'notify'])
    })

    it('Then the same source instance reaches the validator, the suite resolver context and the service bundle', () => {
      expect(vi.mocked(ApexClassValidator).mock.calls[0][0]).toBe(engine.source)
      expect(vi.mocked(MutationTestingService).mock.calls[0][2]).toBe(engine)
    })

    it('Then the notify callback passed to createOrgEngine renders a sync-transport-fallback notice through the spinner', async () => {
      // Arrange — run.ts supplies notify wired to reportEngineNotice
      // driving it directly proves that wiring without needing a
      // live sync-transport failure inside this arrangement.
      const stdoutWriteSpy = vi
        .spyOn(process.stdout, 'write')
        .mockImplementation(() => true)
      const ctx = vi.mocked(createOrgEngine).mock.calls[0][0]

      // Act
      ctx.notify({
        kind: 'sync-transport-fallback',
        error: new Error('View Setup permission required'),
      })

      // Assert
      expect(stdoutWriteSpy).toHaveBeenCalledWith(
        expect.stringContaining('Synchronous test execution is unavailable')
      )
      stdoutWriteSpy.mockRestore()
    })

    it('Then creates mutation service with correct params', () => {
      expect(MutationTestingService).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        engine,
        expect.objectContaining({
          apexClassName: 'MyClass',
          apexTestClassNames: ['MyClassTest'],
          reportDir: 'mutations',
        }),
        expect.anything()
      )
    })

    it('Then generates HTML report', () => {
      // The bundle is handed to the reporter so its --report-dir sandbox
      // errors render from messages/ rather than from inline literals.
      expect(ApexMutationHTMLReporter).toHaveBeenCalledWith(mockMessages)
      const reporterInstance = vi.mocked(ApexMutationHTMLReporter).mock
        .results[0].value as { generateReport: ReturnType<typeof vi.fn> }
      expect(reporterInstance.generateReport).toHaveBeenCalled()
    })

    it('Then resolves config via ConfigReader', () => {
      expect(ConfigReader).toHaveBeenCalled()
      expect(mockConfigReaderResolve).toHaveBeenCalledWith(
        expect.objectContaining({
          apexClassName: 'MyClass',
          apexTestClassNames: ['MyClassTest'],
        })
      )
    })
  })

  // runCommand stubs `parse`, so the two cases below exercise the plumbing
  // downstream of parsing rather than oclif itself. This pins the flag
  // declaration that makes the repeated and comma-delimited forms parse at all —
  // without it, removing multiple/delimiter would leave the whole suite green.
  describe('Given the test-class flag declaration', () => {
    it('When inspected, Then it accepts repeated and comma-delimited values', () => {
      // Act
      const result = ApexMutationTest.flags['test-class']

      // Assert
      expect(result).toMatchObject({ multiple: true, delimiter: ',' })
    })

    it('When inspected, Then it is bound by atLeastOne and no longer required', () => {
      // Act
      const result = ApexMutationTest.flags['test-class']

      // Assert
      expect(result).toMatchObject({
        atLeastOne: ['test-class', 'test-suite'],
      })
      expect(result).not.toHaveProperty('required')
    })
  })

  describe('Given the test-suite flag declaration', () => {
    it('When inspected, Then it accepts repeated and comma-delimited values bound by atLeastOne', () => {
      // Act
      const result = ApexMutationTest.flags['test-suite']

      // Assert
      expect(result).toMatchObject({
        multiple: true,
        delimiter: ',',
        atLeastOne: ['test-class', 'test-suite'],
      })
    })
  })

  describe('Given the apex-class flag declaration', () => {
    it('When inspected, Then it remains required', () => {
      // Act
      const result = ApexMutationTest.flags['apex-class']

      // Assert
      expect(result).toMatchObject({ required: true })
    })
  })

  describe('Given multiple test classes via repeated -t flags', () => {
    it('When running, Then service receives apexTestClassNames in perimeter order', async () => {
      // Act
      await runCommand(['-c', 'MyClass', '-t', 'A', '-t', 'B'])

      // Assert
      expect(MutationTestingService).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        engine,
        expect.objectContaining({ apexTestClassNames: ['A', 'B'] }),
        expect.anything()
      )
    })
  })

  describe('Given multiple test classes via a comma-delimited -t flag', () => {
    it('When running, Then service receives apexTestClassNames split on comma', async () => {
      // Act
      await runCommand(['-c', 'MyClass', '-t', 'A,B'])

      // Assert
      expect(MutationTestingService).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        engine,
        expect.objectContaining({ apexTestClassNames: ['A', 'B'] }),
        expect.anything()
      )
    })
  })

  describe('Given a multi-class perimeter', () => {
    it('When running, Then info.CommandIsRunning receives the joined perimeter', async () => {
      // Act
      await runCommand(['-c', 'MyClass', '-t', 'A,B'])

      // Assert
      expect(mockMessages.getMessage).toHaveBeenCalledWith(
        'info.CommandIsRunning',
        ['MyClass', 'A, B']
      )
    })
  })

  describe('Given a suite-only invocation', () => {
    it('When running, Then ConfigReader resolves with an empty class list and the suite name', async () => {
      // Arrange — a real resolver always turns a suite into actual test
      // classes; this pins what ConfigReader receives before that expansion.
      mockTestSuiteResolve.mockResolvedValue({
        apexClassName: 'MyClass',
        apexTestClassNames: ['FromSuite'],
        apexTestSuiteNames: ['MySuite'],
        reportDir: 'mutations',
      })

      // Act
      await runCommand(['-c', 'MyClass', '--test-suite', 'MySuite'])

      // Assert
      expect(mockConfigReaderResolve).toHaveBeenCalledWith(
        expect.objectContaining({
          apexTestClassNames: [],
          apexTestSuiteNames: ['MySuite'],
        })
      )
    })
  })

  describe('Given a suite that expands the perimeter', () => {
    it('When running, Then the resolver sits between config resolution and validation and the running line names the resolved perimeter', async () => {
      // Arrange
      const configuredParameters = {
        apexClassName: 'MyClass',
        apexTestClassNames: ['MyClassTest'],
        apexTestSuiteNames: ['MySuite'],
        reportDir: 'mutations',
      }
      mockConfigReaderResolve.mockResolvedValue(configuredParameters)
      mockTestSuiteResolve.mockResolvedValue({
        ...configuredParameters,
        apexTestClassNames: ['MyClassTest', 'FromSuite'],
      })

      // Act
      await runCommand([
        '-c',
        'MyClass',
        '-t',
        'MyClassTest',
        '--test-suite',
        'MySuite',
      ])

      // Assert
      expect(mockTestSuiteResolve).toHaveBeenCalledWith(configuredParameters)
      expect(TestSuiteResolver).toHaveBeenCalledWith(
        engine.source,
        expect.anything()
      )
      const validatorInstance = vi.mocked(ApexClassValidator).mock.results[0]
        .value as { validate: ReturnType<typeof vi.fn> }
      expect(validatorInstance.validate).toHaveBeenCalledWith(
        expect.objectContaining({
          apexTestClassNames: ['MyClassTest', 'FromSuite'],
        })
      )
      expect(MutationTestingService).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        engine,
        expect.objectContaining({
          apexTestClassNames: ['MyClassTest', 'FromSuite'],
        }),
        expect.anything()
      )
      expect(mockMessages.getMessage).toHaveBeenCalledWith(
        'info.CommandIsRunning',
        ['MyClass', 'MyClassTest, FromSuite']
      )
    })
  })

  describe('Given no expansion should surface as new output', () => {
    it('When running with -t only vs -t and --test-suite, Then the message keys are identical in both normal and dry-run mode and this.warn is never called', async () => {
      // Act
      const classOnlyCmd = buildCommand(['-c', 'MyClass', '-t', 'A,B'])
      await classOnlyCmd.run()
      const classOnlyKeys = mockMessages.getMessage.mock.calls.map(
        call => call[0]
      )
      mockMessages.getMessage.mockClear()

      const withSuiteCmd = buildCommand([
        '-c',
        'MyClass',
        '-t',
        'A',
        '--test-suite',
        'S',
      ])
      await withSuiteCmd.run()
      const withSuiteKeys = mockMessages.getMessage.mock.calls.map(
        call => call[0]
      )
      mockMessages.getMessage.mockClear()

      const dryRunClassOnlyCmd = buildCommand(['-c', 'MyClass', '-t', 'A,B'], {
        'dry-run': true,
      })
      await dryRunClassOnlyCmd.run()
      const dryRunClassOnlyKeys = mockMessages.getMessage.mock.calls.map(
        call => call[0]
      )
      mockMessages.getMessage.mockClear()

      const dryRunWithSuiteCmd = buildCommand(
        ['-c', 'MyClass', '-t', 'A', '--test-suite', 'S'],
        { 'dry-run': true }
      )
      await dryRunWithSuiteCmd.run()
      const dryRunWithSuiteKeys = mockMessages.getMessage.mock.calls.map(
        call => call[0]
      )

      // Assert
      expect(withSuiteKeys).toEqual(classOnlyKeys)
      expect(dryRunWithSuiteKeys).toEqual(dryRunClassOnlyKeys)
      expect(classOnlyCmd.warn).not.toHaveBeenCalled()
      expect(withSuiteCmd.warn).not.toHaveBeenCalled()
      expect(dryRunClassOnlyCmd.warn).not.toHaveBeenCalled()
      expect(dryRunWithSuiteCmd.warn).not.toHaveBeenCalled()
    })
  })

  describe('Given the report directory', () => {
    it('When running, Then it is checked with the flag value before the org is reached, by the reporter that later writes the report', async () => {
      // Act
      await runCommand(['-c', 'MyClass', '-t', 'MyClassTest'])

      // Assert
      expect(ApexMutationHTMLReporter).toHaveBeenCalledExactlyOnceWith(
        mockMessages
      )
      const reporter = vi.mocked(ApexMutationHTMLReporter).mock.results[0]
        .value as {
        assertReportDirAllowed: Mock
        generateReport: Mock
      }
      expect(reporter.assertReportDirAllowed).toHaveBeenCalledExactlyOnceWith(
        'mutations'
      )
      expect(
        reporter.assertReportDirAllowed.mock.invocationCallOrder[0]
      ).toBeLessThan(vi.mocked(createOrgEngine).mock.invocationCallOrder[0])
      expect(reporter.generateReport).toHaveBeenCalledOnce()
    })

    it('When the reporter refuses it, Then the run rejects with that refusal before the org is reached: no engine, no validation, no campaign', async () => {
      // Arrange — a campaign runs for minutes; a directory the report would
      // be refused must not cost one
      const refusal = new Error("Report directory '..' resolves outside")
      mockClassWith(
        ApexMutationHTMLReporter,
        class {
          assertReportDirAllowed = vi.fn().mockRejectedValue(refusal as never)
          generateReport = vi.fn()
        }
      )
      const sut = buildCommand(['-c', 'MyClass', '-t', 'MyClassTest'], {
        'report-dir': '..',
      })

      // Act & Assert
      await expect(sut.run()).rejects.toBe(refusal)
      expect(createOrgEngine).not.toHaveBeenCalled()
      expect(ApexClassValidator).not.toHaveBeenCalled()
      expect(MutationTestingService).not.toHaveBeenCalled()
    })
  })

  describe('Given an org the engine refuses', () => {
    it.each([[false], [true]])(
      'When it is a production org (dry run: %s), Then the run rejects with error.productionOrg before anything is validated',
      async dryRun => {
        // Arrange
        vi.mocked(createOrgEngine).mockRejectedValue(new ProductionOrgError())
        const sut = buildCommand(['-c', 'MyClass', '-t', 'MyClassTest'], {
          'dry-run': dryRun,
        })

        // Act & Assert
        await expect(sut.run()).rejects.toThrow('error.productionOrg')
        expect(mockMessages.createError).toHaveBeenCalledWith(
          'error.productionOrg'
        )
        expect(ApexClassValidator).not.toHaveBeenCalled()
        expect(MutationTestingService).not.toHaveBeenCalled()
      }
    )

    it('When the engine fails for any other reason, Then that failure is rethrown untouched', async () => {
      // Arrange
      const failure = new Error('INVALID_SESSION_ID')
      vi.mocked(createOrgEngine).mockRejectedValue(failure)
      const sut = buildCommand(['-c', 'MyClass', '-t', 'MyClassTest'])

      // Act & Assert
      await expect(sut.run()).rejects.toBe(failure)
      expect(mockMessages.createError).not.toHaveBeenCalled()
    })
  })

  describe('Given validation fails', () => {
    it('When the class under mutation is unreadable, Then it rejects with error.apexClassNotFound and never warns or constructs the mutation service', async () => {
      // Arrange
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi
            .fn()
            .mockRejectedValue(
              new ApexClassNotFoundError('InvalidClass') as never
            )
          assessPerimeter = vi
            .fn()
            .mockResolvedValue({ skipped: [], resolutions: [] } as never)
        }
      )
      const sut = buildCommand(['-c', 'InvalidClass', '-t', 'MyClassTest'])

      // Act & Assert
      await expect(sut.run()).rejects.toThrow(
        'error.apexClassNotFound: InvalidClass'
      )
      expect(mockMessages.createError).toHaveBeenCalledWith(
        'error.apexClassNotFound',
        ['InvalidClass']
      )
      expect(sut.warn).not.toHaveBeenCalled()
      expect(MutationTestingService).not.toHaveBeenCalled()
    })

    it('When the class under mutation is not mutable, Then it rejects with error.apexClassNotMutable and never warns or constructs the mutation service', async () => {
      // Arrange
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi
            .fn()
            .mockRejectedValue(
              new ApexClassNotMutableError('InvalidClass', [
                'installed',
              ]) as never
            )
          assessPerimeter = vi
            .fn()
            .mockResolvedValue({ skipped: [], resolutions: [] } as never)
        } as unknown as typeof ApexClassValidator
      )
      const sut = buildCommand(['-c', 'InvalidClass', '-t', 'MyClassTest'])

      // Act & Assert
      await expect(sut.run()).rejects.toThrow(
        'error.apexClassNotMutable: InvalidClass, installed'
      )
      expect(mockMessages.createError).toHaveBeenCalledWith(
        'error.apexClassNotMutable',
        ['InvalidClass', 'installed']
      )
      expect(sut.warn).not.toHaveBeenCalled()
      expect(MutationTestingService).not.toHaveBeenCalled()
    })

    it('When the class under mutation matches more than one modifiable class, Then it rejects with error.apexClassAmbiguous and never warns or constructs the mutation service', async () => {
      // Arrange
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi
            .fn()
            .mockRejectedValue(
              new ApexClassAmbiguousError('Argument', [
                'mockery.Argument',
                'acme.Argument',
              ]) as never
            )
          assessPerimeter = vi
            .fn()
            .mockResolvedValue({ skipped: [], resolutions: [] } as never)
        } as unknown as typeof ApexClassValidator
      )
      const sut = buildCommand(['-c', 'Argument', '-t', 'MyClassTest'])

      // Act & Assert
      await expect(sut.run()).rejects.toThrow(
        'error.apexClassAmbiguous: Argument, mockery.Argument, acme.Argument'
      )
      expect(mockMessages.createError).toHaveBeenCalledWith(
        'error.apexClassAmbiguous',
        ['Argument', 'mockery.Argument, acme.Argument']
      )
      expect(sut.warn).not.toHaveBeenCalled()
      expect(MutationTestingService).not.toHaveBeenCalled()
    })

    it('When the class under mutation matches a modifiable class only under a foreign namespace, Then it rejects with error.apexClassUnqualified and never warns or constructs the mutation service', async () => {
      // Arrange
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi
            .fn()
            .mockRejectedValue(
              new ApexClassUnqualifiedError(
                'Argument',
                'mockery.Argument'
              ) as never
            )
          assessPerimeter = vi
            .fn()
            .mockResolvedValue({ skipped: [], resolutions: [] } as never)
        } as unknown as typeof ApexClassValidator
      )
      const sut = buildCommand(['-c', 'Argument', '-t', 'MyClassTest'])

      // Act & Assert
      await expect(sut.run()).rejects.toThrow(
        'error.apexClassUnqualified: Argument, mockery.Argument'
      )
      expect(mockMessages.createError).toHaveBeenCalledWith(
        'error.apexClassUnqualified',
        ['Argument', 'mockery.Argument']
      )
      expect(sut.warn).not.toHaveBeenCalled()
      expect(MutationTestingService).not.toHaveBeenCalled()
    })

    it('When the not-mutable state carries control characters, Then error.apexClassNotMutable is created with the state sanitized', async () => {
      // Arrange — a leading unit separator (0x1F) and a trailing DEL (0x7F):
      // ManageableState is org-supplied and reaches the aer local backend
      // unconstrained by any grammar, unlike the class name.
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi
            .fn()
            .mockRejectedValue(
              new ApexClassNotMutableError('InvalidClass', [
                'installed',
              ]) as never
            )
          assessPerimeter = vi
            .fn()
            .mockResolvedValue({ skipped: [], resolutions: [] } as never)
        } as unknown as typeof ApexClassValidator
      )
      const sut = buildCommand(['-c', 'InvalidClass', '-t', 'MyClassTest'])

      // Act & Assert
      await expect(sut.run()).rejects.toThrow()
      expect(mockMessages.createError).toHaveBeenCalledWith(
        'error.apexClassNotMutable',
        ['InvalidClass', 'installed']
      )
    })

    it('When an ambiguous spelling carries control characters, Then error.apexClassAmbiguous is created with the spelling sanitized', async () => {
      // Arrange — a leading DEL (0x7F): NamespacePrefix is org-supplied and
      // reaches the aer local backend unconstrained by any grammar.
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi
            .fn()
            .mockRejectedValue(
              new ApexClassAmbiguousError('Argument', [
                'mockery.Argument',
                'acme.Argument',
              ]) as never
            )
          assessPerimeter = vi
            .fn()
            .mockResolvedValue({ skipped: [], resolutions: [] } as never)
        } as unknown as typeof ApexClassValidator
      )
      const sut = buildCommand(['-c', 'Argument', '-t', 'MyClassTest'])

      // Act & Assert
      await expect(sut.run()).rejects.toThrow()
      expect(mockMessages.createError).toHaveBeenCalledWith(
        'error.apexClassAmbiguous',
        ['Argument', 'mockery.Argument, acme.Argument']
      )
    })

    it('When the unqualified spelling carries control characters, Then error.apexClassUnqualified is created with the spelling sanitized', async () => {
      // Arrange — a leading right-to-left override (U+202E): NamespacePrefix
      // is org-supplied and reaches the aer local backend unconstrained by
      // any grammar.
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi
            .fn()
            .mockRejectedValue(
              new ApexClassUnqualifiedError(
                'Argument',
                '‮mockery.Argument'
              ) as never
            )
          assessPerimeter = vi
            .fn()
            .mockResolvedValue({ skipped: [], resolutions: [] } as never)
        } as unknown as typeof ApexClassValidator
      )
      const sut = buildCommand(['-c', 'Argument', '-t', 'MyClassTest'])

      // Act & Assert
      await expect(sut.run()).rejects.toThrow()
      expect(mockMessages.createError).toHaveBeenCalledWith(
        'error.apexClassUnqualified',
        ['Argument', 'mockery.Argument']
      )
    })

    it('When validate rejects with a non-ApexClassNotFoundError, Then it is rethrown untouched', async () => {
      // Arrange
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi
            .fn()
            .mockRejectedValue(new Error('org unavailable') as never)
          assessPerimeter = vi
            .fn()
            .mockResolvedValue({ skipped: [], resolutions: [] } as never)
        }
      )

      // Act & Assert
      await expect(
        runCommand(['-c', 'MyClass', '-t', 'InvalidTest'])
      ).rejects.toThrow('org unavailable')
    })
  })

  describe('Given a resolved perimeter', () => {
    it('When running, Then assessPerimeter is called with the perimeter array itself, not the parameter object', async () => {
      // Act
      await runCommand(['-c', 'MyClass', '-t', 'A,B'])

      // Assert
      const validatorInstance = vi.mocked(ApexClassValidator).mock.results[0]
        .value as { assessPerimeter: ReturnType<typeof vi.fn> }
      expect(validatorInstance.assessPerimeter).toHaveBeenCalledWith(['A', 'B'])
    })

    it('When the port resolves a classId resolution, Then MutationTestingService is constructed with a map keyed by classId', async () => {
      // Arrange
      const TEST_CLASS_ID = '01p000000000123'
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi.fn().mockResolvedValue(undefined as never)
          assessPerimeter = vi.fn().mockResolvedValue({
            skipped: [],
            resolutions: [
              {
                classId: TEST_CLASS_ID,
                displayName: 'MutationTest',
                lookupKeys: ['mutationtest'],
              },
            ],
          } as never)
        } as unknown as typeof ApexClassValidator
      )

      // Act
      await runCommand(['-c', 'MyClass', '-t', 'MutationTest'])

      // Assert
      const constructorParameter = vi.mocked(MutationTestingService).mock
        .calls[0][3]
      expect(constructorParameter.testClassResolutions).toEqual(
        new Map([
          [
            TEST_CLASS_ID,
            {
              classId: TEST_CLASS_ID,
              displayName: 'MutationTest',
              lookupKeys: ['mutationtest'],
            },
          ],
        ])
      )
    })
  })

  describe('Given a two-class perimeter where the validator reports one class unusable', () => {
    beforeEach(() => {
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi.fn().mockResolvedValue(undefined as never)
          assessPerimeter = vi.fn().mockResolvedValue({
            skipped: [{ className: 'BadTest', reason: 'not-found' }],
            resolutions: [],
          } as never)
        }
      )
    })

    it('When running, Then MutationTestingService is constructed with only the usable class', async () => {
      // Act
      await runCommand(['-c', 'MyClass', '-t', 'GoodTest,BadTest'])

      // Assert
      expect(MutationTestingService).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        engine,
        expect.objectContaining({ apexTestClassNames: ['GoodTest'] }),
        expect.anything()
      )
    })

    it('When running, Then this.warn is called once with the skip sentence', async () => {
      // Act
      const sut = buildCommand(['-c', 'MyClass', '-t', 'GoodTest,BadTest'])
      await sut.run()

      // Assert
      expect(sut.warn).toHaveBeenCalledTimes(1)
      expect(sut.warn).toHaveBeenCalledWith(
        "Skipping test class 'BadTest': it could not be found on this org."
      )
    })

    it('When running with --dry-run, Then MutationTestingService is still constructed with only the usable class', async () => {
      // Act
      await runDryRunCommand(['-c', 'MyClass', '-t', 'GoodTest,BadTest'])

      // Assert
      expect(MutationTestingService).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        engine,
        expect.objectContaining({ apexTestClassNames: ['GoodTest'] }),
        expect.anything()
      )
    })

    it('When running, Then the running line names the requested perimeter and precedes the drop warning', async () => {
      // Act
      const sut = buildCommand(['-c', 'MyClass', '-t', 'GoodTest,BadTest'])
      await sut.run()

      // Assert
      expect(mockMessages.getMessage).toHaveBeenCalledWith(
        'info.CommandIsRunning',
        ['MyClass', 'GoodTest, BadTest']
      )
      expect(vi.mocked(sut.log).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(sut.warn).mock.invocationCallOrder[0]
      )
    })
  })

  describe('Given a perimeter where the validator drops two classes', () => {
    beforeEach(() => {
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi.fn().mockResolvedValue(undefined as never)
          assessPerimeter = vi.fn().mockResolvedValue({
            skipped: [
              { className: 'AaaTest', reason: 'not-found' },
              { className: 'BbbTest', reason: 'not-accessible' },
            ],
            resolutions: [],
          } as never)
        }
      )
    })

    it('When one usable class remains, Then this.warn is called once per drop in perimeter order', async () => {
      // Act
      const sut = buildCommand([
        '-c',
        'MyClass',
        '-t',
        'AaaTest,BbbTest,GoodTest',
      ])
      await sut.run()

      // Assert
      expect(sut.warn).toHaveBeenCalledTimes(2)
      expect(vi.mocked(sut.warn).mock.calls[0][0]).toBe(
        "Skipping test class 'AaaTest': it could not be found on this org."
      )
      expect(vi.mocked(sut.warn).mock.calls[1][0]).toBe(
        "Skipping test class 'BbbTest': it is not accessible on this org."
      )
    })

    it('When both drops empty the perimeter, Then error.noUsableTestClass carries both sentences joined by a newline', async () => {
      // Act & Assert
      await expect(
        runCommand(['-c', 'MyClass', '-t', 'AaaTest,BbbTest'])
      ).rejects.toThrow('error.noUsableTestClass')
      expect(mockMessages.createError).toHaveBeenCalledWith(
        'error.noUsableTestClass',
        [
          'MyClass',
          "Skipping test class 'AaaTest': it could not be found on this org.\nSkipping test class 'BbbTest': it is not accessible on this org.",
        ]
      )
    })
  })

  describe('Given testClassOrigins resolved from a suite', () => {
    it('When running, Then MutationTestingService receives the same Map instance', async () => {
      // Arrange
      const testClassOrigins = new Map([['badtest', ['SmokeSuite']]])
      mockTestSuiteResolve.mockResolvedValue({
        apexClassName: 'MyClass',
        apexTestClassNames: ['MyClassTest'],
        reportDir: 'mutations',
        testClassOrigins,
      })

      // Act
      await runCommand(['-c', 'MyClass', '-t', 'MyClassTest'])

      // Assert
      const constructorParameter = vi.mocked(MutationTestingService).mock
        .calls[0][3]
      expect(constructorParameter.testClassOrigins).toBe(testClassOrigins)
    })
  })

  describe('Given the dropped class was contributed by a test suite', () => {
    it('When running, Then the warning names the contributing suite', async () => {
      // Arrange
      mockTestSuiteResolve.mockResolvedValue({
        apexClassName: 'MyClass',
        apexTestClassNames: ['GoodTest', 'BadTest'],
        apexTestSuiteNames: ['SmokeSuite'],
        reportDir: 'mutations',
        testClassOrigins: new Map([['badtest', ['SmokeSuite']]]),
      })
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi.fn().mockResolvedValue(undefined as never)
          assessPerimeter = vi.fn().mockResolvedValue({
            skipped: [{ className: 'BadTest', reason: 'not-found' }],
            resolutions: [],
          } as never)
        }
      )
      const sut = buildCommand(['-c', 'MyClass', '--test-suite', 'SmokeSuite'])

      // Act
      await sut.run()

      // Assert
      expect(sut.warn).toHaveBeenCalledWith(
        "Skipping test class 'BadTest' (contributed by test suite 'SmokeSuite'): it could not be found on this org."
      )
    })

    it('When running with two contributing suites, Then the warning names both', async () => {
      // Arrange
      mockTestSuiteResolve.mockResolvedValue({
        apexClassName: 'MyClass',
        apexTestClassNames: ['GoodTest', 'BadTest'],
        apexTestSuiteNames: ['SmokeSuite', 'RegressionSuite'],
        reportDir: 'mutations',
        testClassOrigins: new Map([
          ['badtest', ['SmokeSuite', 'RegressionSuite']],
        ]),
      })
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi.fn().mockResolvedValue(undefined as never)
          assessPerimeter = vi.fn().mockResolvedValue({
            skipped: [{ className: 'BadTest', reason: 'not-found' }],
            resolutions: [],
          } as never)
        }
      )
      const sut = buildCommand([
        '-c',
        'MyClass',
        '--test-suite',
        'SmokeSuite,RegressionSuite',
      ])

      // Act
      await sut.run()

      // Assert
      expect(sut.warn).toHaveBeenCalledWith(
        "Skipping test class 'BadTest' (contributed by test suite 'SmokeSuite', 'RegressionSuite'): it could not be found on this org."
      )
    })
  })

  describe('Given origins that hold no entry for the dropped class', () => {
    it('When running, Then the warning carries no suite clause', async () => {
      // Arrange
      mockTestSuiteResolve.mockResolvedValue({
        apexClassName: 'MyClass',
        apexTestClassNames: ['GoodTest', 'BadTest'],
        reportDir: 'mutations',
        testClassOrigins: new Map([['fromsuite', ['SmokeSuite']]]),
      })
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi.fn().mockResolvedValue(undefined as never)
          assessPerimeter = vi.fn().mockResolvedValue({
            skipped: [{ className: 'BadTest', reason: 'not-found' }],
            resolutions: [],
          } as never)
        }
      )
      const sut = buildCommand(['-c', 'MyClass', '-t', 'GoodTest,BadTest'])

      // Act
      await sut.run()

      // Assert
      expect(sut.warn).toHaveBeenCalledWith(
        "Skipping test class 'BadTest': it could not be found on this org."
      )
    })
  })

  describe('Given every perimeter class is unusable', () => {
    it('When running with a single mistyped test class, Then the run rejects with error.noUsableTestClass carrying the drop sentence', async () => {
      // Arrange
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi.fn().mockResolvedValue(undefined as never)
          assessPerimeter = vi.fn().mockResolvedValue({
            skipped: [{ className: 'MyClasTest', reason: 'not-found' }],
            resolutions: [],
          } as never)
        }
      )

      // Act & Assert
      await expect(
        runCommand(['-c', 'MyClass', '-t', 'MyClasTest'])
      ).rejects.toThrow('error.noUsableTestClass')
      expect(mockMessages.createError).toHaveBeenCalledWith(
        'error.noUsableTestClass',
        [
          'MyClass',
          "Skipping test class 'MyClasTest': it could not be found on this org.",
        ]
      )
    })

    it('When running with a suite-only invocation whose whole suite is unusable, Then the run rejects with error.noUsableTestClass', async () => {
      // Arrange
      mockTestSuiteResolve.mockResolvedValue({
        apexClassName: 'MyClass',
        apexTestClassNames: ['SuiteTest'],
        apexTestSuiteNames: ['MySuite'],
        reportDir: 'mutations',
      })
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi.fn().mockResolvedValue(undefined as never)
          assessPerimeter = vi.fn().mockResolvedValue({
            skipped: [{ className: 'SuiteTest', reason: 'not-found' }],
            resolutions: [],
          } as never)
        }
      )

      // Act & Assert
      await expect(
        runCommand(['-c', 'MyClass', '--test-suite', 'MySuite'])
      ).rejects.toThrow('error.noUsableTestClass')
    })

    it('When running, Then MutationTestingService was never constructed', async () => {
      // Arrange
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi.fn().mockResolvedValue(undefined as never)
          assessPerimeter = vi.fn().mockResolvedValue({
            skipped: [{ className: 'MyClasTest', reason: 'not-found' }],
            resolutions: [],
          } as never)
        }
      )

      // Act
      await expect(
        runCommand(['-c', 'MyClass', '-t', 'MyClasTest'])
      ).rejects.toThrow('error.noUsableTestClass')

      // Assert
      expect(MutationTestingService).not.toHaveBeenCalled()
    })

    it('When running, Then this.warn was called once per drop before the throw', async () => {
      // Arrange
      mockClassWith(
        ApexClassValidator,
        class {
          validate = vi.fn().mockResolvedValue(undefined as never)
          assessPerimeter = vi.fn().mockResolvedValue({
            skipped: [{ className: 'MyClasTest', reason: 'not-found' }],
            resolutions: [],
          } as never)
        }
      )
      const sut = buildCommand(['-c', 'MyClass', '-t', 'MyClasTest'])

      // Act
      await expect(sut.run()).rejects.toThrow('error.noUsableTestClass')

      // Assert
      expect(sut.warn).toHaveBeenCalledTimes(1)
      expect(sut.warn).toHaveBeenCalledWith(
        "Skipping test class 'MyClasTest': it could not be found on this org."
      )
    })
  })

  describe('Given mutation service fails', () => {
    it('When process throws, Then propagates error', async () => {
      // Arrange
      mockClassWith(
        MutationTestingService,
        class {
          process = vi
            .fn()
            .mockRejectedValue(new Error('No test coverage found') as never)
          calculateScore = vi.fn()
        }
      )

      // Act & Assert
      await expect(
        runCommand(['-c', 'MyClass', '-t', 'MyClassTest'])
      ).rejects.toThrow('No test coverage found')
    })
  })

  describe('Given dry-run flag', () => {
    beforeEach(() => {
      mockClassWith(
        MutationTestingService,
        class {
          process = vi.fn().mockResolvedValue({
            sourceFile: 'MyClass',
            sourceFileContent: 'class MyClass {}',
            testFiles: ['MyClassTest'],
            mutants: [
              {
                id: 'MyClass-0',
                mutatorName: 'ArithmeticOperator',
                status: 'Pending',
                location: {
                  start: { line: 10, column: 1 },
                  end: { line: 10, column: 2 },
                },
                original: '+',
                replacement: '-',
              },
              {
                id: 'MyClass-1',
                mutatorName: 'BoundaryCondition',
                status: 'Pending',
                location: {
                  start: { line: 10, column: 5 },
                  end: { line: 10, column: 6 },
                },
                original: '<',
                replacement: '<=',
              },
              {
                id: 'MyClass-2',
                mutatorName: 'ArithmeticOperator',
                status: 'Pending',
                location: {
                  start: { line: 20, column: 1 },
                  end: { line: 20, column: 2 },
                },
                original: '*',
                replacement: '/',
              },
            ],
          } as never)
          calculateScore = vi.fn().mockReturnValue(null)
        }
      )
    })

    describe('When running with --dry-run', () => {
      let sut: { score: null }

      beforeEach(async () => {
        sut = (await runDryRunCommand([
          '-c',
          'MyClass',
          '-t',
          'MyClassTest',
          '-d',
        ])) as typeof sut
      })

      it('Then returns score as null', () => {
        expect(sut).toEqual({ score: null })
      })

      it('Then generates HTML report', () => {
        const mockInstance = vi.mocked(ApexMutationHTMLReporter).mock.results[0]
          .value as { generateReport: Mock }
        expect(mockInstance.generateReport).toHaveBeenCalled()
      })

      it('Then passes dryRun parameter to service', () => {
        expect(MutationTestingService).toHaveBeenCalledWith(
          expect.anything(),
          expect.anything(),
          engine,
          expect.objectContaining({
            apexClassName: 'MyClass',
            apexTestClassNames: ['MyClassTest'],
            dryRun: true,
          }),
          expect.anything()
        )
      })

      it('Then neither requests a score line nor calculates a score', () => {
        expect(mockMessages.getMessage).not.toHaveBeenCalledWith(
          'info.NoMutationScore'
        )
        expect(mockMessages.getMessage).not.toHaveBeenCalledWith(
          'info.CommandSuccess',
          expect.anything()
        )
        const service = vi.mocked(MutationTestingService).mock.results[0]
          .value as { calculateScore: Mock }
        expect(service.calculateScore).not.toHaveBeenCalled()
      })

      it('Then logs the running line using info.DryRunCommandIsRunning with the resolved perimeter', () => {
        expect(mockMessages.getMessage).toHaveBeenCalledWith(
          'info.DryRunCommandIsRunning',
          ['MyClass', 'MyClassTest']
        )
      })
    })
  })

  describe('Given the config file supplies dryRun without the --dry-run flag', () => {
    it('When running, Then both the running line and the returned score treat the run as a dry run', async () => {
      // Arrange — pins run.ts to a single dryRun source: logRunningLine and
      // the returned score must agree even when the CLI flag itself is absent.
      mockConfigReaderResolve.mockResolvedValue({
        apexClassName: 'MyClass',
        apexTestClassNames: ['MyClassTest'],
        reportDir: 'mutations',
        dryRun: true,
      })

      // Act
      const sut = (await runCommand([
        '-c',
        'MyClass',
        '-t',
        'MyClassTest',
      ])) as {
        score: number | null
      }

      // Assert
      expect(sut.score).toBeNull()
      expect(mockMessages.getMessage).toHaveBeenCalledWith(
        'info.DryRunCommandIsRunning',
        ['MyClass', 'MyClassTest']
      )
    })
  })

  describe('Given threshold flag at or below score', () => {
    it('When running, Then does not throw', async () => {
      // Arrange — score=50, threshold=30: score >= threshold → no error

      // Act & Assert
      await expect(
        runCommand(['-c', 'MyClass', '-t', 'MyClassTest'], { threshold: 30 })
      ).resolves.not.toThrow()
    })
  })

  describe('Given every mutant excluded from the score', () => {
    it('When running with a threshold, Then logs the n/a line and resolves a null score', async () => {
      // Arrange
      mockClassWith(
        MutationTestingService,
        class {
          process = vi.fn().mockResolvedValue({
            sourceFile: 'MyClass',
            sourceFileContent: 'class MyClass {}',
            testFiles: ['MyClassTest'],
            mutants: [{ status: 'RuntimeError' }],
          } as never)
          calculateScore = vi.fn().mockReturnValue(null)
        }
      )
      mockMessages.getMessage.mockClear()
      const cmd = buildCommand(['-c', 'MyClass', '-t', 'MyClassTest'], {
        threshold: 80,
      })

      // Act
      const sut = await cmd.run()

      // Assert
      expect(sut).toEqual({ score: null })
      expect(mockMessages.getMessage).toHaveBeenCalledWith(
        'info.NoMutationScore'
      )
      expect(mockMessages.getMessage).not.toHaveBeenCalledWith(
        'info.CommandSuccess',
        expect.anything()
      )
      expect(cmd.log).toHaveBeenCalledWith(
        'Mutation score: n/a (no mutant was scored)'
      )
    })
  })

  describe('Given threshold flag above score', () => {
    it('When running, Then throws threshold error', async () => {
      // Arrange
      mockClassWith(
        MutationTestingService,
        class {
          process = vi.fn().mockResolvedValue({
            sourceFile: 'MyClass',
            sourceFileContent: 'class MyClass {}',
            testFiles: ['MyClassTest'],
            mutants: [{ status: 'Killed' }, { status: 'Survived' }],
          } as never)
          calculateScore = vi.fn().mockReturnValue(50)
        }
      )

      // Act & Assert
      await expect(
        runCommand(['-c', 'MyClass', '-t', 'MyClassTest'], { threshold: 80 })
      ).rejects.toThrow('error.thresholdNotMet')
      expect(mockMessages.createError).toHaveBeenCalledWith(
        'error.thresholdNotMet',
        ['50', '80']
      )
    })
  })

  describe('Given include-mutators flag', () => {
    it('When running, Then passes to MutationTestingService', async () => {
      // Arrange
      const includeMutators = ['ArithmeticOperator', 'BoundaryCondition']

      // Act
      await runCommand(['-c', 'MyClass', '-t', 'MyClassTest'], {
        'include-mutators': includeMutators,
      })

      // Assert
      expect(MutationTestingService).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        engine,
        expect.objectContaining({
          includeMutators: ['ArithmeticOperator', 'BoundaryCondition'],
        }),
        expect.anything()
      )
    })
  })

  describe('Given config-file flag', () => {
    it('When running, Then ConfigReader resolves with config', async () => {
      // Arrange
      const configFile = '.mutation-testing.json'

      // Act
      await runCommand(['-c', 'MyClass', '-t', 'MyClassTest'], {
        'config-file': configFile,
      })

      // Assert
      expect(ConfigReader).toHaveBeenCalled()
      expect(mockConfigReaderResolve).toHaveBeenCalledWith(
        expect.objectContaining({
          configFile: '.mutation-testing.json',
        })
      )
    })
  })

  describe('Given exclude-mutators flag', () => {
    it('When running, Then passes to MutationTestingService', async () => {
      // Arrange
      const excludeMutators = ['ArithmeticOperator']

      // Act
      await runCommand(['-c', 'MyClass', '-t', 'MyClassTest'], {
        'exclude-mutators': excludeMutators,
      })

      // Assert
      expect(MutationTestingService).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        engine,
        expect.objectContaining({
          excludeMutators: ['ArithmeticOperator'],
        }),
        expect.anything()
      )
    })
  })

  describe('Given exclude-test-methods flag', () => {
    it('When running, Then passes to MutationTestingService', async () => {
      // Arrange
      const excludeTestMethods = ['testSlowMethod']

      // Act
      await runCommand(['-c', 'MyClass', '-t', 'MyClassTest'], {
        'exclude-test-methods': excludeTestMethods,
      })

      // Assert
      expect(MutationTestingService).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        engine,
        expect.objectContaining({
          excludeTestMethods: ['testSlowMethod'],
        }),
        expect.anything()
      )
    })
  })

  describe('Given skip-patterns flag', () => {
    it('When running, Then passes to MutationTestingService', async () => {
      // Arrange
      const skipPatterns = ['System\\.debug']

      // Act
      await runCommand(['-c', 'MyClass', '-t', 'MyClassTest'], {
        'skip-patterns': skipPatterns,
      })

      // Assert
      expect(MutationTestingService).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        engine,
        expect.objectContaining({
          skipPatterns: ['System\\.debug'],
        }),
        expect.anything()
      )
    })
  })
})
