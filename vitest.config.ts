import { defineSuite } from './vitest.config.base'

export default defineSuite({
  test: {
    include: ['**/test/**/*.test.ts'],
    exclude: ['**/test/utils/**', '**/node_modules/**'],
    // A worker keeps the dependencies it has already loaded instead of paying
    // for them again in every file; the setup file gives each file its own
    // module registry back, which is what module mocks rely on.
    isolate: false,
    setupFiles: ['test/utils/resetModuleRegistry.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['lcov'],
      reportsDirectory: 'reports/coverage',
      thresholds: {
        branches: 100,
        functions: 100,
        lines: 100,
        statements: 100,
      },
      include: ['src/**/*.ts'],
      exclude: ['test/utils/**', 'reports/**'],
    },
  },
})
