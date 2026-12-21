import { defineConfig } from '@playwright/test';
import { config } from 'dotenv';
import { recusarProducao } from './tests/integracao/producao';

config({ path: '.env.test' });
// os testes de tela gravam no banco: recusa o projeto de produção antes de subir o app (tests/integracao/producao.ts)
recusarProducao();

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://localhost:5173/calendario-sm/' },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173/calendario-sm/',
    reuseExistingServer: true,
    env: { VITE_SUPABASE_URL: process.env.SUPABASE_URL!, VITE_SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY! },
  },
});
