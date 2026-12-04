import { ParseTreeWalker } from 'apex-parser'
import { ArithmeticOperatorDeletionMutator } from '../../src/mutator/arithmeticOperatorDeletionMutator.js'
import { ArithmeticOperatorMutator } from '../../src/mutator/arithmeticOperatorMutator.js'
import type { BaseListener } from '../../src/mutator/baseListener.js'
import { MutationListener } from '../../src/mutator/mutationListener.js'
import { UnaryOperatorInsertionMutator } from '../../src/mutator/unaryOperatorInsertionMutator.js'
import { TypeDiscoverer } from '../../src/service/typeDiscoverer.js'
import { AliasTypeMatcher } from '../../src/service/typeMatcher.js'
import type { TypeRegistry } from '../../src/type/TypeRegistry.js'

describe('Class-level scope resolution', () => {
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

  const staticBlockClass = (statement: string) => `public class Sample {
  static ApexJobFactory factory;
  static Integer count;
  static void debug(Object o) {}
  static {
    ${statement}
  }
}`
  const STATEMENT_LINE = 6

  const unary = (code: string) =>
    mutate(
      code,
      new Set([STATEMENT_LINE]),
      r => [new UnaryOperatorInsertionMutator(r)],
      ['ApexJobFactory']
    ).then(ms =>
      ms.filter(m => m.mutationName === 'UnaryOperatorInsertionMutator')
    )

  describe('Given a static block passing a non-numeric field', () => {
    it('When mutating, Then no unary operator is inserted', async () => {
      // Arrange
      const code = staticBlockClass('debug(factory);')

      // Act
      const result = await unary(code)

      // Assert
      expect(result).toHaveLength(0)
    })
  })

  describe('Given a static block passing a numeric field', () => {
    it('When mutating, Then unary operators are inserted', async () => {
      // Arrange
      const code = staticBlockClass('debug(count);')

      // Act
      const result = await unary(code)

      // Assert
      expect(result).toHaveLength(4)
    })
  })

  const arithmetic = (code: string) =>
    mutate(code, new Set([2]), r => [
      new ArithmeticOperatorMutator(r),
      new ArithmeticOperatorDeletionMutator(r),
    ]).then(ms =>
      ms.filter(
        m =>
          m.mutationName === 'ArithmeticOperatorMutator' ||
          m.mutationName === 'ArithmeticOperatorDeletionMutator'
      )
    )

  describe('Given a field initializer concatenating String fields', () => {
    it('When mutating, Then no arithmetic mutant is produced', async () => {
      // Arrange
      const code = `public class Sample {
  String fullName = firstName + lastName;
  String firstName = 'a';
  String lastName = 'b';
}`

      // Act
      const result = await arithmetic(code)

      // Assert
      expect(result).toHaveLength(0)
    })
  })

  describe('Given a field initializer adding Integer fields', () => {
    it('When mutating, Then arithmetic mutants are produced', async () => {
      // Arrange
      const code = `public class Sample {
  Integer total = base + extra;
  Integer base = 1;
  Integer extra = 2;
}`

      // Act
      const result = await arithmetic(code)

      // Assert
      expect(result.length).toBeGreaterThan(0)
    })
  })
})
