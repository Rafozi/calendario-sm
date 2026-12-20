import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/calendario-sm/',
  build: {
    rolldownOptions: {
      output: {
        // bibliotecas em arquivos próprios: mudam pouco, então ficam no cache do aparelho entre uma publicação e outra
        codeSplitting: {
          groups: [
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'icone.svg'],
      manifest: {
        name: 'Calendário Samaúma', short_name: 'Samaúma', lang: 'pt-BR',
        start_url: '/calendario-sm/', scope: '/calendario-sm/', display: 'standalone',
        background_color: '#f6f7f5', theme_color: '#1f5a3d',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { navigateFallback: '/calendario-sm/index.html' },
    }),
  ],
});
