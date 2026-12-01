import { findDisabledMutations } from '../../src/service/disabledMutations.js'
import {
  MutantGenerator,
  registeredMutatorNames,
} from '../../src/service/mutantGenerator.js'
import { TypeDiscoverer } from '../../src/service/typeDiscoverer.js'
import { keyEchoingMessages } from '../utils/testUtil.js'

const CLASS_WITH_DIRECTIVE = `public class Sample {
    public static Boolean run(Integer a, Integer b) {
        // apex-mutation-testing disable next-line BoundaryCondition
        if (a < b) { return true; }
        return false;
    }
}`

describe('Disabled mutations found on generated mutations', () => {
  it('Given a next-line directive naming BoundaryCondition above a comparison, When mutations are generated and searched, Then only the boundary mutations of that line are disabled', async () => {
    // Arrange
    const lines = new Set([1, 2, 3, 4, 5, 6, 7])
    const { typeRegistry, tree, tokenStream } = await new TypeDiscoverer(
      []
    ).analyzeFull(CLASS_WITH_DIRECTIVE)
    const { mutations } = new MutantGenerator(keyEchoingMessages()).compute(
      CLASS_WITH_DIRECTIVE,
      lines,
      typeRegistry,
      undefined,
      [],
      undefined,
      { tree, tokenStream }
    )

    // Act
    const result = findDisabledMutations(
      mutations,
      tokenStream,
      registeredMutatorNames()
    )

    // Assert
    const disabled = [...result.disabled.keys()]
    expect(disabled.length).toBeGreaterThan(0)
    expect(
      disabled.every(
        m =>
          m.mutationName === 'BoundaryConditionMutator' &&
          m.target.startToken.line === 4
      )
    ).toBe(true)
    expect(
      mutations.filter(
        m =>
          m.mutationName === 'BoundaryConditionMutator' &&
          m.target.startToken.line === 4
      )
    ).toEqual(disabled)
    expect(result.problems).toEqual([])
  })
})
