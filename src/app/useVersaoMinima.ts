import { useSyncExternalStore } from 'react';
import { buscarVersaoMinima } from '../dados/appConfig';
import { appDesatualizado } from './versao';

/** Última versão mínima lida do banco, compartilhada entre o aviso do topo e o botão Gerar. */
let versaoMinima: number | null = null;
const ouvintes = new Set<() => void>();

/** Lê `versao_minima` do banco. Sem internet ou com falha, mantém a última leitura (não bloqueia à toa). */
export async function conferirVersao(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    const v = await buscarVersaoMinima();
    if (v !== versaoMinima) { versaoMinima = v; ouvintes.forEach((f) => f()); }
  } catch { /* fica com a leitura anterior */ }
}

const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };

/** Leitura direta (fora do React), para conferir logo antes de gerar. */
export const appEstaDesatualizado = (): boolean => appDesatualizado(versaoMinima);

/** true quando o banco exige um app mais novo do que este. */
export function useAppDesatualizado(): boolean {
  return useSyncExternalStore(assinar, () => appDesatualizado(versaoMinima), () => false);
}

/** Só para testes. */
export function definirVersaoMinimaParaTeste(v: number | null): void {
  versaoMinima = v; ouvintes.forEach((f) => f());
}
