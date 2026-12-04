import { ParseTreeWalker } from 'apex-parser'
import type { BaseListener } from '../../src/mutator/baseListener.js'
import { MutationListener } from '../../src/mutator/mutationListener.js'
import { UnaryOperatorInsertionMutator } from '../../src/mutator/unaryOperatorInsertionMutator.js'
import { TypeDiscoverer } from '../../src/service/typeDiscoverer.js'
import { AliasTypeMatcher } from '../../src/service/typeMatcher.js'
import type { TypeRegistry } from '../../src/type/TypeRegistry.js'

describe('Member scope resolution', () => {
  const mutate = async (
    code: string,
    coveredLines: Set<number>,
    build: (r: TypeRegistry) => BaseListener[],
    knownTypes: string[] = []
  ) => {
    const matcher = new AliasTypeMatcher(
      knownTypes.map(apiName => ({ apiName, aliases: [] }))
    )
    const { typeRegistry, tree } = await new TypeDiscoverer()
      .withMatcher(matcher)
      .analyzeFull(code)
    const listener = new MutationListener(build(typeRegistry), coveredLines)
    ParseTreeWalker.DEFAULT.walk(listener, tree)
    return listener.getMutations()
  }

  const OVERLOADS = `public class Sample {
  public void debug(Object o) {}
  public void m(String s) {
    debug(s);
  }
  public void m(Integer s) {
    debug(s);
  }
}`
  const STRING_OVERLOAD_LINE = 4
  const INTEGER_OVERLOAD_LINE = 7

  const unaryOn = (line: number) =>
    mutate(OVERLOADS, new Set([line]), r => [
      new UnaryOperatorInsertionMutator(r),
    ]).then(ms =>
      ms.filter(m => m.mutationName === 'UnaryOperatorInsertionMutator')
    )

  describe('Given overloads sharing a parameter name with different types', () => {
    it('When mutating the String overload, Then no unary operator is inserted', async () => {
      // Arrange
      // Act
      const result = await unaryOn(STRING_OVERLOAD_LINE)

      // Assert
      expect(result).toHaveLength(0)
    })

    it('When mutating the Integer overload, Then unary operators are inserted', async () => {
      // Arrange
      // Act
      const result = await unaryOn(INTEGER_OVERLOAD_LINE)

      // Assert
      expect(result).toHaveLength(4)
    })
  })
})
