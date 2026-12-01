export type DisableCommentReading =
  | { readonly kind: 'not-a-directive' }
  | { readonly kind: 'malformed' }
  | {
      readonly kind: 'directive'
      readonly verb: 'disable' | 'restore'
      readonly scope: 'next-line' | 'range'
      readonly mutators: {
        readonly all: boolean
        readonly names: readonly string[]
      }
      readonly reason: string | undefined
    }

const DIRECTIVE_KEYWORD = 'apex-mutation-testing'
const NEXT_LINE = 'next-line'
const ALL_MUTATORS = 'all'
const REASON_SEPARATOR = ':'
const MUTATOR_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/
const WHITESPACE = /\s+/
const VERBS = ['disable', 'restore'] as const

type Verb = (typeof VERBS)[number]

const isVerb = (word: string | undefined): word is Verb =>
  VERBS.some(verb => verb === word)

const NOT_A_DIRECTIVE = { kind: 'not-a-directive' } as const
const MALFORMED = { kind: 'malformed' } as const

const splitReason = (body: string): { head: string; reason?: string } => {
  const separatorAt = body.indexOf(REASON_SEPARATOR)
  if (separatorAt === -1) {
    return { head: body }
  }
  const reason = body.slice(separatorAt + 1).trim()
  return {
    head: body.slice(0, separatorAt),
    reason: reason === '' ? undefined : reason,
  }
}

const readMutators = (
  words: readonly string[]
): { all: boolean; names: string[] } | undefined => {
  const entries = words
    .join(' ')
    .split(',')
    .map(entry => entry.trim())
  if (!entries.every(entry => MUTATOR_NAME_PATTERN.test(entry))) {
    return undefined
  }
  const isAll = (entry: string) => entry.toLowerCase() === ALL_MUTATORS
  return {
    all: entries.some(isAll),
    names: entries.filter(entry => !isAll(entry)),
  }
}

export const readDisableComment = (
  commentBody: string
): DisableCommentReading => {
  const { head, reason } = splitReason(commentBody.trim())
  const [keyword, rawVerb, ...rest] = head.trim().split(WHITESPACE)
  if (keyword.toLowerCase() !== DIRECTIVE_KEYWORD) {
    return NOT_A_DIRECTIVE
  }
  const verb = rawVerb?.toLowerCase()
  if (!isVerb(verb)) {
    return MALFORMED
  }
  const isNextLine = rest[0]?.toLowerCase() === NEXT_LINE
  const mutators = readMutators(isNextLine ? rest.slice(1) : rest)
  if (mutators === undefined) {
    return MALFORMED
  }
  return {
    kind: 'directive',
    verb,
    scope: isNextLine ? NEXT_LINE : 'range',
    mutators,
    reason,
  }
}
