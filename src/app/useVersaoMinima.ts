import { useSyncExternalStore } from 'react';
import { buscarConfig, type ConfigDoBanco } from '../dados/appConfig';
import { VERSAO_BANCO_ESPERADA, appDesatualizado, bancoAtrasado } from './versao';

/**
 * Última leitura de `app_config`, compartilhada entre o aviso do topo, o botão Gerar e o aviso de backup.
 * null: ainda não houve resposta do banco (nada é bloqueado nem avisado).
 */
let config: ConfigDoBanco | null = null;
const ouvintes = new Set<() => void>();
const publicar = (nova: ConfigDoBanco | null) => { config = nova; ouvintes.forEach((f) => f()); };

/** Lê a configuração do banco. Sem internet ou com falha, mantém a última leitura (não bloqueia à toa). */
export async function conferirVersao(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    const nova = await buscarConfig();
    if (!config || nova.versaoMinima !== config.versaoMinima || nova.versaoBanco !== config.versaoBanco
      || nova.ultimoBackup !== config.ultimoBackup) publicar(nova);
  } catch { /* fica com a leitura anterior */ }
}

const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };

const appVelho = (): boolean => appDesatualizado(config?.versaoMinima ?? null);
/** O banco respondeu e está atrás deste app (falta aplicar a migração). */
export const bancoEstaAtrasado = (): boolean => config !== null && bancoAtrasado(config.versaoBanco);

/**
 * Leitura direta (fora do React), para conferir logo antes de gerar. Vale para os dois desencontros: o app mais
 * velho do que o banco exige, ou o banco atrás do app. Nos dois o Gerar não roda.
 */
export const appEstaDesatualizado = (): boolean => appVelho() || bancoEstaAtrasado();

/** true quando app e banco não estão na mesma versão (qualquer dos dois lados): o Gerar fica bloqueado. */
export function useAppDesatualizado(): boolean {
  return useSyncExternalStore(assinar, appEstaDesatualizado, () => false);
}

/** Qual é o desencontro: 'app' (atualize o app), 'banco' (falta a migração) ou null. O do app vem primeiro. */
export type MotivoDoBloqueio = 'app' | 'banco' | null;
const motivo = (): MotivoDoBloqueio => (appVelho() ? 'app' : bancoEstaAtrasado() ? 'banco' : null);
export function useMotivoDoBloqueio(): MotivoDoBloqueio {
  return useSyncExternalStore(assinar, motivo, () => null);
}

/** true quando o banco está atrás deste app. Para a tela escolher o texto ("avise o administrador"). */
export function useBancoAtrasado(): boolean {
  return useSyncExternalStore(assinar, bancoEstaAtrasado, () => false);
}

/**
 * `app_config.ultimo_backup` como o banco respondeu: `undefined` sem resposta ou sem a linha (nada a avisar),
 * '' quando nenhum backup foi registrado, senão a data ISO.
 */
const ultimoBackup = (): string | undefined => config?.ultimoBackup ?? undefined;
export function useUltimoBackup(): string | undefined {
  return useSyncExternalStore(assinar, ultimoBackup, () => undefined);
}

/** Só para testes: simula a resposta do banco. null volta ao estado "ainda sem resposta". */
export function definirVersaoMinimaParaTeste(v: number | null): void {
  publicar(v === null ? null : { versaoMinima: v, versaoBanco: VERSAO_BANCO_ESPERADA, ultimoBackup: null });
}
/** Só para testes. */
export function definirConfigParaTeste(c: ConfigDoBanco | null): void { publicar(c); }
