import type { TypeMatcher } from '../service/typeMatcher.js'
import type { ApexMethod, ApexType } from './ApexMethod.js'
import { APEX_TYPE } from './ApexMethod.js'

export interface ResolvedType {
  apexType: ApexType
  typeName: string
  elementType?: string
}

const ARRAY_SUFFIX = '[]'

const canonicalTypeName = (typeName: string): string => {
  const lower = typeName.toLowerCase()
  return lower.endsWith(ARRAY_SUFFIX)
    ? `list<${lower.slice(0, -ARRAY_SUFFIX.length)}>`
    : lower
}

export const isSameType = (a: ResolvedType, b: ResolvedType): boolean =>
  a.apexType === b.apexType &&
  canonicalTypeName(a.typeName) === canonicalTypeName(b.typeName)

const PRIMITIVE_TYPE_MAP: ReadonlyMap<string, ApexType> = new Map([
  ['void', APEX_TYPE.VOID],
  ['boolean', APEX_TYPE.BOOLEAN],
  ['integer', APEX_TYPE.INTEGER],
  ['long', APEX_TYPE.LONG],
  ['double', APEX_TYPE.DOUBLE],
  ['decimal', APEX_TYPE.DECIMAL],
  ['string', APEX_TYPE.STRING],
  ['id', APEX_TYPE.ID],
  ['blob', APEX_TYPE.BLOB],
  ['date', APEX_TYPE.DATE],
  ['datetime', APEX_TYPE.DATETIME],
  ['time', APEX_TYPE.TIME],
  ['sobject', APEX_TYPE.SOBJECT],
  ['object', APEX_TYPE.OBJECT],
])

const APEX_TYPE_TO_NAME: ReadonlyMap<ApexType, string> = new Map([
  [APEX_TYPE.VOID, 'void'],
  [APEX_TYPE.BOOLEAN, 'Boolean'],
  [APEX_TYPE.INTEGER, 'Integer'],
  [APEX_TYPE.LONG, 'Long'],
  [APEX_TYPE.DOUBLE, 'Double'],
  [APEX_TYPE.DECIMAL, 'Decimal'],
  [APEX_TYPE.STRING, 'String'],
  [APEX_TYPE.ID, 'ID'],
  [APEX_TYPE.BLOB, 'Blob'],
  [APEX_TYPE.DATE, 'Date'],
  [APEX_TYPE.DATETIME, 'DateTime'],
  [APEX_TYPE.TIME, 'Time'],
  [APEX_TYPE.SOBJECT, 'SObject'],
  [APEX_TYPE.OBJECT, 'Object'],
  [APEX_TYPE.LIST, 'List'],
  [APEX_TYPE.SET, 'Set'],
  [APEX_TYPE.MAP, 'Map'],
  [APEX_TYPE.APEX_CLASS, 'Object'],
])

export function classifyApexType(
  typeName: string,
  matchers: TypeMatcher[]
): ApexType {
  const lowerType = typeName.toLowerCase()

  const primitiveType = PRIMITIVE_TYPE_MAP.get(lowerType)
  if (primitiveType !== undefined) {
    return primitiveType
  }

  if (lowerType.startsWith('list<') || typeName.endsWith('[]')) {
    return APEX_TYPE.LIST
  }
  if (lowerType.startsWith('set<')) {
    return APEX_TYPE.SET
  }
  if (lowerType.startsWith('map<')) {
    return APEX_TYPE.MAP
  }

  for (const matcher of matchers) {
    if (matcher.matches(typeName)) {
      return APEX_TYPE.OBJECT
    }
  }

  return APEX_TYPE.VOID
}

const NUMERIC_TYPES: ReadonlySet<ApexType> = new Set([
  APEX_TYPE.INTEGER,
  APEX_TYPE.LONG,
  APEX_TYPE.DOUBLE,
  APEX_TYPE.DECIMAL,
])

export interface FinalDeclarations {
  readonly scopes: ReadonlyMap<string, ReadonlySet<string>>
  readonly fields: ReadonlySet<string>
}

// Apex identifiers are case-insensitive: `n` and `N` name the same variable.
const identifierKey = (name: string): string => name.toLowerCase()

const byIdentifier = <T>(
  entries: ReadonlyMap<string, T>
): ReadonlyMap<string, T> =>
  new Map([...entries].map(([name, value]) => [identifierKey(name), value]))

const identifierSet = (names: ReadonlySet<string>): ReadonlySet<string> =>
  new Set([...names].map(identifierKey))

export class TypeRegistry {
  private readonly variableScopes: ReadonlyMap<
    string,
    ReadonlyMap<string, string>
  >
  private readonly classFields: ReadonlyMap<string, string>
  private readonly finals: FinalDeclarations

  constructor(
    private methodTypeTable: Map<string, ApexMethod>,
    variableScopes: Map<string, Map<string, string>>,
    classFields: Map<string, string>,
    finals: FinalDeclarations,
    private matchers: TypeMatcher[]
  ) {
    this.variableScopes = new Map(
      [...variableScopes].map(([scope, variables]) => [
        scope,
        byIdentifier(variables),
      ])
    )
    this.classFields = byIdentifier(classFields)
    this.finals = {
      scopes: new Map(
        [...finals.scopes].map(([scope, names]) => [
          scope,
          identifierSet(names),
        ])
      ),
      fields: identifierSet(finals.fields),
    }
  }

  isFinal(scope: string, name: string): boolean {
    const key = identifierKey(name)
    if (this.variableScopes.get(scope)?.has(key)) {
      return this.finals.scopes.get(scope)?.has(key) ?? false
    }
    return this.finals.fields.has(key)
  }

  isNumericOperand(scope: string, expression: string): boolean {
    if (expression.includes("'")) return false
    const resolved = this.resolveType(scope, expression)
    if (!resolved) return true
    return NUMERIC_TYPES.has(resolved.apexType)
  }

  isNumericReturn(methodName: string): boolean {
    const resolved = this.resolveType(methodName)
    return !!resolved && NUMERIC_TYPES.has(resolved.apexType)
  }

  // Without an expression the key is a method name (return type lookup);
  // with one it is the member scope the expression is read in.
  resolveType(
    methodNameOrScope: string,
    expression?: string
  ): ResolvedType | null {
    if (expression === undefined) {
      return this.resolveMethodReturnType(methodNameOrScope)
    }

    if (expression.includes('(')) {
      return this.resolveMethodCallExpression(expression)
    }

    if (expression.includes('.')) {
      return this.resolveDottedExpression(methodNameOrScope, expression)
    }

    return this.resolveVariable(methodNameOrScope, expression)
  }

  private resolveMethodReturnType(methodName: string): ResolvedType | null {
    const method = this.methodTypeTable.get(methodName)
    if (!method) {
      return null
    }
    const result: ResolvedType = {
      apexType: method.type,
      typeName: method.returnType,
    }
    if (method.elementType !== undefined) {
      result.elementType = method.elementType
    }
    return result
  }

  private resolveMethodCallExpression(expression: string): ResolvedType | null {
    const methodName = expression.substring(0, expression.indexOf('('))
    return this.resolveMethodReturnType(methodName)
  }

  private resolveDottedExpression(
    scope: string,
    expression: string
  ): ResolvedType | null {
    const dotIndex = expression.indexOf('.')
    const rootVar = expression.substring(0, dotIndex)
    const fieldName = expression.substring(dotIndex + 1)

    const rootType = this.findVariableType(scope, rootVar)
    if (!rootType) {
      return null
    }

    for (const matcher of this.matchers) {
      if (matcher.getFieldType) {
        const fieldType = matcher.getFieldType(rootType, fieldName)
        if (fieldType !== undefined) {
          return {
            apexType: fieldType,
            typeName: APEX_TYPE_TO_NAME.get(fieldType) ?? rootType,
          }
        }
      }
    }

    return null
  }

  private resolveVariable(
    scope: string,
    expression: string
  ): ResolvedType | null {
    const typeName = this.findVariableType(scope, expression)
    if (!typeName) {
      return null
    }
    return {
      apexType: this.classifyType(typeName),
      typeName,
    }
  }

  private findVariableType(scope: string, varName: string): string | undefined {
    const key = identifierKey(varName)
    const scopeType = this.variableScopes.get(scope)?.get(key)
    if (scopeType) {
      return scopeType
    }
    return this.classFields.get(key)
  }

  private classifyType(typeName: string): ApexType {
    return classifyApexType(typeName, this.matchers)
  }
}
