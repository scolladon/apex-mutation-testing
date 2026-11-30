import { describe, expect, it } from 'vitest'
import {
  diffStatusTuples,
  parseReportData,
  readReportData,
  statusTuples,
} from '../../../tooling/e2eReportData.mjs'

const island = (json: string) =>
  `<html><script id="mutation-report-data" type="application/json">${json}</script></html>`

describe('parseReportData', () => {
  const sut = parseReportData

  it('Given html with the data island, When parsing, Then returns the report', () => {
    // Arrange
    const html = island('{"files":{}}')

    // Act
    const result = sut(html, 'a.html')

    // Assert
    expect(result).toEqual({ files: {} })
  })

  it('Given html without the data island, When parsing, Then throws naming the source', () => {
    // Arrange
    const html = '<html></html>'

    // Act
    const act = () => sut(html, 'missing.html')

    // Assert
    expect(act).toThrow('No mutation-report-data script block in missing.html')
  })
})

const mutant = (
  id: string,
  line: number,
  column: number,
  mutatorName: string,
  replacement: string,
  status = 'Killed',
  statusReason = ''
) => ({
  id,
  location: { start: { line, column } },
  mutatorName,
  replacement,
  status,
  statusReason,
})

const reportOf = (mutants: unknown[]) => ({
  files: { 'Mutation.cls': { mutants } },
})

describe('statusTuples', () => {
  const sut = statusTuples

  it('Given mutants in generation order with timestamped ids, When masking, Then sorts them and masks the timestamp', () => {
    // Arrange
    const report = reportOf([
      mutant('M-3-1-1700000000000', 3, 1, 'B', 'x'),
      mutant('M-1-9-1700000000000', 1, 9, 'A', 'y'),
      mutant('M-1-2-1700000000000', 1, 2, 'Z', 'z'),
      mutant('M-1-2-1700000000000', 1, 2, 'A', 'w', 'Survived'),
    ])

    // Act
    const result = sut(report)

    // Assert
    expect(result).toEqual([
      ['M-1-2-E2E_TEST', 'A', 'w', 'Survived'],
      ['M-1-2-E2E_TEST', 'Z', 'z', 'Killed'],
      ['M-1-9-E2E_TEST', 'A', 'y', 'Killed'],
      ['M-3-1-E2E_TEST', 'B', 'x', 'Killed'],
    ])
  })

  it('Given a report, When masking, Then the input mutants are not reordered', () => {
    // Arrange
    const mutants = [
      mutant('b-1700000000000', 2, 1, 'A', 'x'),
      mutant('a-1700000000000', 1, 1, 'A', 'x'),
    ]

    // Act
    sut(reportOf(mutants))

    // Assert
    expect(mutants.map(m => m.id)).toEqual([
      'b-1700000000000',
      'a-1700000000000',
    ])
  })

  it('Given the committed snapshot, When masking, Then yields one tuple per mutant', () => {
    // Arrange
    const report = readReportData('test/e2e/index.html')

    // Act
    const result = sut(report)

    // Assert
    expect(result).toHaveLength(57)
  })

  it('Given files listed in reverse key order, When masking, Then tuples follow the file key order', () => {
    // Arrange
    const report = {
      files: {
        'Zeta.cls': { mutants: [mutant('z-1700000000000', 1, 1, 'A', 'x')] },
        'Alpha.cls': { mutants: [mutant('a-1700000000000', 9, 9, 'A', 'x')] },
      },
    }

    // Act
    const result = sut(report)

    // Assert
    expect(result.map(([id]) => id)).toEqual(['a-E2E_TEST', 'z-E2E_TEST'])
  })
})

describe('diffStatusTuples', () => {
  const sut = diffStatusTuples
  const base = [
    ['a', 'M', 'r', 'Killed'],
    ['b', 'M', 'r', 'Killed'],
  ]

  it('Given equal sequences, When diffing, Then reports nothing', () => {
    // Act
    const result = sut(base, structuredClone(base))

    // Assert
    expect(result).toEqual([])
  })

  it('Given one changed status, When diffing, Then reports that index with both tuples', () => {
    // Arrange
    const actual = [base[0], ['b', 'M', 'r', 'RuntimeError']]

    // Act
    const result = sut(base, actual)

    // Assert
    expect(result).toEqual([{ index: 1, expected: base[1], actual: actual[1] }])
  })

  it('Given a shorter actual, When diffing, Then reports the trailing index with an undefined actual', () => {
    // Act
    const result = sut(base, [base[0]])

    // Assert
    expect(result).toEqual([{ index: 1, expected: base[1], actual: undefined }])
  })

  it('Given a longer actual, When diffing, Then reports the trailing index with an undefined expected', () => {
    // Act
    const result = sut([base[0]], base)

    // Assert
    expect(result).toEqual([{ index: 1, expected: undefined, actual: base[1] }])
  })

  it('Given reports differing only in statusReason, When comparing canonical forms, Then reports nothing', () => {
    // Arrange
    const a = reportOf([
      mutant('m-1700000000000', 1, 1, 'A', 'x', 'Killed', 'r1'),
    ])
    const b = reportOf([
      mutant('m-1700000000001', 1, 1, 'A', 'x', 'Killed', 'r2'),
    ])

    // Act
    const result = sut(statusTuples(a), statusTuples(b))

    // Assert
    expect(result).toEqual([])
  })
})
