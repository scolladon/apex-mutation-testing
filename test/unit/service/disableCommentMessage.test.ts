import { Messages } from '@salesforce/core'
import { formatDisableCommentProblems } from '../../../src/service/disableCommentMessage.js'
import type { DisableCommentProblem } from '../../../src/service/disabledMutations.js'

const TEMPLATES: Record<string, string> = {
  'info.unknownMutatorInComment': "unknown '%s' at %s of '%s'",
  'info.malformedDisableComment': "malformed at %s of '%s'",
}

const messages = {
  getMessage: vi.fn((key: string, tokens: string[] = []) =>
    tokens.reduce((text, token) => text.replace('%s', token), TEMPLATES[key])
  ),
} as unknown as Messages<string>

describe('formatDisableCommentProblems', () => {
  it('Given an unknown-mutator problem and a malformed problem, When formatted, Then one sentence each in problem order with name, line and class', () => {
    // Arrange
    const problems: DisableCommentProblem[] = [
      { kind: 'unknown-mutator', line: 12, name: 'Foo' },
      { kind: 'malformed', line: 8 },
    ]

    // Act
    const result = formatDisableCommentProblems(problems, 'Mutation', messages)

    // Assert
    expect(result).toEqual([
      "unknown 'Foo' at 12 of 'Mutation'",
      "malformed at 8 of 'Mutation'",
    ])
  })

  it('Given an unknown name carrying a right-to-left override, When formatted, Then the name is folded before it reaches the sentence', () => {
    // Arrange
    const problems: DisableCommentProblem[] = [
      { kind: 'unknown-mutator', line: 3, name: 'Foo‮Bar' },
    ]

    // Act
    const result = formatDisableCommentProblems(problems, 'Mutation', messages)

    // Assert
    expect(result).toEqual(["unknown 'Foo Bar' at 3 of 'Mutation'"])
  })
})
