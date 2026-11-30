import { TestClassOrigins } from './TestClassOrigin.js'
import { TestClassResolutions } from './TestClassResolution.js'

export interface ApexMutationParameter {
  apexClassName: string
  apexTestClassNames: string[]
  apexTestSuiteNames?: string[]
  reportDir: string
  dryRun?: boolean
  includeMutators?: string[]
  excludeMutators?: string[]
  includeTestMethods?: string[]
  excludeTestMethods?: string[]
  threshold?: number
  configFile?: string
  skipPatterns?: string[]
  lines?: string[]
  mutationGrouping?: boolean
  testClassOrigins?: TestClassOrigins
}

// The field is not on ApexMutationParameter because that type is built before the
// perimeter is assessed; a run only exists once the resolutions do.
export interface MutationRunParameter extends ApexMutationParameter {
  testClassResolutions: TestClassResolutions
}
