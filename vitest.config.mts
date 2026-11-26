import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

// Unit tests for pure TypeScript (pricing, money, sync helpers). Screens are not tested here.
export default defineConfig({
  resolve: {
    alias: { '@': resolve(process.cwd(), 'src') },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
