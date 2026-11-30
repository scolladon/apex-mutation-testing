import { ProductionOrgError } from '../../../src/port/organizationErrors.js'

describe('organizationErrors', () => {
  it('Given a refused org, When the error is built, Then it carries its own name and a sentence naming the orgs a run may target', () => {
    // Act
    const sut = new ProductionOrgError()

    // Assert
    expect(sut).toBeInstanceOf(Error)
    expect(sut.name).toBe('ProductionOrgError')
    expect(sut.message).toBe(
      'Mutation testing only runs against a sandbox, scratch or Developer Edition org'
    )
  })
})
