// Substituto de `virtual:pwa-register/react` nos testes com jsdom: o módulo de verdade só existe no build do Vite
// com o plugin do PWA. Sem versão nova esperando e sem service worker.
export function useRegisterSW(): {
  needRefresh: [boolean, (v: boolean) => void];
  offlineReady: [boolean, (v: boolean) => void];
  updateServiceWorker: (recarregar?: boolean) => Promise<void>;
} {
  return { needRefresh: [false, () => {}], offlineReady: [false, () => {}], updateServiceWorker: async () => {} };
}
