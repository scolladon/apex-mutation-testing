// The one formula every engine scores with, so a --threshold means the same
// thing whichever command enforces it. What varies per engine is only which
// statuses count as detected and which leave the denominator — the policy —
// never the arithmetic: the score is a plain percentage, never rounded.
// An empty denominator has no score, as Stryker reports NaN.
export interface ScorePolicy {
  detected: ReadonlySet<string>
  excluded: ReadonlySet<string>
}

// A fault raised while the tests ran comes back as a failing test row, i.e.
// Killed. An Apex mutant only ends up RuntimeError when evaluate() itself
// threw — a transport or deploy failure — which says nothing about the tests,
// so it leaves the denominator instead of inflating the score.
// An Ignored mutant was disabled by a comment and never run, so it says nothing
// about the tests and leaves the denominator.
export const APEX_SCORE_POLICY: ScorePolicy = {
  detected: new Set(['Killed']),
  excluded: new Set(['CompileError', 'Ignored', 'RuntimeError']),
}

// A Flow fault raised while a FlowTest runs comes back as an ordinary failing
// test row, i.e. Killed. The only way a Flow mutant ends up RuntimeError is a
// transport failure — the test run itself never answered — which says nothing
// about the mutant, so it leaves the denominator instead of inflating the score.
export const FLOW_SCORE_POLICY: ScorePolicy = {
  detected: new Set(['Killed']),
  excluded: new Set(['CompileError', 'RuntimeError']),
}

export const calculateMutationScore = (
  statuses: readonly string[],
  policy: ScorePolicy
): number | null => {
  const scored = statuses.filter(status => !policy.excluded.has(status))
  if (scored.length === 0) {
    return null
  }
  const detected = scored.filter(status => policy.detected.has(status)).length
  return (detected / scored.length) * 100
}
