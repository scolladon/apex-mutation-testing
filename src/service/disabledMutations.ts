import { Token } from 'antlr4ts'
import { ApexLexer, type CommonTokenStream } from 'apex-parser'
import type { ApexMutation } from '../type/ApexMutation.js'
import {
  type DisableCommentReading,
  readDisableComment,
} from './disableComment.js'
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

type DirectiveReading = Extract<DisableCommentReading, { kind: 'directive' }>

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

interface PartitionedNames {
  readonly known: string[]
  readonly unknown: string[]
}

const NOTHING_READ: ReadComment = { directive: undefined, problems: [] }

const partitionNames = (
  names: readonly string[],
  registeredNames: readonly string[]
): PartitionedNames => {
  const registered = new Set(registeredNames.map(fold))
  return {
    known: names.filter(name => registered.has(fold(name))),
    unknown: distinctByFold(names.filter(name => !registered.has(fold(name)))),
  }
}

const toDirective = (
  token: Token,
  reading: DirectiveReading,
  names: readonly string[]
): Directive => ({
  verb: reading.verb,
  scope: reading.scope,
  names: names.map(fold),
  anchorLine: anchorLineOf(token),
  comment: { line: token.line, reason: reading.reason },
})

const readDirective = (
  token: Token,
  reading: DirectiveReading,
  registeredNames: readonly string[]
): ReadComment => {
  const { known, unknown } = partitionNames(
    reading.mutators.names,
    registeredNames
  )
  const names = reading.mutators.all ? registeredNames : known
  return {
    directive: toDirective(token, reading, names),
    problems: unknown.map(name => ({
      kind: 'unknown-mutator',
      line: token.line,
      name,
    })),
  }
}

const readComment = (
  token: Token,
  registeredNames: readonly string[]
): ReadComment => {
  const reading = readDisableComment(bodyOf(token))
  if (reading.kind === 'not-a-directive') {
    return NOTHING_READ
  }
  if (reading.kind === 'malformed') {
    return {
      ...NOTHING_READ,
      problems: [{ kind: 'malformed', line: token.line }],
    }
  }
  return readDirective(token, reading, registeredNames)
}

const firstLineAfter = (
  anchorLine: number,
  codeLines: readonly number[]
): number | undefined => {
  let low = 0
  let high = codeLines.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (codeLines[middle] <= anchorLine) {
      low = middle + 1
    } else {
      high = middle
    }
  }
  return codeLines[low]
}

interface PlacedDirectives {
  readonly ranges: readonly Directive[]
  readonly nextLinesByTarget: ReadonlyMap<number, readonly Directive[]>
}

// Resolves each next-line target once, so the per-mutation-line walk below
// never rescans the code lines.
const placeDirectives = (
  directives: readonly Directive[],
  codeLines: readonly number[]
): PlacedDirectives => {
  const nextLinesByTarget = new Map<number, Directive[]>()
  for (const directive of directives.filter(d => d.scope === 'next-line')) {
    const target = firstLineAfter(directive.anchorLine, codeLines)
    if (target !== undefined) {
      nextLinesByTarget.set(target, [
        ...(nextLinesByTarget.get(target) ?? []),
        directive,
      ])
    }
  }
  return {
    ranges: directives.filter(d => d.scope === 'range'),
    nextLinesByTarget,
  }
}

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

type DisabledState = ReadonlyMap<string, DisablingComment>

const overlayNextLines = (
  rangeState: DisabledState,
  nextLines: readonly Directive[]
): DisabledState => {
  const state = new Map(rangeState)
  for (const directive of nextLines) {
    apply(state, directive)
  }
  return state
}

// One forward sweep over the sorted lines: ranges are in source order, so the
// range state only grows by the directives passed since the previous line.
const statesByLine = (
  lines: readonly number[],
  placed: PlacedDirectives
): Map<number, DisabledState> => {
  const rangeState = new Map<string, DisablingComment>()
  const states = new Map<number, DisabledState>()
  let passed = 0
  for (const line of lines) {
    while (placed.ranges[passed]?.anchorLine < line) {
      apply(rangeState, placed.ranges[passed++])
    }
    const nextLines = placed.nextLinesByTarget.get(line) ?? []
    states.set(line, overlayNextLines(rangeState, nextLines))
  }
  return states
}

const disablingCommentsOf = (
  mutations: readonly RegisteredMutation[],
  placed: PlacedDirectives
): Map<ApexMutation, DisablingComment> => {
  const lineOf = (mutation: RegisteredMutation) =>
    mutation.target.startToken.line
  const lines = [...new Set(mutations.map(lineOf))].sort((a, b) => a - b)
  const states = statesByLine(lines, placed)
  const disabled = new Map<ApexMutation, DisablingComment>()
  for (const mutation of mutations) {
    const comment = states
      .get(lineOf(mutation))!
      .get(fold(mutation.registryName))
    if (comment) {
      disabled.set(mutation, comment)
    }
  }
  return disabled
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
  const placed = placeDirectives(directives, codeLinesOf(tokens))
  return {
    disabled: disablingCommentsOf(mutations, placed),
    problems: read.flatMap(r => r.problems),
  }
}
