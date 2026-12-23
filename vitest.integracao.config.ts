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
    // folga para o cadastro esperar o limite de cadastros do Supabase folgar (signUpComPaciencia, em ambiente.ts)
    testTimeout: 150_000,
    hookTimeout: 180_000,
    fileParallelism: false,
  },
});
