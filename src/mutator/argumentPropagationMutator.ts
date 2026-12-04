import { ParserRuleContext } from 'antlr4ts'
import { DotExpressionContext, MethodCallExpressionContext } from 'apex-parser'
import {
  isSameType,
  type ResolvedType,
  TypeRegistry,
} from '../type/TypeRegistry.js'
import {
  extractArguments,
  resolveDotMethodCall,
  resolveExpressionType,
  sourceText,
} from './astUtils.js'
import { BaseListener } from './baseListener.js'

export class ArgumentPropagationMutator extends BaseListener {
  constructor(typeRegistry?: TypeRegistry) {
    super(typeRegistry)
  }

  enterMethodCallExpression(ctx: MethodCallExpressionContext): void {
    if (ctx.childCount !== 1) {
      return
    }

    const methodCall = ctx.getChild(0)
    if (!(methodCall instanceof ParserRuleContext)) {
      return
    }
    if (!methodCall.children || methodCall.children.length < 3) {
      return
    }

    const methodName = methodCall.children[0].text
    if (!this.typeRegistry) {
      return
    }

    const scope = this.getEnclosingScope(ctx)

    const methodReturnType = this.typeRegistry.resolveType(
      scope,
      `${methodName}()`
    )
    if (!methodReturnType) {
      return
    }

    const args = extractArguments(methodCall)
    // Early-out only: with no arguments the loop inside
    // createMutationsForMatchingArgs has no iterations and emits nothing.
    // Stryker disable next-line ConditionalExpression,BlockStatement: shortcut only.
    if (args.length === 0) {
      return
    }

    this.createMutationsForMatchingArgs(ctx, args, methodReturnType, scope)
  }

  enterDotExpression(ctx: DotExpressionContext): void {
    if (!this.typeRegistry) {
      return
    }

    const info = resolveDotMethodCall(ctx, this.typeRegistry)
    if (!info) {
      return
    }

    const args = extractArguments(info.dotMethodCall)
    // Stryker disable next-line ConditionalExpression,BlockStatement: shortcut only.
    if (args.length === 0) {
      return
    }

    this.createMutationsForMatchingArgs(ctx, args, info.returnType, info.scope)
  }

  private createMutationsForMatchingArgs(
    ctx: ParserRuleContext,
    args: ParserRuleContext[],
    returnType: ResolvedType,
    scope: string
  ): void {
    for (const arg of args) {
      const argType = resolveExpressionType(arg.text, scope, this.typeRegistry!)
      if (argType && isSameType(argType, returnType)) {
        this.createMutationFromParserRuleContext(ctx, sourceText(arg))
      }
    }
  }
}
