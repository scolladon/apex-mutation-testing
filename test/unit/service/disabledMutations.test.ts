import { Token } from 'antlr4ts'
import {
  ApexLexer,
  ApexParser,
  CaseInsensitiveInputStream,
  CommonTokenStream,
} from 'apex-parser'
import { findDisabledMutations } from '../../../src/service/disabledMutations.js'
import type { RegisteredMutation } from '../../../src/service/mutantGenerator.js'

const NAMES = [
  'BoundaryCondition',
  'NullReturn',
  'TrueReturn',
  'EqualityCondition',
]
const D = '// apex-mutation-testing'

const tokenStreamOf = (source: string): CommonTokenStream => {
  const stream = new CommonTokenStream(
    new ApexLexer(new CaseInsensitiveInputStream('other', source))
  )
  new ApexParser(stream).compilationUnit()
  return stream
}

const mutationOn = (
  stream: CommonTokenStream,
  line: number,
  registryName: string
): RegisteredMutation => {
  const startToken = stream
    .getTokens()
    .find(t => t.line === line && t.channel === Token.DEFAULT_CHANNEL)!
  return {
    mutationName: `${registryName}Mutator`,
    registryName,
    replacement: '',
    target: { startToken, endToken: startToken, text: startToken.text! },
  }
}

const classOf = (...lines: string[]): string =>
  ['public class A {', ...lines, '}'].join('\n')

describe('findDisabledMutations', () => {
  describe('Given a next-line directive', () => {
    it('Given a directive naming one mutator, When finding, Then only that mutator on the next code line is disabled with the directive line', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(`${D} disable next-line BoundaryCondition`, 'if (a < b) {}')
      )
      const boundary = mutationOn(stream, 3, 'BoundaryCondition')
      const equality = mutationOn(stream, 3, 'EqualityCondition')

      // Act
      const result = findDisabledMutations([boundary, equality], stream, NAMES)

      // Assert
      expect([...result.disabled.entries()]).toEqual([
        [boundary, { line: 2, reason: undefined }],
      ])
      expect(result.problems).toEqual([])
    })

    it('Given a blank line and a comment-only line before the code, When finding, Then the code line is the target', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(
          `${D} disable next-line NullReturn`,
          '',
          '// just a note',
          'return null;'
        )
      )
      const mutation = mutationOn(stream, 5, 'NullReturn')

      // Act
      const result = findDisabledMutations([mutation], stream, NAMES)

      // Assert
      expect(result.disabled.has(mutation)).toBe(true)
    })

    it('Given a lowercase directive name, When finding, Then it matches the registry spelling', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(`${D} disable next-line boundarycondition`, 'if (a < b) {}')
      )
      const mutation = mutationOn(stream, 3, 'BoundaryCondition')

      // Act
      const result = findDisabledMutations([mutation], stream, NAMES)

      // Assert
      expect(result.disabled.has(mutation)).toBe(true)
      expect(result.problems).toEqual([])
    })

    it('Given two stacked next-line directives with reasons, When finding, Then the later reason wins', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(
          `${D} disable next-line NullReturn: one`,
          `${D} disable next-line NullReturn: two`,
          'return null;'
        )
      )
      const mutation = mutationOn(stream, 4, 'NullReturn')

      // Act
      const result = findDisabledMutations([mutation], stream, NAMES)

      // Assert
      expect(result.disabled.get(mutation)).toEqual({ line: 3, reason: 'two' })
    })

    it('Given a next-line directive with no code after it, When finding, Then nothing is disabled and nothing is reported', () => {
      // Arrange
      const stream = tokenStreamOf(
        `public class A {\nInteger x;\n}\n${D} disable next-line all`
      )
      const mutation = mutationOn(stream, 2, 'NullReturn')

      // Act
      const result = findDisabledMutations([mutation], stream, NAMES)

      // Assert
      expect(result.disabled.size).toBe(0)
      expect(result.problems).toEqual([])
    })

    it('Given a statement spanning two lines with a trailing next-line comment on the first, When finding, Then the mutation starting on the second line is disabled and the first is not', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(
          `Integer x = a + // apex-mutation-testing disable next-line all`,
          'b;'
        )
      )
      const first = mutationOn(stream, 2, 'NullReturn')
      const second = mutationOn(stream, 3, 'NullReturn')

      // Act
      const result = findDisabledMutations([first, second], stream, NAMES)

      // Assert
      expect(result.disabled.has(first)).toBe(false)
      expect(result.disabled.has(second)).toBe(true)
    })
  })

  describe('Given range directives', () => {
    const rangeClass = classOf(
      `${D} disable all`,
      'Integer a = 1;',
      `Integer b = 2; ${D} restore all`,
      'Integer c = 3;'
    )

    it('Given disable all then restore all, When finding, Then lines after the disable through the restore line are disabled and the next line runs', () => {
      // Arrange
      const stream = tokenStreamOf(rangeClass)
      const before = mutationOn(stream, 1, 'NullReturn')
      const inside = mutationOn(stream, 3, 'NullReturn')
      const onRestore = mutationOn(stream, 4, 'NullReturn')
      const after = mutationOn(stream, 5, 'NullReturn')

      // Act
      const result = findDisabledMutations(
        [before, inside, onRestore, after],
        stream,
        NAMES
      )

      // Assert
      expect([...result.disabled.keys()]).toEqual([inside, onRestore])
    })

    it('Given disable all then restore of one mutator, When finding, Then only the restored mutator runs inside the range', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(`${D} disable all`, `${D} restore NullReturn`, 'return 1;')
      )
      const restored = mutationOn(stream, 4, 'NullReturn')
      const other = mutationOn(stream, 4, 'TrueReturn')

      // Act
      const result = findDisabledMutations([restored, other], stream, NAMES)

      // Assert
      expect([...result.disabled.keys()]).toEqual([other])
    })

    it('Given a trailing disable on a code line, When finding, Then that line runs and the next line is disabled', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(`if (a < b) { ${D} disable all`, 'return 1;', '}')
      )
      const same = mutationOn(stream, 2, 'NullReturn')
      const next = mutationOn(stream, 3, 'NullReturn')

      // Act
      const result = findDisabledMutations([same, next], stream, NAMES)

      // Assert
      expect([...result.disabled.keys()]).toEqual([next])
    })

    it('Given a restore with nothing disabled, When finding, Then nothing is disabled and nothing is reported', () => {
      // Arrange
      const stream = tokenStreamOf(classOf(`${D} restore all`, 'return 1;'))
      const mutation = mutationOn(stream, 3, 'NullReturn')

      // Act
      const result = findDisabledMutations([mutation], stream, NAMES)

      // Assert
      expect(result.disabled.size).toBe(0)
      expect(result.problems).toEqual([])
    })

    it('Given a directive naming a mutator with no mutation, When finding, Then nothing is disabled and nothing is reported', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(`${D} disable next-line TrueReturn`, 'return 1;')
      )
      const mutation = mutationOn(stream, 3, 'NullReturn')

      // Act
      const result = findDisabledMutations([mutation], stream, NAMES)

      // Assert
      expect(result.disabled.size).toBe(0)
      expect(result.problems).toEqual([])
    })

    it.each([
      ['all then NullReturn', ['all: r1', 'NullReturn: r2'], 'r2'],
      ['NullReturn then all', ['NullReturn: r2', 'all: r1'], 'r1'],
    ])(
      'Given range directives %s, When finding, Then the later directive reason wins',
      (_title, entries, expected) => {
        // Arrange
        const stream = tokenStreamOf(
          classOf(...entries.map(e => `${D} disable ${e}`), 'return 1;')
        )
        const mutation = mutationOn(stream, 4, 'NullReturn')

        // Act
        const result = findDisabledMutations([mutation], stream, NAMES)

        // Assert
        expect(result.disabled.get(mutation)?.reason).toBe(expected)
      }
    )

    it('Given a range and a next-line directive on the same line, When finding, Then the next-line reason wins', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(
          `${D} disable next-line NullReturn: n`,
          `${D} disable NullReturn: r`,
          'return 1;'
        )
      )
      const mutation = mutationOn(stream, 4, 'NullReturn')

      // Act
      const result = findDisabledMutations([mutation], stream, NAMES)

      // Assert
      expect(result.disabled.get(mutation)?.reason).toBe('n')
    })

    it('Given a range and a next-line restore, When finding, Then the target line runs and the following line stays disabled', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(
          `${D} disable all`,
          `${D} restore next-line BoundaryCondition`,
          'if (a < b) {}',
          'if (c < d) {}'
        )
      )
      const target = mutationOn(stream, 4, 'BoundaryCondition')
      const following = mutationOn(stream, 5, 'BoundaryCondition')

      // Act
      const result = findDisabledMutations([target, following], stream, NAMES)

      // Assert
      expect([...result.disabled.keys()]).toEqual([following])
    })
    it('Given mutations listed out of line order across a disable and restore, When finding, Then each line gets the range state of its own position', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(
          `${D} disable NullReturn`,
          'Integer l3;',
          'Integer l4;',
          'Integer l5;',
          'Integer l6;',
          'Integer l7;',
          'Integer l8;',
          'Integer l9;',
          `${D} restore NullReturn`,
          'Integer l11;'
        )
      )
      const insideOnNine = mutationOn(stream, 9, 'NullReturn')
      const afterOnEleven = mutationOn(stream, 11, 'NullReturn')

      // Act
      const result = findDisabledMutations(
        [afterOnEleven, insideOnNine],
        stream,
        NAMES
      )

      // Assert
      expect([...result.disabled.keys()]).toEqual([insideOnNine])
    })
  })

  describe('Given problematic directives', () => {
    it('Given an unknown name beside a known one, When finding, Then the unknown is reported and the known is disabled', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(`${D} disable next-line Foo, NullReturn`, 'return 1;')
      )
      const mutation = mutationOn(stream, 3, 'NullReturn')

      // Act
      const result = findDisabledMutations([mutation], stream, NAMES)

      // Assert
      expect(result.problems).toEqual([
        { kind: 'unknown-mutator', line: 2, name: 'Foo' },
      ])
      expect(result.disabled.has(mutation)).toBe(true)
    })

    it('Given the same unknown name in two spellings, When finding, Then one problem carries the first spelling', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(`${D} disable next-line Foo, FOO`, 'return 1;')
      )

      // Act
      const result = findDisabledMutations([], stream, NAMES)

      // Assert
      expect(result.problems).toEqual([
        { kind: 'unknown-mutator', line: 2, name: 'Foo' },
      ])
    })

    it('Given a directive with no mutator list, When finding, Then it is reported malformed and disables nothing', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(`${D} disable next-line`, 'return 1;')
      )
      const mutation = mutationOn(stream, 3, 'NullReturn')

      // Act
      const result = findDisabledMutations([mutation], stream, NAMES)

      // Assert
      expect(result.problems).toEqual([{ kind: 'malformed', line: 2 }])
      expect(result.disabled.size).toBe(0)
    })

    it('Given all beside an unknown name, When finding, Then every mutation on the target is disabled and the unknown is reported', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(`${D} disable next-line Foo, all`, 'return 1;')
      )
      const nullReturn = mutationOn(stream, 3, 'NullReturn')
      const trueReturn = mutationOn(stream, 3, 'TrueReturn')

      // Act
      const result = findDisabledMutations(
        [nullReturn, trueReturn],
        stream,
        NAMES
      )

      // Assert
      expect([...result.disabled.keys()]).toEqual([nullReturn, trueReturn])
      expect(result.problems).toEqual([
        { kind: 'unknown-mutator', line: 2, name: 'Foo' },
      ])
    })

    it('Given problems on several directives, When finding, Then they are reported in source order', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(`${D} disable Foo`, `${D} disable`, `${D} restore Bar`)
      )

      // Act
      const result = findDisabledMutations([], stream, NAMES)

      // Assert
      expect(result.problems).toEqual([
        { kind: 'unknown-mutator', line: 2, name: 'Foo' },
        { kind: 'malformed', line: 3 },
        { kind: 'unknown-mutator', line: 4, name: 'Bar' },
      ])
    })
  })

  describe('Given a multi-line block directive', () => {
    it('Given a block starting on line 3 and ending on line 4, When finding, Then the range starts after its end line and the reason line is the start line', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(
          'Integer pad;',
          '/* apex-mutation-testing disable all',
          ' */ Integer x = a < b;',
          'Integer y = 1;'
        )
      )
      const sameAsEnd = mutationOn(stream, 4, 'NullReturn')
      const after = mutationOn(stream, 5, 'NullReturn')

      // Act
      const result = findDisabledMutations([sameAsEnd, after], stream, NAMES)

      // Assert
      expect([...result.disabled.entries()]).toEqual([
        [after, { line: 3, reason: undefined }],
      ])
    })

    it('Given a malformed multi-line block, When finding, Then the problem is on its start line', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf('Integer pad;', '/* apex-mutation-testing', ' */ Integer x;')
      )

      // Act
      const result = findDisabledMutations([], stream, NAMES)

      // Assert
      expect(result.problems).toEqual([{ kind: 'malformed', line: 3 }])
    })

    it('Given an unknown mutator in a multi-line block, When finding, Then the problem is on its start line', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf(
          'Integer pad;',
          '/* apex-mutation-testing disable Foo',
          ' */ Integer x;'
        )
      )

      // Act
      const result = findDisabledMutations([], stream, NAMES)

      // Assert
      expect(result.problems).toEqual([
        { kind: 'unknown-mutator', line: 3, name: 'Foo' },
      ])
    })

    it('Given a CRLF block directive, When finding, Then each newline counts once', () => {
      // Arrange
      const stream = tokenStreamOf(
        [
          'public class A {',
          '/* apex-mutation-testing disable all',
          ' */ Integer x;',
          'Integer y;',
          '}',
        ].join('\r\n')
      )
      const sameAsEnd = mutationOn(stream, 3, 'NullReturn')
      const after = mutationOn(stream, 4, 'NullReturn')

      // Act
      const result = findDisabledMutations([sameAsEnd, after], stream, NAMES)

      // Assert
      expect([...result.disabled.keys()]).toEqual([after])
    })
  })

  describe('Given text that is not a line or block comment', () => {
    it.each([
      ['a string literal', `String s = '${D.slice(3)} disable all';`],
      [
        'a string literal padded like a comment body',
        `String s = '  ${D.slice(3)} disable all  ';`,
      ],
      ['an ApexDoc comment', `/** ${D.slice(3)} disable all */`],
    ])(
      'Given %s holding directive text, When finding, Then nothing is disabled and nothing is reported',
      (_title, line) => {
        // Arrange
        const stream = tokenStreamOf(classOf(line, 'Integer x = 1;'))
        const mutation = mutationOn(stream, 3, 'NullReturn')

        // Act
        const result = findDisabledMutations([mutation], stream, NAMES)

        // Assert
        expect(result.disabled.size).toBe(0)
        expect(result.problems).toEqual([])
      }
    )
  })

  describe('Given a comment that is not a directive', () => {
    it('Given a plain comment, When finding, Then nothing is disabled and nothing is reported', () => {
      // Arrange
      const stream = tokenStreamOf(
        classOf('// just a remark', 'Integer x = 1;')
      )
      const mutation = mutationOn(stream, 3, 'NullReturn')

      // Act
      const result = findDisabledMutations([mutation], stream, NAMES)

      // Assert
      expect(result.disabled.size).toBe(0)
      expect(result.problems).toEqual([])
    })
  })
})
