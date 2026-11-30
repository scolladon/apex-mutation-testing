import { defineSuite } from './vitest.config.base'

export default defineSuite({
  test: {
    include: ['**/test/unit/**/*.test.ts', '**/test/integration/**/*.test.ts'],
    // Stryker runs the suite from a sandbox whose node_modules is a link to the
    // project's, so every dependency resolves outside the sandbox. With Vitest's
    // on-disk module cache, on by default since 5.1, such a dependency then
    // fails to load ("Cannot find module '/@fs/...'") and about half the mutants
    // come back as runtime errors instead of verdicts.
    fsModuleCache: false,
  },
})
