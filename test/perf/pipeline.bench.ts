import { describe, test } from 'vitest'
import { MutantGenerator } from '../../src/service/mutantGenerator.js'
import { TypeDiscoverer } from '../../src/service/typeDiscoverer.js'
import { keyEchoingMessages } from '../utils/testUtil.js'
import {
  generateApexClass,
  generateCoveredLines,
} from './fixtures/generateFixtures.js'

const sizes = ['small', 'medium', 'large'] as const

for (const size of sizes) {
  const classContent = generateApexClass(size)
  const coveredLines = generateCoveredLines(size)
  const generator = new MutantGenerator(keyEchoingMessages())

  describe(`pipeline-${size}`, () => {
    test(`pipeline-${size}-compute-mutations`, async ({ bench }) => {
      await bench(`pipeline-${size}-compute-mutations`, () => {
        generator.compute(classContent, coveredLines)
      }).run()
    })

    test(`pipeline-${size}-type-discovery`, async ({ bench }) => {
      await bench(`pipeline-${size}-type-discovery`, async () => {
        const discoverer = new TypeDiscoverer()
        await discoverer.analyze(classContent)
      }).run()
    })
  })
}

describe('pipeline-mutation-apply', () => {
  const classContent = generateApexClass('medium')
  const coveredLines = generateCoveredLines('medium')
  const generator = new MutantGenerator(keyEchoingMessages())
  const { mutations, tokenStream } = generator.compute(
    classContent,
    coveredLines
  )

  test('pipeline-apply-all-mutations', async ({ bench }) => {
    await bench('pipeline-apply-all-mutations', () => {
      for (const mutation of mutations) {
        generator.mutate(mutation, tokenStream)
      }
    }).run()
  })
})
