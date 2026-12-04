import { ParserRuleContext } from 'antlr4ts'
import { Interval } from 'antlr4ts/misc/Interval.js'
import type { ParseTree } from 'antlr4ts/tree/ParseTree.js'
import {
  ConstructorDeclarationContext,
  DotMethodCallContext,
  ExpressionListContext,
  MethodDeclarationContext,
} from 'apex-parser'
import { APEX_TYPE } from '../type/ApexMethod.js'
import {
  CLASS_SCOPE,
  constructorScopeKey,
  methodScopeKey,
} from '../type/scopeKey.js'
import type { ResolvedType, TypeRegistry } from '../type/TypeRegistry.js'

const INTEGER_LITERAL: ResolvedType = {
  apexType: APEX_TYPE.INTEGER,
  typeName: 'Integer',
}
const LONG_LITERAL: ResolvedType = {
  apexType: APEX_TYPE.LONG,
  typeName: 'Long',
}
const DOUBLE_LITERAL: ResolvedType = {
  apexType: APEX_TYPE.DOUBLE,
  typeName: 'Double',
}
const STRING_LITERAL: ResolvedType = {
  apexType: APEX_TYPE.STRING,
  typeName: 'String',
}
const BOOLEAN_LITERAL: ResolvedType = {
  apexType: APEX_TYPE.BOOLEAN,
  typeName: 'Boolean',
}

interface DotMethodCallInfo {
  dotMethodCall: DotMethodCallContext
  methodName: string
  scope: string
  returnType: ResolvedType
}

export function findAncestor(
  ctx: ParserRuleContext,
  matches: (node: ParserRuleContext) => boolean
): ParserRuleContext | undefined {
  let current = ctx.parent as ParserRuleContext | undefined
  while (current && !matches(current)) {
    current = current.parent as ParserRuleContext | undefined
  }
  return current ?? undefined
}

const isMethod = (node: ParserRuleContext): boolean =>
  node instanceof MethodDeclarationContext

const isMember = (node: ParserRuleContext): boolean =>
  isMethod(node) || node instanceof ConstructorDeclarationContext

export function getEnclosingMethodName(ctx: ParserRuleContext): string | null {
  const method = findAncestor(ctx, isMethod)
  // A methodDeclaration always has 4 children, so child 1 is present.
  // Stryker disable next-line OptionalChaining: index 1 always exists.
  return method?.children?.[1]?.text ?? null
}

export function getEnclosingScope(ctx: ParserRuleContext): string {
  const member = findAncestor(ctx, isMember)
  if (member instanceof MethodDeclarationContext) {
    return methodScopeKey(member)
  }
  if (member instanceof ConstructorDeclarationContext) {
    return constructorScopeKey(member)
  }
  return CLASS_SCOPE
}

export function resolveDotMethodCall(
  ctx: ParserRuleContext,
  typeRegistry: TypeRegistry
): DotMethodCallInfo | null {
  if (!ctx.children || ctx.children.length < 3) {
    return null
  }

  const lastChild = ctx.children[ctx.children.length - 1]
  // Not observable: a trailing node that is not a dot-method-call has fewer
  // than 3 children, so the arity check below returns null all the same.
  // Stryker disable next-line ConditionalExpression,BlockStatement: same result either way.
  if (!(lastChild instanceof DotMethodCallContext)) {
    return null
  }

  if (!lastChild.children || lastChild.children.length < 3) {
    return null
  }

  const methodName = lastChild.children[0].text
  const scope = getEnclosingScope(ctx)

  const returnType = typeRegistry.resolveType(scope, `${methodName}()`)
  if (!returnType) {
    return null
  }

  return {
    dotMethodCall: lastChild,
    methodName,
    scope,
    returnType,
  }
}

export function extractArguments(
  methodCallCtx: ParserRuleContext
): ParserRuleContext[] {
  if (!methodCallCtx.children) {
    return []
  }

  for (const child of methodCallCtx.children) {
    if (child instanceof ExpressionListContext) {
      if (!child.children) {
        return []
      }
      return child.children.filter(
        c => c instanceof ParserRuleContext
      ) as ParserRuleContext[]
    }
  }
  return []
}

export function resolveExpressionType(
  text: string,
  scope: string,
  typeRegistry: TypeRegistry
): ResolvedType | null {
  if (/^\d/.test(text)) {
    if (/L$/i.test(text)) return LONG_LITERAL
    if (text.includes('.')) return DOUBLE_LITERAL
    return INTEGER_LITERAL
  }
  if (text.startsWith("'")) return STRING_LITERAL
  const lower = text.toLowerCase()
  if (lower === 'true' || lower === 'false') return BOOLEAN_LITERAL

  return typeRegistry.resolveType(scope, text)
}

// ParserRuleContext.text joins token texts and drops the hidden channel, so
// `a instanceof String` reads `ainstanceofString`: a replacement must be the
// source as written. A terminal is one token, so its text is already exact.
export function sourceText(node: ParseTree): string {
  if (!(node instanceof ParserRuleContext) || node.stop === undefined) {
    return node.text
  }
  const stream = node.start.inputStream
  if (stream === undefined) {
    return node.text
  }
  return stream.getText(Interval.of(node.start.startIndex, node.stop.stopIndex))
}
