import {
  diffStatusTuples,
  readReportData,
  statusTuples,
} from './e2eReportData.mjs'

const [expectedPath, actualPath] = process.argv.slice(2)

const fail = (message, exitCode = 1) => {
  process.stderr.write(`${message}\n`)
  process.exitCode = exitCode
}

const compare = () => {
  const expected = statusTuples(readReportData(expectedPath))
  const actual = statusTuples(readReportData(actualPath))

  if (expected.length === 0) {
    return fail('expected report holds no mutants')
  }

  const differences = diffStatusTuples(expected, actual)
  if (differences.length === 0) {
    console.log(
      `${expected.length} mutants match ${expectedPath}, status for status`
    )
    return
  }

  for (const { index, expected: e, actual: a } of differences) {
    process.stderr.write(
      `mutant ${index}: expected ${JSON.stringify(e)} but got ${JSON.stringify(a)}\n`
    )
  }
  fail(
    `${differences.length} of ${expected.length} mutants differ from ${expectedPath}`
  )
}

if (expectedPath && actualPath) {
  compare()
} else {
  fail('Usage: compare-e2e-statuses.mjs <expected.html> <actual.html>', 2)
}
