import { ParserRuleContext } from 'antlr4ts'
import type { ApexType } from '../type/ApexMethod.js'
import {
  APEX_TYPE,
  getDefaultValueForApexType,
  listElementOf,
} from '../type/ApexMethod.js'
import { TypeRegistry } from '../type/TypeRegistry.js'
import { BaseListener } from './baseListener.js'

interface TypeInfo {
  apexType: ApexType
  typeName: string
}

const SKIP_TYPES: ReadonlySet<ApexType> = new Set([
  APEX_TYPE.VOID,
  APEX_TYPE.BOOLEAN,
  APEX_TYPE.SOBJECT,
  APEX_TYPE.OBJECT,
  APEX_TYPE.APEX_CLASS,
  APEX_TYPE.DATE,
  APEX_TYPE.DATETIME,
  APEX_TYPE.TIME,
])

const SET_PREFIX = 'set<'
const MAP_PREFIX = 'map<'
const WHITESPACE = /\s/g
const NO_EMPTY_TOKEN_TEXTS: ReadonlySet<string> = new Set()

// Match keys, never emitted source: `.text` joins tokens without whitespace
// or comments, so `new Set<String>()` reads `newSet<String>()`, and an
// already-empty collection reads as exactly one of these once case-folded.
const emptyCollectionTokenTexts = (typeName: string): ReadonlySet<string> => {
  const type = typeName.replace(WHITESPACE, '').toLowerCase()
  const element = listElementOf(type)
  if (element !== null) {
    return new Set([
      `newlist<${element}>()`,
      `newlist<${element}>{}`,
      `new${element}[]{}`,
      `new${element}[0]`,
    ])
  }
  return type.startsWith(SET_PREFIX) || type.startsWith(MAP_PREFIX)
    ? new Set([`new${type}()`, `new${type}{}`])
    : NO_EMPTY_TOKEN_TEXTS
}

export class EmptyReturnMutator extends BaseListener {
  constructor(typeRegistry?: TypeRegistry) {
    super(typeRegistry)
  }

  enterReturnStatement(ctx: ParserRuleContext): void {
    const typeInfo = this.getTypeInfoForMutation(ctx)
    if (!typeInfo) {
      return
    }

    if (SKIP_TYPES.has(typeInfo.apexType)) {
      return
    }

    if (!ctx.children) {
      return
    }

    // No length check: `return;` yields a terminal ';' at index 1, which the
    // instanceof guard below rejects.

    const expressionNode = ctx.children[1]
    // Unreachable via the parser: a bare `return;` only occurs in a void method,
    // whose type is filtered by SKIP_TYPES above, so child 1 is always the
    // returned expression here.
    // Stryker disable next-line ConditionalExpression,BlockStatement: unreachable.
    if (!(expressionNode instanceof ParserRuleContext)) {
      return
    }

    if (this.isEmptyValue(typeInfo.typeName, expressionNode.text)) {
      return
    }

    const emptyValue = getDefaultValueForApexType(
      typeInfo.apexType,
      typeInfo.typeName
    )
    if (emptyValue) {
      this.createMutationFromParserRuleContext(expressionNode, emptyValue)
    }
  }

  private getTypeInfoForMutation(ctx: ParserRuleContext): TypeInfo | null {
    if (!this.typeRegistry) {
      return null
    }
    const methodName = this.getEnclosingMethodName(ctx)
    // Not observable: a return statement always sits inside a method, and even
    // without one `resolveType(undefined)` misses the table and the `!resolved`
    // check below returns null all the same.
    // Stryker disable next-line ConditionalExpression,BlockStatement: same result either way.
    if (!methodName) {
      return null
    }
    const resolved = this.typeRegistry.resolveType(methodName)
    if (!resolved) {
      return null
    }
    return { apexType: resolved.apexType, typeName: resolved.typeName }
  }

  public isEmptyValue(type: string, expressionText: string): boolean {
    const lowerType = type.toLowerCase()

    // A Map, not a Record: an Apex type named `Constructor` folds to the key
    // `constructor`, which a plain-object lookup resolves to
    // `Object.prototype.constructor` instead of `undefined`.
    const emptyValuePatterns = new Map<string, (expr: string) => boolean>([
      ['string', expr => expr === "''"],
      ['integer', expr => expr === '0'],
      // `0.0` is already covered by the /^0\.0+$/ pattern, so it needs no
      // separate comparison.
      ['double', expr => expr === '0' || !!expr.match(/^0\.0+$/)],
      ['decimal', expr => expr === '0' || !!expr.match(/^0\.0+$/)],
      ['long', expr => expr === '0' || expr === '0L'],
    ])

    const emptyTokenTexts = emptyCollectionTokenTexts(type)
    if (emptyTokenTexts.size > 0) {
      return emptyTokenTexts.has(expressionText.toLowerCase())
    }

    if (expressionText === 'null') {
      return true
    }

    const checkPattern = emptyValuePatterns.get(lowerType)
    if (checkPattern) {
      return checkPattern(expressionText)
    }

    return false
  }
}
