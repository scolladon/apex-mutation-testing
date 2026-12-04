import {
  ApexLexer,
  ApexParser,
  CaseInsensitiveInputStream,
  CommonTokenStream,
  ParseTreeWalker,
} from 'apex-parser'
import { ArgumentPropagationMutator } from '../../src/mutator/argumentPropagationMutator.js'
import { MutationListener } from '../../src/mutator/mutationListener.js'
import { TypeDiscoverer } from '../../src/service/typeDiscoverer.js'
import { AliasTypeMatcher } from '../../src/service/typeMatcher.js'

describe('ArgumentPropagationMutator Integration', () => {
  const parseAndMutateTypeAware = async (
    code: string,
    coveredLines: Set<number>,
    knownTypes: string[] = []
  ) => {
    const lexer = new ApexLexer(new CaseInsensitiveInputStream('test', code))
    const tokenStream = new CommonTokenStream(lexer)
    const parser = new ApexParser(tokenStream)
    const tree = parser.compilationUnit()

    const typeDiscoverer = new TypeDiscoverer().withMatcher(
      new AliasTypeMatcher(
        knownTypes.map(apiName => ({ apiName, aliases: [] }))
      )
    )
    const typeRegistry = await typeDiscoverer.analyze(code)

    const mutator = new ArgumentPropagationMutator(typeRegistry)
    const listener = new MutationListener([mutator], coveredLines)

    ParseTreeWalker.DEFAULT.walk(listener, tree)
    return listener.getMutations()
  }

  describe('Given Apex code with method call having matching-type argument', () => {
    it('Then should generate mutation replacing call with argument', async () => {
      // Arrange
      const code = `
        public class TestClass {
          public String process(String s) { return s; }
          public void test() {
            String input = 'hello';
            String result = process(input);
          }
        }
      `

      // Act
      const mutations = await parseAndMutateTypeAware(code, new Set([6]))

      // Assert
      const argMutations = mutations.filter(
        m => m.mutationName === 'ArgumentPropagationMutator'
      )
      expect(argMutations.length).toBe(1)
      expect(argMutations[0].replacement).toBe('input')
    })
  })

  describe('Given Apex code with method not in class', () => {
    it('Then should NOT generate mutations for unknown methods', async () => {
      // Arrange
      const code = `
        public class TestClass {
          public void test() {
            String result = unknownMethod('hello');
          }
        }
      `

      // Act
      const mutations = await parseAndMutateTypeAware(code, new Set([4]))

      // Assert
      const argMutations = mutations.filter(
        m => m.mutationName === 'ArgumentPropagationMutator'
      )
      expect(argMutations.length).toBe(0)
    })
  })

  describe('Given Apex code with method call on uncovered line', () => {
    it('Then should not generate mutations', async () => {
      // Arrange
      const code = `
        public class TestClass {
          public String process(String s) { return s; }
          public void test() {
            String result = process('hello');
          }
        }
      `

      // Act
      const mutations = await parseAndMutateTypeAware(code, new Set([3]))

      // Assert
      const argMutations = mutations.filter(
        m => m.mutationName === 'ArgumentPropagationMutator'
      )
      expect(argMutations.length).toBe(0)
    })
  })

  describe('Given a call whose matching argument holds spaced tokens', () => {
    it('Then should keep the source spacing in the replacement', async () => {
      // Arrange
      const code = `
        public class TestClass {
          public String name(String s) { return s; }
          public void test() {
            String r = name('a' + new T().s);
          }
        }
      `

      // Act
      const mutations = await parseAndMutateTypeAware(code, new Set([5]))

      // Assert
      expect(mutations.length).toBe(1)
      expect(mutations[0].replacement).toBe("'a' + new T().s")
    })
  })

  describe('Given a call whose argument type differs from the return type', () => {
    const CALL_LINE = 6
    interface Scenario {
      title: string
      declaration: string
      local: string
      call: string
      knownTypes: string[]
    }
    const scenarios: Scenario[] = [
      {
        title: 'lists of different element types',
        declaration: 'List<Id> f(List<Account> a) { return null; }',
        local: 'List<Account> accs = null;',
        call: 'List<Id> x = f(accs);',
        knownTypes: ['Account'],
      },
      {
        title: 'sets of different element types',
        declaration: 'Set<Id> f(Set<String> s) { return null; }',
        local: 'Set<String> names = null;',
        call: 'Set<Id> x = f(names);',
        knownTypes: [],
      },
      {
        title: 'maps of different value types',
        declaration: 'Map<Id, Account> f(Map<Id, Contact> c) { return null; }',
        local: 'Map<Id, Contact> m = null;',
        call: 'Map<Id, Account> x = f(m);',
        knownTypes: ['Account', 'Contact'],
      },
      {
        title: 'distinct sObject types',
        declaration: 'Account f(Contact c) { return null; }',
        local: 'Contact c = null;',
        call: 'Account x = f(c);',
        knownTypes: ['Account', 'Contact'],
      },
      {
        title: 'distinct class types',
        declaration: 'Foo f(Bar b) { return null; }',
        local: 'Bar b = null;',
        call: 'Foo x = f(b);',
        knownTypes: ['Foo', 'Bar'],
      },
      {
        title: 'distinct unresolved class types',
        declaration: 'Zed f(Qux q) { return null; }',
        local: 'Qux q = null;',
        call: 'Zed x = f(q);',
        knownTypes: [],
      },
      {
        title: 'a void call statement over an unresolved class type',
        declaration: 'void f(Qux q) { }',
        local: 'Qux q = null;',
        call: 'f(q);',
        knownTypes: [],
      },
      {
        title: 'a dot call over lists of different element types',
        declaration: 'List<Id> f(List<Account> a) { return null; }',
        local: 'List<Account> accs = null;',
        call: 'List<Id> x = this.f(accs);',
        knownTypes: ['Account'],
      },
      {
        title: 'an Id return and a String argument',
        declaration: 'Id f(String s) { return null; }',
        local: "String s = 'a';",
        call: 'Id x = f(s);',
        knownTypes: [],
      },
    ]

    it.each(scenarios)('Then should not propagate $title', async scenario => {
      // Arrange
      const code = `
        public class TestClass {
          public ${scenario.declaration}
          public void test() {
            ${scenario.local}
            ${scenario.call}
          }
        }
      `

      // Act
      const mutations = await parseAndMutateTypeAware(
        code,
        new Set([CALL_LINE]),
        scenario.knownTypes
      )

      // Assert
      const argMutations = mutations.filter(
        m => m.mutationName === 'ArgumentPropagationMutator'
      )
      expect(argMutations.length).toBe(0)
    })
  })

  describe('Given a call whose argument type equals the return type', () => {
    const CALL_LINE = 6
    interface Scenario {
      title: string
      declaration: string
      local: string
      call: string
      replacement: string
      knownTypes: string[]
    }
    const scenarios: Scenario[] = [
      {
        title: 'a list of the same element type',
        declaration: 'List<Account> f(List<Account> a) { return a; }',
        local: 'List<Account> accs = null;',
        call: 'List<Account> x = f(accs);',
        replacement: 'accs',
        knownTypes: ['Account'],
      },
      {
        title: 'a list declared with another letter case',
        declaration: 'List<Account> f(List<Account> a) { return a; }',
        local: 'LIST<ACCOUNT> accs = null;',
        call: 'List<Account> x = f(accs);',
        replacement: 'accs',
        knownTypes: ['Account'],
      },
      {
        title: 'an array argument into a list return',
        declaration: 'List<Account> f(Account[] a) { return null; }',
        local: 'Account[] accs = null;',
        call: 'List<Account> x = f(accs);',
        replacement: 'accs',
        knownTypes: ['Account'],
      },
      {
        title: 'an Integer argument into an Integer return',
        declaration: 'Integer f(Integer i) { return i; }',
        local: 'Integer n = 1;',
        call: 'Integer x = f(n);',
        replacement: 'n',
        knownTypes: [],
      },
      {
        title: 'a class argument into the same class return',
        declaration: 'Foo f(Foo a) { return a; }',
        local: 'Foo a = null;',
        call: 'Foo x = f(a);',
        replacement: 'a',
        knownTypes: ['Foo'],
      },
    ]

    it.each(scenarios)('Then should propagate $title', async scenario => {
      // Arrange
      const code = `
        public class TestClass {
          public ${scenario.declaration}
          public void test() {
            ${scenario.local}
            ${scenario.call}
          }
        }
      `

      // Act
      const mutations = await parseAndMutateTypeAware(
        code,
        new Set([CALL_LINE]),
        scenario.knownTypes
      )

      // Assert
      const argMutations = mutations.filter(
        m => m.mutationName === 'ArgumentPropagationMutator'
      )
      expect(argMutations.length).toBe(1)
      expect(argMutations[0].replacement).toBe(scenario.replacement)
    })
  })
})
