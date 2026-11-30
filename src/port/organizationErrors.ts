// The org is neither a sandbox (scratch orgs included) nor a Developer
// Edition org (Trailhead playgrounds included). Raised by both engines before
// any port is handed out, and rendered by each command through its own
// message bundle: a mutation testing run never targets production.
export class ProductionOrgError extends Error {
  constructor() {
    super(
      'Mutation testing only runs against a sandbox, scratch or Developer Edition org'
    )
    this.name = 'ProductionOrgError'
  }
}
