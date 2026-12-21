import { defineConfig } from 'vitest/config';
import { config } from 'dotenv';
import { recusarProducao } from './tests/integracao/producao.ts';

config({ path: '.env.test' });
// recusa o projeto de produção antes de qualquer teste começar (tests/integracao/producao.ts)
recusarProducao();

export default defineConfig({
  test: {
    include: ['tests/integracao/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
