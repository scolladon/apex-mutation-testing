import { Connection } from '@salesforce/core'
import { OrganizationRepository } from '../../../../src/adapter/org/organizationRepository.js'

describe('OrganizationRepository', () => {
  let connectionStub: Connection
  let sut: OrganizationRepository
  const queryMock = vi.fn()

  beforeEach(() => {
    connectionStub = {
      query: queryMock,
    } as unknown as Connection
    sut = new OrganizationRepository(connectionStub)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('when reading what kind of org it is', () => {
    it.each([
      [
        [
          {
            IsSandbox: true,
            OrganizationType: 'Enterprise Edition',
            NamespacePrefix: null,
          },
        ],
        {
          isSandbox: true,
          organizationType: 'Enterprise Edition',
          namespacePrefix: null,
        },
      ],
      [
        [
          {
            IsSandbox: false,
            OrganizationType: 'Developer Edition',
            NamespacePrefix: 'acme',
          },
        ],
        {
          isSandbox: false,
          organizationType: 'Developer Edition',
          namespacePrefix: 'acme',
        },
      ],
      [
        [{ IsSandbox: 'true', OrganizationType: null, NamespacePrefix: '' }],
        { isSandbox: false, organizationType: null, namespacePrefix: null },
      ],
      [
        [{ IsSandbox: false, OrganizationType: 7 }],
        { isSandbox: false, organizationType: null, namespacePrefix: null },
      ],
      [[], { isSandbox: false, organizationType: null, namespacePrefix: null }],
    ])(
      'Given the rows %j, When read, Then only explicit values count (%j)',
      async (records, expected) => {
        // Arrange
        queryMock.mockResolvedValue({ records })

        // Act
        const result = await sut.readOrganizationKind()

        // Assert
        expect(result).toEqual(expected)
        expect(queryMock).toHaveBeenCalledWith(
          'SELECT IsSandbox, OrganizationType, NamespacePrefix FROM Organization'
        )
      }
    )
  })
})
