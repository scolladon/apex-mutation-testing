import * as fs from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import { Messages } from '@salesforce/core'
import type { FlowMutant, FlowMutationResult } from '../../../src/flow/types.js'
import { FlowHTMLReporter } from '../../../src/reporter/FlowHTMLReporter.js'
import { recordTriggeredFlowXml } from '../../utils/flowFixtures.js'

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url)
const messages = Messages.loadMessages(
  'apex-mutation-testing',
  'apex.mutation.flow.run'
)

const mutant = (overrides: Partial<FlowMutant> = {}): FlowMutant => ({
  id: 'FLOW-MUT-1',
  mutatorName: 'RecordTriggerTypeMutator',
  elementName: '$Start',
  description: "Changed recordTriggerType from 'Create' to 'Update'",
  edits: [{ start: 1, end: 2, replacement: 'Update' }],
  anchor: { start: 1, end: 2 },
  status: 'Killed',
  killedBy: ['Sets_Rating'],
  location: { start: { line: 7, column: 28 }, end: { line: 7, column: 34 } },
  replacement: 'Update',
  ...overrides,
})

const result = (mutants: FlowMutant[]): FlowMutationResult => ({
  flowApiName: 'Account_After',
  sourceXml: recordTriggeredFlowXml(),
  testNames: ['Sets_Rating', 'Keeps_Rating'],
  mutants,
})

const readReportData = async (dir: string) => {
  const html = await fs.readFile(path.join(dir, 'index.html'), 'utf8')
  const json = html.match(
    /<script id="mutation-report-data" type="application\/json">(.*)<\/script>/
  )![1]
  return JSON.parse(json)
}

describe('FlowHTMLReporter', () => {
  let cwd: string
  let reportDir: string

  beforeEach(async () => {
    cwd = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), 'flow-report-'))
    )
    reportDir = path.join(cwd, 'mutations')
    await fs.mkdir(reportDir)
    vi.spyOn(process, 'cwd').mockReturnValue(cwd)
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await fs.rm(cwd, { recursive: true, force: true })
  })

  it.each([
    [
      'outside the working directory',
      '..',
      "Report directory '..' resolves outside",
    ],
  ])(
    'Given a report directory %s, When checked before the run, Then it is refused',
    async (_label, dir, message) => {
      // Act & Assert
      await expect(
        new FlowHTMLReporter(messages).assertReportDirAllowed(dir)
      ).rejects.toThrow(message)
    }
  )

  it('Given the report directory, When checked before the run, Then it is accepted', async () => {
    // Act & Assert
    await expect(
      new FlowHTMLReporter(messages).assertReportDirAllowed('mutations')
    ).resolves.toBeUndefined()
  })

  it('Given mutants, When reported, Then each maps onto the shared schema with its exact location', async () => {
    // Arrange
    const sut = new FlowHTMLReporter(messages)

    // Act
    await sut.generateReport(
      result([
        mutant(),
        mutant({ id: 'FLOW-MUT-2', status: 'Survived', killedBy: [] }),
        mutant({
          id: 'FLOW-MUT-3',
          status: 'CompileError',
          killedBy: undefined,
          statusReason: 'deploy refused',
        }),
        mutant({
          id: 'FLOW-MUT-4',
          status: 'RuntimeError',
          killedBy: undefined,
          statusReason: 'socket hang up',
        }),
        mutant({ id: 'FLOW-MUT-5', status: 'Pending', killedBy: undefined }),
      ]),
      'mutations'
    )

    // Assert
    const data = await readReportData(reportDir)
    const file = data.files['Account_After.flow-meta.xml']
    expect(data.schemaVersion).toBe('2.0.0')
    expect(file.language).toBe('xml')
    expect(file.source).toBe(recordTriggeredFlowXml())
    expect(file.mutants).toEqual([
      {
        id: 'FLOW-MUT-1',
        mutatorName: 'RecordTriggerTypeMutator',
        replacement: 'Update',
        description: "Changed recordTriggerType from 'Create' to 'Update'",
        status: 'Killed',
        static: false,
        coveredBy: ['Sets_Rating', 'Keeps_Rating'],
        killedBy: ['Sets_Rating'],
        testsCompleted: 1,
        location: {
          start: { line: 7, column: 28 },
          end: { line: 7, column: 34 },
        },
      },
      expect.objectContaining({
        id: 'FLOW-MUT-2',
        status: 'Survived',
        coveredBy: ['Sets_Rating', 'Keeps_Rating'],
        testsCompleted: 1,
      }),
      expect.objectContaining({
        id: 'FLOW-MUT-3',
        description: "Changed recordTriggerType from 'Create' to 'Update'",
        statusReason: 'deploy refused',
        testsCompleted: 0,
      }),
      expect.objectContaining({
        id: 'FLOW-MUT-4',
        statusReason: 'socket hang up',
        testsCompleted: 0,
      }),
      expect.objectContaining({ id: 'FLOW-MUT-5', testsCompleted: 0 }),
    ])
    expect(file.mutants[0]).not.toHaveProperty('statusReason')
    expect(file.mutants[1].killedBy).toBeUndefined()
    for (const notScored of file.mutants.slice(2)) {
      expect(notScored).not.toHaveProperty('coveredBy')
    }
    expect(data.testFiles).toEqual({
      'FlowTesting.Account_After': {
        tests: [
          { id: 'Sets_Rating', name: 'Sets_Rating' },
          { id: 'Keeps_Rating', name: 'Keeps_Rating' },
        ],
      },
    })
  })

  it('Given only excluded mutants, When reported, Then every one is embedded with its status and no score', async () => {
    // Arrange
    const sut = new FlowHTMLReporter(messages)

    // Act
    await sut.generateReport(
      result([
        mutant({
          id: 'FLOW-MUT-1',
          status: 'CompileError',
          killedBy: undefined,
          statusReason: 'deploy refused',
        }),
        mutant({
          id: 'FLOW-MUT-2',
          status: 'RuntimeError',
          killedBy: undefined,
          statusReason: 'socket hang up',
        }),
      ]),
      'mutations'
    )

    // Assert
    const data = await readReportData(reportDir)
    const statuses = data.files['Account_After.flow-meta.xml'].mutants.map(
      (embedded: { status: string }) => embedded.status
    )
    expect(statuses).toEqual(['CompileError', 'RuntimeError'])
    expect(JSON.stringify(data)).not.toMatch(/"(mutationScore|score)"/)
  })

  it('Given a report dir outside cwd, When reporting, Then it refuses', async () => {
    // Arrange — review proof
    const sut = new FlowHTMLReporter(messages)
    const outside = path.join(os.tmpdir(), 'escaped')

    // Act
    const run = sut.generateReport(result([]), path.relative(cwd, outside))

    // Assert
    await expect(run).rejects.toThrow(
      /resolves outside the current working directory/
    )
  })
})
