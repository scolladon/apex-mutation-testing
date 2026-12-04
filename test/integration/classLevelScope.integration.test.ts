import { ParseTreeWalker } from 'apex-parser'
import { ArgumentPropagationMutator } from '../../src/mutator/argumentPropagationMutator.js'
import { ArithmeticOperatorDeletionMutator } from '../../src/mutator/arithmeticOperatorDeletionMutator.js'
import { ArithmeticOperatorMutator } from '../../src/mutator/arithmeticOperatorMutator.js'
import type { BaseListener } from '../../src/mutator/baseListener.js'
import { MutationListener } from '../../src/mutator/mutationListener.js'
import { NakedReceiverMutator } from '../../src/mutator/nakedReceiverMutator.js'
import { NonVoidMethodCallMutator } from '../../src/mutator/nonVoidMethodCallMutator.js'
import { UnaryOperatorInsertionMutator } from '../../src/mutator/unaryOperatorInsertionMutator.js'
import { TypeDiscoverer } from '../../src/service/typeDiscoverer.js'
import { AliasTypeMatcher } from '../../src/service/typeMatcher.js'
import type { TypeRegistry } from '../../src/type/TypeRegistry.js'

describe('Class-level scope resolution', () => {
  const sut = async (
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
    sut(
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
    sut(code, new Set([2]), r => [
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
      expect(result.map(m => m.replacement)).toEqual([
        '-',
        '*',
        '/',
        'base',
        'extra',
      ])
    })
  })
  const only = (name: string) => (code: string, line: number) =>
    sut(code, new Set([line]), r => [
      new ArgumentPropagationMutator(r),
      new NakedReceiverMutator(r),
    ]).then(ms => ms.filter(m => m.mutationName === name))

  describe('Given a field initializer calling a method with a same-typed field', () => {
    it('When mutating, Then the argument replaces the call', async () => {
      // Arrange
      const code = `public class Sample {
  static Integer seed = 1;
  static Integer identity(Integer v) { return v; }
  static Integer copy = identity(seed);
}`

      // Act
      const result = await only('ArgumentPropagationMutator')(code, 4)

      // Assert
      expect(result.map(m => m.replacement)).toEqual(['seed'])
    })
  })

  describe('Given a field initializer calling a same-typed method on a field receiver', () => {
    it('When mutating, Then the receiver replaces the call', async () => {
      // Arrange
      const code = `public class Sample {
  public static String toUpperCase() { return ''; }
  static String raw = 'a';
  static String upper = raw.toUpperCase();
}`

      // Act
      const result = await only('NakedReceiverMutator')(code, 4)

      // Assert
      expect(result.map(m => m.replacement)).toEqual(['raw'])
    })
  })

  describe('Given a static block assigning a method call to a field', () => {
    it('When mutating, Then the call is replaced by the field default', async () => {
      // Arrange
      const code = `public class Sample {
  static Integer total;
  static Integer compute() { return 1; }
  static {
    total = compute();
  }
}`

      // Act
      const result = await sut(code, new Set([5]), r => [
        new NonVoidMethodCallMutator(r),
      ])

      // Assert
      expect(result.map(m => m.replacement)).toEqual(['0'])
    })
  })
})
