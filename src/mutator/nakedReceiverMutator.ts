import { DotExpressionContext } from 'apex-parser'
import { isSameType, TypeRegistry } from '../type/TypeRegistry.js'
import { resolveDotMethodCall, sourceText } from './astUtils.js'
import { BaseListener } from './baseListener.js'

export class NakedReceiverMutator extends BaseListener {
  constructor(typeRegistry?: TypeRegistry) {
    super(typeRegistry)
  }

  enterDotExpression(ctx: DotExpressionContext): void {
    if (!this.typeRegistry) {
      return
    }

    const info = resolveDotMethodCall(ctx, this.typeRegistry)
    if (!info) {
      return
    }

    const receiver = ctx.children![0]
    const receiverType = this.typeRegistry.resolveType(
      info.enclosingMethod,
      receiver.text
    )
    if (!receiverType) {
      return
    }

    if (isSameType(receiverType, info.returnType)) {
      this.createMutationFromParserRuleContext(ctx, sourceText(receiver))
    }
  }
}
