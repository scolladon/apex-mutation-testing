import { Connection } from '@salesforce/core'

interface OrganizationKindRow {
  IsSandbox: boolean
  OrganizationType: string | null
  NamespacePrefix: string | null
}

// What the org says it is: whether it is a sandbox (scratch orgs are), and
// its edition ('Developer Edition' for Developer Edition orgs and Trailhead
// playgrounds alike, which report IsSandbox = false).
export interface OrganizationKind {
  isSandbox: boolean
  organizationType: string | null
  namespacePrefix: string | null
}

export class OrganizationRepository {
  constructor(private readonly connection: Connection) {}

  // Organization is a singleton object: exactly one row always exists. A
  // plain (non-Tooling) query is enough — what the org is, and its
  // namespace, are org metadata, not a Tooling API concern.
  // Fails closed: only an explicit `true` from the org counts as a sandbox,
  // and a missing edition is null, never a guess.
  public async readOrganizationKind(): Promise<OrganizationKind> {
    const result = await this.connection.query<OrganizationKindRow>(
      'SELECT IsSandbox, OrganizationType, NamespacePrefix FROM Organization'
    )
    const row = result.records[0]
    return {
      isSandbox: row?.IsSandbox === true,
      organizationType:
        typeof row?.OrganizationType === 'string' ? row.OrganizationType : null,
      // `||`, not `??`: the org can report the "no namespace" case as either
      // `null` or `''`, and both must normalise the same way — isOwnNamespace's
      // folding treats them alike, so the earliest read must too.
      namespacePrefix: row?.NamespacePrefix || null,
    }
  }
}
