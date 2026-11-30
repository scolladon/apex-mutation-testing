import { readFileSync } from 'node:fs'

export const DATA_ISLAND_REGEX =
  /<script id="mutation-report-data" type="application\/json">([\s\S]+?)<\/script>/

export const parseReportData = (html, source) => {
  const match = html.match(DATA_ISLAND_REGEX)
  if (!match) {
    throw new Error(`No mutation-report-data script block in ${source}`)
  }
  return JSON.parse(match[1])
}

export const readReportData = path =>
  parseReportData(readFileSync(path, 'utf8'), path)

export const VOLATILE_PLACEHOLDER = 'E2E_TEST'

export const compareMutantOrder = (a, b) => {
  const lineDiff = a.location.start.line - b.location.start.line
  if (lineDiff !== 0) return lineDiff

  const colDiff = a.location.start.column - b.location.start.column
  if (colDiff !== 0) return colDiff

  const nameCmp = a.mutatorName.localeCompare(b.mutatorName)
  if (nameCmp !== 0) return nameCmp

  return a.replacement.localeCompare(b.replacement)
}

// The run timestamp baked into every mutant id differs on each run.
export const maskRunTimestamp = id => id.replace(/\d{13}/, VOLATILE_PLACEHOLDER)

const toTuple = mutant => [
  maskRunTimestamp(mutant.id),
  mutant.mutatorName,
  mutant.replacement,
  mutant.status,
]

// statusReason and source are left out on purpose: they differ legitimately
// between an aer run and an org run.
export const statusTuples = report =>
  Object.entries(report.files)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([, fileData]) =>
      [...fileData.mutants].sort(compareMutantOrder).map(toTuple)
    )

const sameTuple = (a, b) =>
  a !== undefined &&
  b !== undefined &&
  a.length === b.length &&
  a.every((value, i) => value === b[i])

export const diffStatusTuples = (expected, actual) =>
  Array.from(
    { length: Math.max(expected.length, actual.length) },
    (_, index) => ({
      index,
      expected: expected[index],
      actual: actual[index],
    })
  ).filter(({ expected: e, actual: a }) => !sameTuple(e, a))
