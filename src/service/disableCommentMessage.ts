import { Messages } from '@salesforce/core'
import type { DisableCommentProblem } from './disabledMutations.js'
import { renderOrgDetail } from './engineNotice.js'

const renderProblem = (
  problem: DisableCommentProblem,
  apexClassName: string,
  messages: Messages<string>
): string =>
  problem.kind === 'unknown-mutator'
    ? messages.getMessage('info.unknownMutatorInComment', [
        renderOrgDetail(problem.name),
        String(problem.line),
        apexClassName,
      ])
    : messages.getMessage('info.malformedDisableComment', [
        String(problem.line),
        apexClassName,
      ])

export const formatDisableCommentProblems = (
  problems: readonly DisableCommentProblem[],
  apexClassName: string,
  messages: Messages<string>
): string[] =>
  problems.map(problem => renderProblem(problem, apexClassName, messages))
