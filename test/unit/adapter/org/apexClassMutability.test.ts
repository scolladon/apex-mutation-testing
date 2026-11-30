import {
  type ApexClassCandidate,
  isMutableIn,
  selectMutableClass,
} from '../../../../src/adapter/org/apexClassMutability.js'

describe('apexClassMutability', () => {
  describe('isMutableIn', () => {
    it.each([
      ['unmanaged', true],
      ['installedEditable', true],
      ['beta', true],
      ['released', true],
      ['deprecated', true],
      ['deprecatedEditable', true],
      ['installed', false],
      ['deleted', false],
      [null, false],
      ['somethingNew', false],
      ['Unmanaged', false],
    ])(
      'Given ManageableState %s, When isMutableIn, Then returns %s',
      (state, expected) => {
        // Arrange
        const sut = isMutableIn(null)

        // Act
        const result = sut({ NamespacePrefix: null, ManageableState: state })

        // Assert
        expect(result).toBe(expected)
      }
    )

    it.each([
      [null, null],
      ['probens', 'probens'],
      ['PROBENS', 'probens'],
      ['', null],
    ])(
      'Given a row without ManageableState in namespace %j and org %j, When isMutableIn, Then returns true',
      (rowNamespace, orgNamespace) => {
        // Arrange
        const sut = isMutableIn(orgNamespace)

        // Act
        const result = sut({ NamespacePrefix: rowNamespace })

        // Assert
        expect(result).toBe(true)
      }
    )

    it.each([
      ['probens', null],
      [null, 'namespaced'],
    ])(
      'Given a row without ManageableState in namespace %j and org %j, When isMutableIn, Then returns false',
      (rowNamespace, orgNamespace) => {
        // Arrange
        const sut = isMutableIn(orgNamespace)

        // Act
        const result = sut({ NamespacePrefix: rowNamespace })

        // Assert
        expect(result).toBe(false)
      }
    )

    it.each([[null], ['installed']])(
      'Given ManageableState %j in the own namespace, When isMutableIn, Then returns false',
      state => {
        // Arrange
        const sut = isMutableIn('probens')

        // Act
        const result = sut({
          NamespacePrefix: 'probens',
          ManageableState: state,
        })

        // Assert
        expect(result).toBe(false)
      }
    )
  })

  describe('selectMutableClass', () => {
    it('Given one row without ManageableState, When selectMutableClass, Then returns mutable', () => {
      // Arrange
      const candidate: ApexClassCandidate = { NamespacePrefix: null }
      const sut: ApexClassCandidate[] = [candidate]

      // Act
      const result = selectMutableClass(sut, null, isMutableIn(null))

      // Assert
      expect(result).toEqual({ kind: 'mutable', candidate })
    })

    it('Given a foreign row without ManageableState and a matching lookup owner, When selectMutableClass, Then the lookup owner does not make it mutable', () => {
      // Arrange
      const candidate: ApexClassCandidate = { NamespacePrefix: 'probens' }
      const sut: ApexClassCandidate[] = [candidate]

      // Act
      const result = selectMutableClass(sut, 'probens', isMutableIn(null))

      // Assert
      expect(result).toEqual({ kind: 'not-mutable', candidates: [candidate] })
    })

    it('Given no candidates, When selectMutableClass, Then returns not-found', () => {
      // Arrange
      const sut: ApexClassCandidate[] = []

      // Act
      const result = selectMutableClass(sut, null, isMutableIn(null))

      // Assert
      expect(result).toEqual({ kind: 'not-found' })
    })

    it('Given a single non-mutable candidate, When selectMutableClass, Then returns not-mutable carrying that one candidate', () => {
      // Arrange
      const sut: ApexClassCandidate[] = [
        { NamespacePrefix: 'devedapp', ManageableState: 'installed' },
      ]

      // Act
      const result = selectMutableClass(sut, 'namespaced', isMutableIn(null))

      // Assert
      expect(result).toEqual({ kind: 'not-mutable', candidates: sut })
      expect(result.kind === 'not-mutable' && result.candidates).toHaveLength(1)
    })

    it('Given two non-mutable candidates in different namespaces, When selectMutableClass, Then returns not-mutable carrying both candidates', () => {
      // Arrange
      const sut: ApexClassCandidate[] = [
        { NamespacePrefix: 'devedapp', ManageableState: 'installed' },
        { NamespacePrefix: 'other', ManageableState: 'deleted' },
      ]

      // Act
      const result = selectMutableClass(sut, 'namespaced', isMutableIn(null))

      // Assert
      expect(result).toEqual({ kind: 'not-mutable', candidates: sut })
      expect(result.kind === 'not-mutable' && result.candidates).toHaveLength(2)
    })

    it('Given a foreign mutable candidate listed before the own-namespace mutable candidate, When selectMutableClass, Then prefers the own-namespace candidate', () => {
      // Arrange — foreign candidate first: a fixture with own-namespace first
      // could not distinguish "prefer own namespace" from "prefer [0]".
      const foreign = {
        NamespacePrefix: 'mockery',
        ManageableState: 'installedEditable',
      }
      const own = {
        NamespacePrefix: null,
        ManageableState: 'installedEditable',
      }
      const sut: ApexClassCandidate[] = [foreign, own]

      // Act
      const result = selectMutableClass(sut, null, isMutableIn(null))

      // Assert
      expect(result).toEqual({ kind: 'mutable', candidate: own })
    })

    it('Given exactly one mutable candidate and no own-namespace match, When selectMutableClass, Then returns unqualified naming that candidate, never mutable', () => {
      // Arrange — the write-perimeter defect this fix closes: a lone
      // foreign mutable row must be refused, not silently written to, even
      // though it is the only mutable candidate.
      const mutable = {
        NamespacePrefix: 'mockery',
        ManageableState: 'installedEditable',
      }
      const notMutable = {
        NamespacePrefix: 'devedapp',
        ManageableState: 'installed',
      }
      const sut: ApexClassCandidate[] = [mutable, notMutable]

      // Act
      const result = selectMutableClass(sut, 'namespaced', isMutableIn(null))

      // Assert
      expect(result).toEqual({ kind: 'unqualified', candidate: mutable })
    })

    it('Given two mutable candidates in foreign namespaces with no own-namespace match, When selectMutableClass, Then returns ambiguous carrying both competing candidates', () => {
      // Arrange
      const first = {
        NamespacePrefix: 'mockery',
        ManageableState: 'installedEditable',
      }
      const second = {
        NamespacePrefix: 'acme',
        ManageableState: 'installedEditable',
      }
      const sut: ApexClassCandidate[] = [first, second]

      // Act
      const result = selectMutableClass(sut, 'namespaced', isMutableIn(null))

      // Assert
      expect(result).toEqual({
        kind: 'ambiguous',
        candidates: [first, second],
      })
    })

    it('Given the own-namespace candidate spelled in a different case, When selectMutableClass, Then still prefers it over a foreign mutable candidate', () => {
      // Arrange
      const own = {
        NamespacePrefix: 'MOCKERY',
        ManageableState: 'installedEditable',
      }
      const foreign = {
        NamespacePrefix: 'acme',
        ManageableState: 'installedEditable',
      }
      const sut: ApexClassCandidate[] = [own, foreign]

      // Act
      const result = selectMutableClass(sut, 'mockery', isMutableIn(null))

      // Assert
      expect(result).toEqual({ kind: 'mutable', candidate: own })
    })

    it('Given a candidate with an empty-string namespace in a non-namespaced org, When selectMutableClass, Then treats it as own-namespace over a competing foreign mutable candidate', () => {
      // Arrange — a competing foreign mutable row makes this fixture
      // genuinely exercise the own-namespace arm: without it, a single
      // '' candidate would also reach 'mutable' through the now-removed
      // sole-candidate arm regardless of whether '' folds like null.
      const own = { NamespacePrefix: '', ManageableState: 'installedEditable' }
      const foreign = {
        NamespacePrefix: 'mockery',
        ManageableState: 'installedEditable',
      }
      const sut: ApexClassCandidate[] = [foreign, own]

      // Act
      const result = selectMutableClass(sut, null, isMutableIn(null))

      // Assert
      expect(result).toEqual({ kind: 'mutable', candidate: own })
    })
  })
})
