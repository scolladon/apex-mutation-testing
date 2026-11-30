import { isOwnNamespace } from './orgTypeNames.js'

export interface ApexClassCandidate {
  NamespacePrefix: string | null
  ManageableState?: string | null
}

// Allowlist, not a denylist: any state Salesforce introduces later reads as
// not-mutable and refuses cleanly instead of failing mid-campaign with a
// mutant already written. The mutable states are "source this org owns" —
// unmanaged/beta/released/deprecated are packaging-org lifecycle states,
// installedEditable/deprecatedEditable are someone else's unlocked package
// (editable by design); only `installed` — a managed package — is closed.
const MUTABLE_MANAGEABLE_STATES = new Set([
  'unmanaged',
  'installedEditable',
  'beta',
  'released',
  'deprecated',
  'deprecatedEditable',
]) as ReadonlySet<string | null>

// A reported state is judged by the allowlist alone, compared exactly and not
// case-folded: ManageableState arrives from one field on one sObject, and
// every spelling above was read back verbatim from a live org. An absent key
// means the backend does not report ownership, so only source in the org's
// own namespace counts as owned. Curried so `filter` can take it directly:
// `filter` passes `(row, index)`, and a two-argument predicate would receive
// the index as the namespace.
export const isMutableIn =
  (orgNamespace: string | null) =>
  (row: ApexClassCandidate): boolean =>
    row.ManageableState === undefined
      ? isOwnNamespace(row.NamespacePrefix, orgNamespace)
      : MUTABLE_MANAGEABLE_STATES.has(row.ManageableState)

export type TargetClassSelection<T> =
  | { kind: 'mutable'; candidate: T }
  | { kind: 'not-mutable'; candidates: T[] } // every matching row; all are non-mutable
  | { kind: 'ambiguous'; candidates: T[] } // the competing MUTABLE rows, for the message
  | { kind: 'unqualified'; candidate: T } // the one mutable row, but not this org's own — refuse and name it
  | { kind: 'not-found' }

// Name-free by construction: both the not-mutable and ambiguous messages are
// rendered by the caller, which has the name and the rows.
export const selectMutableClass = <T extends ApexClassCandidate>(
  candidates: readonly T[],
  lookupOwner: string | null,
  isMutable: (row: T) => boolean
): TargetClassSelection<T> => {
  if (candidates.length === 0) {
    return { kind: 'not-found' }
  }
  const mutable = candidates.filter(isMutable)
  if (mutable.length === 0) {
    return { kind: 'not-mutable', candidates: [...candidates] }
  }
  // `find`, not a count check: "exactly one own-namespace candidate" would
  // introduce a more-than-one-own branch that is unreachable (a bare name is
  // unique within a namespace), and a branch no test can reach fails the
  // 100% gate outright.
  const own = mutable.find(candidate =>
    isOwnNamespace(candidate.NamespacePrefix, lookupOwner)
  )
  if (own !== undefined) {
    return { kind: 'mutable', candidate: own }
  }
  // A bare name is legal source only inside the namespace that owns it, so a
  // row selected only by "it is the sole mutable match" — never by owning
  // this org's namespace — must be refused, not silently used: that is
  // exactly how a bare `-c Argument` could write into an installed unlocked
  // package this org does not own. The caller re-runs naming the qualified
  // spelling instead.
  if (mutable.length === 1) {
    return { kind: 'unqualified', candidate: mutable[0] }
  }
  return { kind: 'ambiguous', candidates: mutable }
}
