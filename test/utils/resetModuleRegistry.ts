import { vi } from 'vitest'

// Runs before every test file. Without isolation a worker keeps its module
// registry from one file to the next, so a module one file loaded against the
// real dependency would be handed, still bound to it, to a later file that
// mocks that dependency. Clearing the registry makes every file resolve its
// own imports, mocks included.
vi.resetModules()
