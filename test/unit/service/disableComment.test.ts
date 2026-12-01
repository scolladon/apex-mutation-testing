import { readDisableComment } from '../../../src/service/disableComment.js'

describe('readDisableComment', () => {
  it.each([
    'see apex-mutation-testing docs',
    'apex-mutation-testing-foo disable all',
    '',
    'TODO: fix',
    '* apex-mutation-testing disable all',
  ])(
    'Given the comment body %j, When read, Then it is not a directive',
    body => {
      // Arrange
      const sut = readDisableComment

      // Act
      const result = sut(body)

      // Assert
      expect(result).toEqual({ kind: 'not-a-directive' })
    }
  )

  const directive = (
    verb: 'disable' | 'restore',
    scope: 'next-line' | 'range',
    all: boolean,
    names: string[],
    reason: string | undefined = undefined
  ) => ({ kind: 'directive', verb, scope, mutators: { all, names }, reason })

  it.each([
    [
      'apex-mutation-testing disable next-line BoundaryCondition',
      directive('disable', 'next-line', false, ['BoundaryCondition']),
    ],
    [
      'apex-mutation-testing restore NullReturn',
      directive('restore', 'range', false, ['NullReturn']),
    ],
    [
      'apex-mutation-testing disable  A ,B',
      directive('disable', 'range', false, ['A', 'B']),
    ],
    [
      'APEX-Mutation-TESTING DISABLE NEXT-LINE ALL',
      directive('disable', 'next-line', true, []),
    ],
    [
      'apex-mutation-testing disable next-line Foo, all',
      directive('disable', 'next-line', true, ['Foo']),
    ],
    [
      'apex-mutation-testing disable next-line EqualityCondition,ALL',
      directive('disable', 'next-line', true, ['EqualityCondition']),
    ],
    [
      'apex-mutation-testing disable next-line all,All,ALL',
      directive('disable', 'next-line', true, []),
    ],
  ])(
    'Given the comment body %j, When read, Then it is the matching directive',
    (body, expected) => {
      // Arrange
      const sut = readDisableComment

      // Act
      const result = sut(body)

      // Assert
      expect(result).toEqual(expected)
    }
  )

  it.each([
    'apex-mutation-testing',
    'apex-mutation-testing: x',
    'apex-mutation-testing enable all',
    'apex-mutation-testing disable next-line',
    'apex-mutation-testing disable',
    'apex-mutation-testing disable A B',
    'apex-mutation-testing disable A,,B',
    'apex-mutation-testing disable A-B',
  ])('Given the comment body %j, When read, Then it is malformed', body => {
    // Arrange
    const sut = readDisableComment

    // Act
    const result = sut(body)

    // Assert
    expect(result).toEqual({ kind: 'malformed' })
  })

  it.each([
    [
      'apex-mutation-testing disable all: Keep CASE: x ',
      directive('disable', 'range', true, [], 'Keep CASE: x'),
    ],
    [
      'apex-mutation-testing disable next-line all:',
      directive('disable', 'next-line', true, []),
    ],
    [
      'apex-mutation-testing disable all: equivalent — <= vs < on integers',
      directive(
        'disable',
        'range',
        true,
        [],
        'equivalent — <= vs < on integers'
      ),
    ],
    [
      ' apex-mutation-testing disable all: first\n   second ',
      directive('disable', 'range', true, [], 'first\n   second'),
    ],
  ])(
    'Given the comment body %j, When read, Then the reason follows the first colon',
    (body, expected) => {
      // Arrange
      const sut = readDisableComment

      // Act
      const result = sut(body)

      // Assert
      expect(result).toEqual(expected)
    }
  )

  it.each([
    [
      'apex-mutation-testing\tdisable\nnext-line all',
      directive('disable', 'next-line', true, []),
    ],
    [
      '   apex-mutation-testing   disable   A   ',
      directive('disable', 'range', false, ['A']),
    ],
    [
      'Apex-Mutation-Testing Restore next-LINE all',
      directive('restore', 'next-line', true, []),
    ],
  ])(
    'Given the comment body %j, When read, Then whitespace and case are tolerated',
    (body, expected) => {
      // Arrange
      const sut = readDisableComment

      // Act
      const result = sut(body)

      // Assert
      expect(result).toEqual(expected)
    }
  )
})
