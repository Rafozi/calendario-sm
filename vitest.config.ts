import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/dominio/**/*.test.ts', 'tests/dados/**/*.test.ts'],
    environment: 'node',
  },
});
