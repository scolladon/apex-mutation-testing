import { ParserRuleContext } from 'antlr4ts'
import {
  ArrayExpressionContext,
  AssignExpressionContext,
  DotExpressionContext,
  IdPrimaryContext,
  PostOpExpressionContext,
  PreOpExpressionContext,
} from 'apex-parser'
import { TypeRegistry } from '../type/TypeRegistry.js'
import { BaseListener } from './baseListener.js'

export class UnaryOperatorInsertionMutator extends BaseListener {
  constructor(typeRegistry?: TypeRegistry) {
    super(typeRegistry)
  }

  enterPrimaryExpression(ctx: ParserRuleContext): void {
    if (this.isNonAssignableOperand(ctx)) {
      return
    }

    // Not observable: the IdPrimaryContext check below is the real filter, and
    // a context with a different arity never presents one as child 0.
    // Stryker disable next-line ConditionalExpression,BlockStatement: filtered downstream.
    if (ctx.childCount !== 1) {
      return
    }

    const primary = ctx.getChild(0)
    if (!(primary instanceof IdPrimaryContext)) {
      return
    }

    const text = primary.text

    if (this.typeRegistry) {
      const scope = this.getEnclosingScope(ctx)
      if (
        !this.typeRegistry.isNumericOperand(scope, text) ||
        this.typeRegistry.isFinal(scope, text)
      ) {
        return
      }
    }

    // Both tokens are always present on a parsed context, so either connective
    // yields the same truth value.
    // Stryker disable next-line LogicalOperator: operands are always present.
    if (ctx.start && ctx.stop) {
      // Post-op mutations (x++, x--) inside a return statement are always equivalent:
      // return x++ returns the pre-increment value, identical to return x.
      const inReturn = this.isInsideReturnStatement(ctx)
      if (!inReturn) {
        this.createMutation(ctx.start, ctx.stop, text, `${text}++`)
      }
      this.createMutation(ctx.start, ctx.stop, text, `++${text}`)
      if (!inReturn) {
        this.createMutation(ctx.start, ctx.stop, text, `${text}--`)
      }
      this.createMutation(ctx.start, ctx.stop, text, `--${text}`)
    }
  }

  // An operand that is not assignable would yield `a++.b`, `n++ = 1` or `n++++`,
  // which fail to compile: the mutant could only ever be a CompileError.
  private isNonAssignableOperand(ctx: ParserRuleContext): boolean {
    return (
      this.isAccessReceiver(ctx) ||
      this.isAssignmentTarget(ctx) ||
      this.isIncrementOperand(ctx)
    )
  }

  // The index of `a[i]` is assignable, so only the receiver (first child) of an
  // ArrayExpression is rejected.
  private isAccessReceiver(ctx: ParserRuleContext): boolean {
    const parent = ctx.parent
    return (
      parent instanceof DotExpressionContext ||
      (parent instanceof ArrayExpressionContext && parent.expression(0) === ctx)
    )
  }

  private isAssignmentTarget(ctx: ParserRuleContext): boolean {
    const parent = ctx.parent
    return (
      parent instanceof AssignExpressionContext && parent.expression(0) === ctx
    )
  }

  // Unary `+` / `-` carry neither INC nor DEC and keep their operand mutable.
  private isIncrementOperand(ctx: ParserRuleContext): boolean {
    const parent = ctx.parent
    return (
      parent instanceof PostOpExpressionContext ||
      (parent instanceof PreOpExpressionContext &&
        (parent.INC() !== undefined || parent.DEC() !== undefined))
    )
  }
}
