import {
  APEX_SCORE_POLICY,
  calculateMutationScore,
  FLOW_SCORE_POLICY,
} from '../../../src/service/mutationScore.js'

describe('calculateMutationScore', () => {
  it('Given 2 killed and 1 survived, When scored, Then the score is the unrounded percentage under either policy', () => {
    // Arrange
    const statuses = ['Killed', 'Killed', 'Survived']

    // Act & Assert
    expect(calculateMutationScore(statuses, APEX_SCORE_POLICY)).toBe(
      (2 / 3) * 100
    )
    expect(calculateMutationScore(statuses, FLOW_SCORE_POLICY)).toBe(
      (2 / 3) * 100
    )
  })

  it('Given 1 Killed, 1 Survived and 5 Ignored, When scored, Then Apex scores 50 and Flow keeps Ignored in its denominator', () => {
    // Arrange
    const statuses = [
      'Killed',
      'Survived',
      'Ignored',
      'Ignored',
      'Ignored',
      'Ignored',
      'Ignored',
    ]

    // Act & Assert
    expect(calculateMutationScore(statuses, APEX_SCORE_POLICY)).toBe(50)
    expect(calculateMutationScore(statuses, FLOW_SCORE_POLICY)).toBe(
      (1 / 7) * 100
    )
  })

  it('Given a RuntimeError, When scored, Then both policies leave it out', () => {
    // Arrange
    const statuses = ['RuntimeError', 'Survived']

    // Act & Assert
    expect(calculateMutationScore(statuses, APEX_SCORE_POLICY)).toBe(0)
    expect(calculateMutationScore(statuses, FLOW_SCORE_POLICY)).toBe(0)
  })

  it('Given a RuntimeError beside a kill, When scored for a Flow, Then only the kill is scored', () => {
    // Act & Assert
    expect(
      calculateMutationScore(['RuntimeError', 'Killed'], FLOW_SCORE_POLICY)
    ).toBe(100)
  })

  it('Given a RuntimeError beside a kill, When scored for Apex, Then only the kill is scored', () => {
    // Act & Assert
    expect(
      calculateMutationScore(['RuntimeError', 'Killed'], APEX_SCORE_POLICY)
    ).toBe(100)
  })

  it('Given only excluded statuses, When scored, Then there is no score', () => {
    // Act & Assert
    expect(
      calculateMutationScore(
        ['CompileError', 'RuntimeError'],
        FLOW_SCORE_POLICY
      )
    ).toBeNull()
    expect(calculateMutationScore([], APEX_SCORE_POLICY)).toBeNull()
    expect(
      calculateMutationScore(
        ['CompileError', 'Ignored', 'RuntimeError'],
        APEX_SCORE_POLICY
      )
    ).toBeNull()
  })

  it('Given a CompileError, When scored, Then it leaves the denominator under either policy', () => {
    // Arrange
    const statuses = ['Killed', 'CompileError']

    // Act & Assert
    expect(calculateMutationScore(statuses, APEX_SCORE_POLICY)).toBe(100)
    expect(calculateMutationScore(statuses, FLOW_SCORE_POLICY)).toBe(100)
  })
})
