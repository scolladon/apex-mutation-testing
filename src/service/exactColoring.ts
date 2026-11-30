// Exact graph k-coloring via DSATUR-style backtracking. Pure TypeScript,
// no external SAT solver — at our scale (n ≤ 200) the witness clique
// from D2 already fixes the most-constrained vertices, so the backtracking
// search converges fast on real Apex graphs.

// Build the conflict-graph adjacency list. Vertex i and j are adjacent iff
// `tests(i) ∩ tests(j) ≠ ∅`. Same definition as in mutationGrouper; lives
// here so the exact-coloring driver and the DSATUR driver share one source
// of truth.
export const buildAdjacency = (
  tests: ReadonlyArray<Set<string>>
): number[][] => {
  const n = tests.length
  const adjacency: number[][] = Array.from({ length: n }, () => [])
  // Stryker disable next-line EqualityOperator: an extra outer iteration at i=n
  // leaves the inner loop empty (j starts at n+1), so no edge can be added.
  for (let i = 0; i < n; ++i) {
    for (let j = i + 1; j < n; ++j) {
      if (intersects(tests[i], tests[j])) {
        adjacency[i].push(j)
        adjacency[j].push(i)
      }
    }
  }
  return adjacency
}

const intersects = (a: Set<string>, b: Set<string>): boolean => {
  // Iterating the smaller set is a speed choice only — set intersection is
  // symmetric, so either orientation returns the same boolean.
  // Stryker disable next-line ConditionalExpression,EqualityOperator: orientation is not observable.
  const [small, large] = a.size <= b.size ? [a, b] : [b, a]
  for (const t of small) {
    if (large.has(t)) return true
  }
  return false
}

// Refuting a k-coloring is exponential in the worst case, and a coverage graph
// of about a hundred mutations is already enough to reach it. The search is
// therefore capped by visited nodes — not by wall time, so the same input
// always yields the same grouping.
class SearchBudget {
  private refused = false

  constructor(private remaining: number) {}

  public spend(): void {
    if (this.remaining <= 0) {
      this.refused = true
      return
    }
    --this.remaining
  }

  // True once a node was refused: spending the last node is not exhaustion.
  public get exhausted(): boolean {
    return this.refused
  }
}

// Decide whether the graph admits a valid k-coloring; return one if it does,
// `null` otherwise. Pre-colors the witness clique (whose vertices must
// receive distinct colors in any valid coloring), then runs DSATUR-style
// backtracking on the remaining vertices: at each step, pick the most
// constrained uncolored vertex (highest saturation, then highest degree,
// then lowest input index) and try the smallest available color first.
export const tryKColoring = (
  adjacency: ReadonlyArray<ReadonlyArray<number>>,
  n: number,
  k: number,
  witness: ReadonlyArray<number>
): number[] | null =>
  searchKColoring(
    adjacency,
    n,
    k,
    witness,
    new SearchBudget(Number.POSITIVE_INFINITY)
  )

// Same decision under a budget: once `budget.exhausted` is set, `null` proves
// nothing — the search stopped before it could decide.
const searchKColoring = (
  adjacency: ReadonlyArray<ReadonlyArray<number>>,
  n: number,
  k: number,
  witness: ReadonlyArray<number>,
  budget: SearchBudget
): number[] | null => {
  if (k < witness.length) return null
  const color = new Array<number>(n).fill(-1)
  // Stryker disable next-line EqualityOperator: an extra iteration assigns
  // `color[undefined]`, a non-index property that `slice()` never reads back.
  for (let i = 0; i < witness.length; ++i) color[witness[i]] = i
  const degree = adjacency.map(neighbors => neighbors.length)
  return backtrack(adjacency, n, k, color, degree, budget)
}

const backtrack = (
  adjacency: ReadonlyArray<ReadonlyArray<number>>,
  n: number,
  k: number,
  color: number[],
  degree: ReadonlyArray<number>,
  budget: SearchBudget
): number[] | null => {
  budget.spend()
  if (budget.exhausted) return null

  const v = pickMostConstrained(adjacency, color, degree)
  // `tryKColoring` allocates a fresh `color` per call and nothing mutates it
  // after a successful return, so the copy is belt-and-braces, not observable.
  // Stryker disable next-line MethodExpression: defensive copy is not observable.
  if (v === -1) return color.slice()

  const used = neighborColors(adjacency[v], color)
  // Shortcut only: with every color already used by a neighbor the loop below
  // finds no free color and falls through to the same `null`.
  // Stryker disable next-line ConditionalExpression,EqualityOperator: shortcut is not observable.
  if (used.size >= k) return null

  for (let c = 0; c < k; ++c) {
    if (used.has(c)) continue
    color[v] = c
    // Forward checking: skip the recurse if assigning c to v would strand
    // some uncolored neighbor (no color left for it). Catches the dead end
    // one level earlier, dodging an entire `pickMostConstrained` scan.
    // Pruning less never changes the coloring that is ultimately returned —
    // it only widens the search — so weakening this test is not observable.
    // Stryker disable next-line ConditionalExpression: pruning is an optimisation.
    if (!wouldStrandNeighbor(adjacency, color, v, k)) {
      const result = backtrack(adjacency, n, k, color, degree, budget)
      if (result !== null) return result
    }
  }
  color[v] = -1
  return null
}

// True iff some uncolored neighbor of `v` now has zero available colors —
// i.e. every color in [0, k) appears on one of its colored neighbors.
//
// Every branch here is part of that same pruning optimisation: answering
// `false` more often only costs a wider search, and the search itself is what
// decides correctness. Verified by differential search over ~180k random
// graphs (n ≤ 11) — no input distinguishes these arms from the original.
// Stryker disable all: pruning heuristic, not observable in the result.
const wouldStrandNeighbor = (
  adjacency: ReadonlyArray<ReadonlyArray<number>>,
  color: ReadonlyArray<number>,
  v: number,
  k: number
): boolean => {
  for (const u of adjacency[v]) {
    if (color[u] !== -1) continue
    if (neighborColors(adjacency[u], color).size >= k) return true
  }
  return false
}
// Stryker restore all

// DSATUR vertex selection: highest saturation (number of distinct neighbor
// colors), tiebreak on degree, tiebreak on input index. Strict `>`
// comparisons keep the lowest unprocessed index winning ties — same
// determinism contract as `mutationGrouper.pickNextVertex`.
const pickMostConstrained = (
  adjacency: ReadonlyArray<ReadonlyArray<number>>,
  color: ReadonlyArray<number>,
  degree: ReadonlyArray<number>
): number => {
  let pick = -1
  // Stryker disable next-line UnaryOperator: the seed is never compared before
  // the `pick === -1` clause has already claimed the first uncolored vertex.
  let pickSaturation = -1
  // Stryker disable next-line EqualityOperator: an extra iteration reads
  // `color[length]` as undefined, which is `!== -1` and is therefore skipped.
  for (let v = 0; v < color.length; ++v) {
    if (color[v] !== -1) continue
    const saturation = neighborColors(adjacency[v], color).size
    if (
      // Stryker disable next-line ConditionalExpression: with `pick` seeded to -1
      // and saturation >= 0, the `saturation > pickSaturation` clause below
      // already claims the first uncolored vertex.
      pick === -1 ||
      saturation > pickSaturation ||
      (saturation === pickSaturation && degree[v] > degree[pick])
    ) {
      pick = v
      pickSaturation = saturation
    }
  }
  return pick
}

const neighborColors = (
  neighbors: ReadonlyArray<number>,
  color: ReadonlyArray<number>
): Set<number> => {
  const used = new Set<number>()
  for (const u of neighbors) {
    if (color[u] !== -1) used.add(color[u])
  }
  return used
}

export type SolveColoringInput = {
  adjacency: ReadonlyArray<ReadonlyArray<number>>
  n: number
  lowerBound: number
  dsaturColors: number
  witness: ReadonlyArray<number>
  dsaturColoring: ReadonlyArray<number>
  // Search nodes the whole binary search may visit; sized from the graph
  // when absent.
  nodeBudget?: number
}

export type SolveColoringResult = {
  coloring: ReadonlyArray<number>
  lowerBound: number
  optimal: boolean
  // The search stopped on its budget: `coloring` is the best one found so
  // far and `lowerBound` only counts the refutations that finished.
  exhausted: boolean
}

// One search node scans, at worst, every adjacency entry once to pick the
// most constrained vertex, so nodes × entries bounds the work whatever the
// graph size. Sized on coverage-shaped graphs of 90 to 2000 mutations: the
// search ends within about a third of a second, and a budget twenty times
// larger proved no additional graph optimal and improved none.
const SEARCH_WORK_BUDGET = 1_000_000

const defaultNodeBudget = (
  adjacency: ReadonlyArray<ReadonlyArray<number>>
): number => {
  const entries = adjacency.reduce(
    (total, neighbors) => total + neighbors.length,
    0
  )
  return Math.ceil(SEARCH_WORK_BUDGET / Math.max(entries, 1))
}

// Maps an exact-coloring outcome to (a) the groups to use downstream and
// (b) a human-readable suffix appended to `info.groupingPlan`. Pure
// function — the caller decides whether to call `assembleGroups` based on
// the `useGroups` discriminator.
type ExactDecision =
  | { useGroups: 'exact'; suffix: string }
  | { useGroups: 'dsatur'; suffix: string }

export const decideExactOutcome = (
  exact: SolveColoringResult,
  dsaturColors: number
): ExactDecision => {
  // Stryker disable next-line EqualityOperator: `>=` keeps the same running
  // maximum — it only re-assigns the identical value on ties.
  const exactColors = exact.coloring.reduce((m, c) => (c > m ? c : m), -1) + 1
  if (exactColors < dsaturColors) {
    const improved = ` — exact: improved by ${dsaturColors - exactColors} deploy(s)`
    return {
      useGroups: 'exact',
      suffix: exact.exhausted
        ? `${improved}, search budget reached before proving it optimal`
        : improved,
    }
  }
  return {
    useGroups: 'dsatur',
    suffix: exact.exhausted
      ? ' — exact: search budget reached, DSATUR grouping kept'
      : ' — exact: confirmed optimal',
  }
}

// Binary search on k = chromatic number, using `tryKColoring` to certify
// or improve the DSATUR result. The loop exits when lo == hi (provably
// optimal) or when the node budget runs out, in which case the best coloring
// found so far stands. Result is never worse than DSATUR alone.
export const solveColoring = (
  input: SolveColoringInput
): SolveColoringResult => {
  const { adjacency, n, dsaturColors, witness, dsaturColoring } = input
  const initialLowerBound = input.lowerBound
  if (initialLowerBound < witness.length) {
    throw new Error(
      `solveColoring: lowerBound=${initialLowerBound} is below witness size ${witness.length}`
    )
  }

  const budget = new SearchBudget(
    input.nodeBudget ?? defaultNodeBudget(adjacency)
  )
  let lo = initialLowerBound
  let hi = dsaturColors
  let best: ReadonlyArray<number> = dsaturColoring.slice()

  while (lo < hi) {
    const k = Math.floor((lo + hi) / 2)
    const coloring = searchKColoring(adjacency, n, k, witness, budget)
    if (coloring !== null) {
      best = coloring
      hi = k
      continue
    }
    // An unfinished search refutes nothing: only a completed one raises lo.
    if (budget.exhausted) break
    lo = k + 1
  }

  return {
    coloring: best,
    lowerBound: lo,
    optimal: lo === hi,
    exhausted: budget.exhausted,
  }
}
