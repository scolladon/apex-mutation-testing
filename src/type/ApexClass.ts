export interface ApexClass {
  Id: string
  Body: string
  // The namespace that owns the class, when the source that read it reports
  // one; absent or null both mean it has none.
  NamespacePrefix?: string | null
}
