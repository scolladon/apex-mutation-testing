export interface ApexClass {
  Id: string
  Body: string
  // The API version the class is saved at, as the org reads it back (a
  // number: 66 for 66.0). Every deploy saves the class at this version.
  ApiVersion: number
  // The namespace that owns the class, when the source that read it reports
  // one; absent or null both mean it has none.
  NamespacePrefix?: string | null
}
