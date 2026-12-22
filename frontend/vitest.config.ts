import path from 'node:path'
import { defineConfig } from 'vitest/config'

// No @vitejs/plugin-react: it wants a newer Vite than the one Vitest ships, and
// esbuild already compiles the JSX using the "react-jsx" runtime from
// tsconfig.json. The plugin only adds Fast Refresh, which tests never use.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: {
    // Mirrors the "@/*" path alias from tsconfig.json.
    alias: { '@': path.resolve(__dirname, '.') },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    // Room for a busy machine, not for a slow test. The layout matrix and the
    // rules sheet are a couple of seconds of real work, and with the type-check
    // and the linter running beside them both went past the default five.
    testTimeout: 30_000,
    include: ['**/*.test.{ts,tsx}'],
    exclude: ['node_modules/**', '.next/**'],
  },
})
