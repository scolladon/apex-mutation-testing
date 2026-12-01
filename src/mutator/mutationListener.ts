import { ParserRuleContext } from 'antlr4ts'
import { ApexParserListener } from 'apex-parser'
import {
  isLineSkipped,
  isLineWithinAllowed,
} from '../service/lineEligibility.js'
import type { SkipPattern } from '../service/skipPattern.js'
import { ApexMutation } from '../type/ApexMutation.js'
import { BaseListener } from './baseListener.js'

export class MutationListener implements ApexParserListener {
  // ApexParserListener's members are all optional, so a class declaring none of
  // them is a weak-type mismatch; a type-only member restores the overlap
  // without a runtime field the Proxy or ParseTreeWalker could see.
  declare visitErrorNode?: ApexParserListener['visitErrorNode']
  private listeners: BaseListener[]
  // Memoised dispatch table: method name → listeners that implement it.
  // Populated lazily per method on first invocation so Proxy traps for
  // unknown ANTLR hooks do not re-scan every listener on every AST node.
  private readonly dispatchCache = new Map<string | symbol, BaseListener[]>()
  _mutations: ApexMutation[] = []

  public getMutations() {
    return this._mutations
  }

  constructor(
    listeners: BaseListener[],
    protected readonly coveredLines: Set<number>,
    protected readonly skipPatterns: SkipPattern[] = [],
    protected readonly allowedLines: Set<number> | undefined = undefined,
    protected readonly sourceLines: string[] = []
  ) {
    this.listeners = listeners

    this.listeners.forEach(listener => {
      listener.setCoveredLines?.(coveredLines)
    })
    // Share mutations array across all listeners
    this.listeners
      .filter(listener => '_mutations' in listener)
      .forEach(listener => {
        ;(listener as BaseListener)._mutations = this._mutations
      })

    // Create a proxy that automatically forwards all method calls to listeners.
    // Per-trap cost is now O(K) where K = listeners implementing the hook
    // (typically 1-2), not O(N) over all 25 mutators.
    return new Proxy(this, {
      get: (target, prop) => {
        if (prop in target) {
          return target[prop]
        }

        return (...args: unknown[]) => {
          // No arity guard: `args` is a rest parameter so it is always an
          // array, and a missing context is absorbed by the optional chaining
          // below — `isLineEligible(undefined)` is false.
          const ctx = args[0] as ParserRuleContext
          if (this.isLineEligible(ctx?.start?.line)) {
            const subscribers = this.resolveSubscribers(prop)
            for (const listener of subscribers) {
              ;(listener[prop] as Function).apply(listener, args)
            }
          }
        }
      },
    })
  }

  private resolveSubscribers(prop: string | symbol): BaseListener[] {
    const cached = this.dispatchCache.get(prop)
    // Memoisation only: a forced miss recomputes the identical subscriber list.
    // Stryker disable next-line ConditionalExpression: cache hit is not observable.
    if (cached !== undefined) return cached
    const subs = this.listeners.filter(
      listener => prop in listener && typeof listener[prop] === 'function'
    )
    this.dispatchCache.set(prop, subs)
    return subs
  }

  private isLineEligible(line: number): boolean {
    if (!line) {
      return false
    }
    if (!this.coveredLines.has(line)) {
      return false
    }
    if (!isLineWithinAllowed(line, this.allowedLines)) {
      return false
    }
    return !isLineSkipped(line, this.skipPatterns, this.sourceLines)
  }
}
