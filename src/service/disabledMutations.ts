import { Token } from 'antlr4ts'
import { ApexLexer, type CommonTokenStream } from 'apex-parser'
import type { ApexMutation } from '../type/ApexMutation.js'
import { readDisableComment } from './disableComment.js'
import type { RegisteredMutation } from './mutantGenerator.js'

export interface DisablingComment {
  readonly line: number
  readonly reason: string | undefined
}

export type DisableCommentProblem =
  | {
      readonly kind: 'unknown-mutator'
      readonly line: number
      readonly name: string
    }
  | { readonly kind: 'malformed'; readonly line: number }

interface DisabledMutations {
  readonly disabled: ReadonlyMap<ApexMutation, DisablingComment>
  readonly problems: readonly DisableCommentProblem[]
}

interface Directive {
  readonly verb: 'disable' | 'restore'
  readonly scope: 'next-line' | 'range'
  readonly names: readonly string[]
  readonly anchorLine: number
  readonly comment: DisablingComment
}

const LINE_COMMENT_OPENER = '//'
const BLOCK_COMMENT_OPENER = '/*'
const BLOCK_COMMENT_CLOSER = '*/'
const NEWLINE = '\n'

const fold = (name: string): string => name.toLowerCase()

const bodyOf = (token: Token): string => {
  const text = token.text!
  return token.type === ApexLexer.LINE_COMMENT
    ? text.slice(LINE_COMMENT_OPENER.length)
    : text.slice(
        BLOCK_COMMENT_OPENER.length,
        text.length - BLOCK_COMMENT_CLOSER.length
      )
}

const anchorLineOf = (token: Token): number =>
  token.line + token.text!.split(NEWLINE).length - 1

const commentsOf = (tokens: readonly Token[]): Token[] =>
  tokens.filter(
    token =>
      token.type === ApexLexer.LINE_COMMENT || token.type === ApexLexer.COMMENT
  )

const codeLinesOf = (tokens: readonly Token[]): number[] => {
  const lines = tokens
    .filter(
      token =>
        token.channel === Token.DEFAULT_CHANNEL && token.type !== Token.EOF
    )
    .map(token => token.line)
  return [...new Set(lines)].sort((a, b) => a - b)
}

const distinctByFold = (names: readonly string[]): string[] => {
  const firstSpellings = new Map<string, string>()
  for (const name of names) {
    if (!firstSpellings.has(fold(name))) {
      firstSpellings.set(fold(name), name)
    }
  }
  return [...firstSpellings.values()]
}

interface ReadComment {
  readonly directive: Directive | undefined
  readonly problems: DisableCommentProblem[]
}

const readComment = (
  token: Token,
  registeredNames: readonly string[]
): ReadComment => {
  const reading = readDisableComment(bodyOf(token))
  if (reading.kind === 'not-a-directive') {
    return { directive: undefined, problems: [] }
  }
  if (reading.kind === 'malformed') {
    return {
      directive: undefined,
      problems: [{ kind: 'malformed', line: token.line }],
    }
  }
  const registered = new Set(registeredNames.map(fold))
  const unknown = distinctByFold(
    reading.mutators.names.filter(name => !registered.has(fold(name)))
  )
  const known = reading.mutators.names.filter(name =>
    registered.has(fold(name))
  )
  return {
    directive: {
      verb: reading.verb,
      scope: reading.scope,
      names: (reading.mutators.all ? registeredNames : known).map(fold),
      anchorLine: anchorLineOf(token),
      comment: { line: token.line, reason: reading.reason },
    },
    problems: unknown.map(name => ({
      kind: 'unknown-mutator',
      line: token.line,
      name,
    })),
  }
}

const targetLineOf = (
  directive: Directive,
  codeLines: readonly number[]
): number | undefined => codeLines.find(line => line > directive.anchorLine)

const apply = (
  state: Map<string, DisablingComment>,
  directive: Directive
): void => {
  for (const name of directive.names) {
    if (directive.verb === 'disable') {
      state.set(name, directive.comment)
    } else {
      state.delete(name)
    }
  }
}

const stateAt = (
  line: number,
  directives: readonly Directive[],
  codeLines: readonly number[]
): Map<string, DisablingComment> => {
  const state = new Map<string, DisablingComment>()
  const ranges = directives.filter(
    d => d.scope === 'range' && d.anchorLine < line
  )
  const nextLines = directives.filter(
    d => d.scope === 'next-line' && targetLineOf(d, codeLines) === line
  )
  for (const directive of [...ranges, ...nextLines]) {
    apply(state, directive)
  }
  return state
}

export const findDisabledMutations = (
  mutations: readonly RegisteredMutation[],
  tokenStream: Pick<CommonTokenStream, 'getTokens'>,
  registeredNames: readonly string[]
): DisabledMutations => {
  const tokens = tokenStream.getTokens()
  const read = commentsOf(tokens).map(token =>
    readComment(token, registeredNames)
  )
  const directives = read.flatMap(r => (r.directive ? [r.directive] : []))
  const codeLines = codeLinesOf(tokens)
  const stateByLine = new Map<number, Map<string, DisablingComment>>()
  const disabled = new Map<ApexMutation, DisablingComment>()
  for (const mutation of mutations) {
    const line = mutation.target.startToken.line
    if (!stateByLine.has(line)) {
      stateByLine.set(line, stateAt(line, directives, codeLines))
    }
    const comment = stateByLine.get(line)!.get(fold(mutation.registryName))
    if (comment) {
      disabled.set(mutation, comment)
    }
  }
  return { disabled, problems: read.flatMap(r => r.problems) }
}
