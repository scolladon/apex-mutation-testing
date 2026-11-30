import { readFileSync, writeFileSync } from 'node:fs'

/**
 * Converts the Vitest JSON report of a benchmark run to the
 * benchmark-action/github-action-benchmark format.
 *
 * Vitest JSON report structure (v5.x), benchmarks only:
 * {
 *   "testResults": [{
 *     "name": "test/perf/pipeline.bench.ts",
 *     "assertionResults": [{
 *       "title": "pipeline-small-compute-mutations",
 *       "benchmarks": [{
 *         "tasks": [{
 *           "name": "pipeline-small-compute-mutations",
 *           "period": 1.304,             // mean time of one iteration, ms
 *           "latency": { "mean": 1.304, "rme": 1.76, ... },
 *           "throughput": { "mean": 812.3, ... }
 *         }]
 *       }]
 *     }]
 *   }]
 * }
 *
 * benchmark-action customBiggerIsBetter format:
 * [{ "name": "...", "unit": "ops/sec", "value": 1234, "range": "±1.2%" }]
 *
 * benchmark-action customSmallerIsBetter format:
 * [{ "name": "...", "unit": "ms", "value": 0.81, "range": "±1.2%" }]
 */

const inputPath = 'perf-raw.json'
const runtimeOutputPath = 'perf-runtime.json'
const memoryOutputPath = 'perf-memory.json'
const MS_PER_SECOND = 1000

const raw = JSON.parse(readFileSync(inputPath, 'utf-8'))

const tasks = (raw.testResults || [])
  .flatMap(file => file.assertionResults || [])
  .flatMap(test => test.benchmarks || [])
  .flatMap(benchmark => benchmark.tasks || [])

// Operations per second are derived from the mean time of one iteration, as
// they were before Vitest 5: its own throughput figure averages per-sample
// rates, which reads higher for the same run and would show every benchmark
// as faster against a baseline measured the old way.
const runtimeEntries = tasks.map(task => ({
  name: task.name,
  unit: 'ops/sec',
  value: Math.round(MS_PER_SECOND / task.period),
  range: `±${task.latency.rme.toFixed(2)}%`,
}))

const memoryEntries = tasks.map(task => ({
  name: task.name,
  unit: 'ms',
  value: Number(task.latency.mean.toFixed(4)),
  range: `±${task.latency.rme.toFixed(2)}%`,
}))

writeFileSync(runtimeOutputPath, JSON.stringify(runtimeEntries, null, 2))
writeFileSync(memoryOutputPath, JSON.stringify(memoryEntries, null, 2))

// biome-ignore lint/suspicious/noConsole: reporting benchmark results
console.info(
  `Written ${runtimeEntries.length} runtime entries to ${runtimeOutputPath}`
)
// biome-ignore lint/suspicious/noConsole: reporting benchmark results
console.info(
  `Written ${memoryEntries.length} latency entries to ${memoryOutputPath}`
)

for (const entry of runtimeEntries) {
  // biome-ignore lint/suspicious/noConsole: reporting benchmark results
  console.info(`  ${entry.name}: ${entry.value} ${entry.unit} (${entry.range})`)
}
