import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unidade',
          include: ['tests/dominio/**/*.test.ts', 'tests/dados/**/*.test.ts'],
          environment: 'node',
          // as varreduras do motor (anos inteiros, milhares de cenários) passam de 5 s na máquina do GitHub
          testTimeout: 60_000,
        },
      },
      {
        // Testes de tela: renderizam o app com jsdom e o Supabase de mentira. Sem rede e sem segredo.
        plugins: [react()],
        resolve: {
          alias: {
            // o módulo de verdade só existe no build com o plugin do PWA
            'virtual:pwa-register/react': fileURLToPath(new URL('./tests/app/apoio/pwa-register.ts', import.meta.url)),
          },
        },
        define: {
          'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://supabase.invalid'),
          'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('chave-de-teste'),
        },
        test: {
          name: 'telas',
          include: ['tests/app/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          environmentOptions: { jsdom: { url: 'http://localhost/calendario-sm/' } },
          restoreMocks: true,
          unstubGlobals: true,
        },
      },
    ],
  },
});
