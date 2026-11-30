import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  DATA_ISLAND_REGEX,
  parseReportData,
} from '../../../tooling/e2eReportData.mjs'

const SNAPSHOT = 'test/e2e/index.html'
const CLI = 'tooling/compare-e2e-statuses.mjs'

const run = (...args: string[]) =>
  spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' })

describe('compare-e2e-statuses', () => {
  let dir: string
  const html = readFileSync(SNAPSHOT, 'utf8')
  const report = parseReportData(html, SNAPSHOT)

  const writeVariant = (name: string, mutate: (r: typeof report) => void) => {
    const copy = structuredClone(report)
    mutate(copy)
    const path = join(dir, name)
    writeFileSync(
      path,
      html.replace(
        DATA_ISLAND_REGEX,
        () =>
          `<script id="mutation-report-data" type="application/json">${JSON.stringify(copy)}</script>`
      )
    )
    return path
  }

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'e2e-compare-'))
  })

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('Given the snapshot against itself, When comparing, Then exits 0 reporting the match', () => {
    // Act
    const result = run(SNAPSHOT, SNAPSHOT)

    // Assert
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('57 mutants match')
  })

  it('Given one flipped status, When comparing, Then exits 1 naming the index and both tuples', () => {
    // Arrange
    const actual = writeVariant('flipped.html', r => {
      r.files['Mutation.cls'].mutants[0].status = 'RuntimeError'
    })

    // Act
    const result = run(SNAPSHOT, actual)

    // Assert
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(
      'mutant 0: expected ["Mutation-2-11-10-E2E_TEST","MemberVariableMutator","label","Survived"] but got ["Mutation-2-11-10-E2E_TEST","MemberVariableMutator","label","RuntimeError"]'
    )
    expect(result.stderr).toContain('1 of 57 mutants differ from')
  })

  it('Given a raw-order timestamped report, When comparing with its normalised form, Then exits 0', () => {
    // Arrange
    const actual = writeVariant('raw.html', r => {
      const file = r.files['Mutation.cls']
      file.mutants.reverse()
      for (const m of file.mutants) {
        m.id = m.id.replace('E2E_TEST', '1700000000000')
      }
    })

    // Act
    const result = run(SNAPSHOT, actual)

    // Assert
    expect(result.status).toBe(0)
  })

  it('Given no arguments, When comparing, Then exits 2 with usage', () => {
    // Act
    const result = run()

    // Assert
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('Usage')
  })

  it('Given an expected report without mutants, When comparing, Then exits 1', () => {
    // Arrange
    const empty = writeVariant('empty.html', r => {
      r.files['Mutation.cls'].mutants = []
    })

    // Act
    const result = run(empty, SNAPSHOT)

    // Assert
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('expected report holds no mutants')
  })
})
