/**
 * Ativa a versão nova do app que estiver esperando (service worker em `waiting`) e recarrega.
 * Sem versão nova esperando, só recarrega. Usado pela tela de erro: um erro depois de uma
 * publicação costuma ser a versão antiga do aparelho diante de dados novos.
 */
export async function atualizarERecarregar(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update().catch(() => {});
    const novo = reg?.waiting ?? reg?.installing;
    if (novo) {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      novo.postMessage({ type: 'SKIP_WAITING' });
      setTimeout(() => location.reload(), 4000); // se a troca não avisar, recarrega mesmo assim
      return;
    }
  } catch { /* sem service worker: recarrega */ }
  location.reload();
}

/** Há uma versão nova do app baixada esperando para ser ativada? */
export async function haVersaoNovaEsperando(): Promise<boolean> {
  try { return !!(await navigator.serviceWorker?.getRegistration())?.waiting; } catch { return false; }
}
