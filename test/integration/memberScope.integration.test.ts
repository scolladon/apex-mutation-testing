import { ParseTreeWalker } from 'apex-parser'
import { ArgumentPropagationMutator } from '../../src/mutator/argumentPropagationMutator.js'
import { ArithmeticOperatorMutator } from '../../src/mutator/arithmeticOperatorMutator.js'
import type { BaseListener } from '../../src/mutator/baseListener.js'
import { MutationListener } from '../../src/mutator/mutationListener.js'
import { NonVoidMethodCallMutator } from '../../src/mutator/nonVoidMethodCallMutator.js'
import { UnaryOperatorInsertionMutator } from '../../src/mutator/unaryOperatorInsertionMutator.js'
import { TypeDiscoverer } from '../../src/service/typeDiscoverer.js'
import { AliasTypeMatcher } from '../../src/service/typeMatcher.js'
import type { ApexMutation } from '../../src/type/ApexMutation.js'
import type { TypeRegistry } from '../../src/type/TypeRegistry.js'

describe('Member scope resolution', () => {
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
    sut(OVERLOADS, new Set([line]), r => [
      new UnaryOperatorInsertionMutator(r),
    ]).then(ms =>
      ms.filter(m => m.mutationName === 'UnaryOperatorInsertionMutator')
    )

  describe('Given overloads sharing a parameter name with different types', () => {
    it('When mutating the String overload, Then no unary operator is inserted', async () => {
      // Act
      const result = await unaryOn(STRING_OVERLOAD_LINE)

      // Assert
      expect(result).toHaveLength(0)
    })

    it('When mutating the Integer overload, Then unary operators are inserted', async () => {
      // Act
      const result = await unaryOn(INTEGER_OVERLOAD_LINE)

      // Assert
      expect(result).toHaveLength(4)
    })
  })

  describe('Given constructors', () => {
    const named = (mutationName: string) => (ms: ApexMutation[]) =>
      ms.filter(m => m.mutationName === mutationName)

    const unaryIn = (code: string, line: number) =>
      sut(code, new Set([line]), r => [
        new UnaryOperatorInsertionMutator(r),
      ]).then(named('UnaryOperatorInsertionMutator'))

    it('When assigning a reference-typed constructor parameter, Then no unary operator is inserted', async () => {
      // Arrange
      const code = `public class C {
  ApexJobFactory factory;
  public C(ApexJobFactory jobFactory) {
    this.factory = jobFactory;
  }
}`

      // Act
      const result = await unaryIn(code, 4)

      // Assert
      expect(result).toHaveLength(0)
    })

    describe('inner class constructor', () => {
      const code = `public class Outer {
  public void debug(Object o) {}
  public class Inner {
    public Inner(ApexJobFactory f, Integer i) {
      debug(f);
      debug(i);
    }
  }
}`

      it('When mutating a reference-typed parameter, Then no unary operator is inserted', async () => {
        // Arrange
        // Act
        const result = await unaryIn(code, 5)

        // Assert
        expect(result).toHaveLength(0)
      })

      it('When mutating an Integer parameter, Then unary operators are inserted', async () => {
        // Arrange
        // Act
        const result = await unaryIn(code, 6)

        // Assert
        expect(result).toHaveLength(4)
      })
    })

    describe('overloaded constructors sharing a parameter name', () => {
      const code = `public class C {
  public void debug(Object o) {}
  public C(String s) {
    debug(s);
  }
  public C(Integer s) {
    debug(s);
  }
}`

      it('When mutating the String overload, Then no unary operator is inserted', async () => {
        // Arrange
        // Act
        const result = await unaryIn(code, 4)

        // Assert
        expect(result).toHaveLength(0)
      })

      it('When mutating the Integer overload, Then unary operators are inserted', async () => {
        // Arrange
        // Act
        const result = await unaryIn(code, 7)

        // Assert
        expect(result).toHaveLength(4)
      })
    })

    it('When concatenating String constructor parameters, Then no arithmetic mutant is emitted', async () => {
      // Arrange
      const code = `public class C {
  String label;
  public C(String a, String b) {
    label = a + b;
  }
}`

      // Act
      const result = await sut(code, new Set([4]), r => [
        new ArithmeticOperatorMutator(r),
      ]).then(named('ArithmeticOperatorMutator'))

      // Assert
      expect(result).toHaveLength(0)
    })

    it('When passing a List constructor parameter to a same-typed method, Then the argument is propagated', async () => {
      // Arrange
      const code = `public class C {
  List<Account> keep(List<Account> a) { return a; }
  public C(List<Account> accs) {
    List<Account> kept = keep(accs);
  }
}`

      // Act
      const result = await sut(
        code,
        new Set([4]),
        r => [new ArgumentPropagationMutator(r)],
        ['Account']
      ).then(named('ArgumentPropagationMutator'))

      // Assert
      expect(result.map(m => m.replacement)).toEqual(['accs'])
    })

    it('When assigning a non-void call result in a constructor, Then a replacement mutant is emitted', async () => {
      // Arrange
      const code = `public class C {
  Integer x;
  Integer make() { return 1; }
  public C() {
    x = make();
  }
}`

      // Act
      const result = await sut(code, new Set([5]), r => [
        new NonVoidMethodCallMutator(r),
      ]).then(named('NonVoidMethodCallMutator'))

      // Assert
      expect(result.map(m => m.replacement)).toEqual(['0'])
    })
  })
})
