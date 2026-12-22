/**
 * Remoção das sugestões no "Refazer": quando um pedido falha no meio, quem chamou fica sabendo o que já tinha saído
 * (a tela diz que o ano pode ter ficado incompleto e como retomar: auditoria 8).
 */
import { describe, expect, test, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('../../src/dados/supabase', () => ({ supabase: {} }));
const { RefazerInterrompido, removerSugestoesPendentes } = await import('../../src/dados/refazer');

/** Cliente de mentira: cada `delete` responde o que `resposta(id)` disser. */
function cliente(resposta: (id: string) => { data: { id: string }[] | null; error: unknown } | Error) {
  const pedidos: Record<string, unknown>[] = [];
  const falso = {
    from: () => ({
      delete: () => {
        const filtros: Record<string, unknown> = {};
        const q = {
          eq: (coluna: string, valor: unknown) => { filtros[coluna] = valor; return q; },
          select: async () => {
            pedidos.push(filtros);
            const r = resposta(filtros.id as string);
            if (r instanceof Error) throw r;
            return r;
          },
        };
        return q;
      },
    }),
  };
  return { falso: falso as unknown as SupabaseClient, pedidos };
}
const sugestoes = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, atualizado_em: `v${i}` }));

describe('removerSugestoesPendentes', () => {
  test('cada pedido leva o id, a origem, o status e a versão lida; devolve os que saíram', async () => {
    const { falso, pedidos } = cliente((id) => ({ data: id === 's1' ? [] : [{ id }], error: null }));
    expect(await removerSugestoesPendentes(sugestoes(3), falso)).toEqual(['s0', 's2']);
    expect(pedidos).toEqual([0, 1, 2].map((i) => ({ id: `s${i}`, origem: 'motor', status: 'pendente', atualizado_em: `v${i}` })));
  });

  test('sem a versão de alguma sugestão: não remove nenhuma', async () => {
    const { falso, pedidos } = cliente((id) => ({ data: [{ id }], error: null }));
    await expect(removerSugestoesPendentes([{ id: 'a', atualizado_em: 'v' }, { id: 'b', atualizado_em: '' }], falso)).rejects.toThrow(/sem a versão/);
    expect(pedidos).toEqual([]);
  });

  test('falha no segundo lote: para ali e diz o que já tinha saído', async () => {
    // lotes de 8: s0..s7 saem; no segundo lote o s9 falha (os outros pedidos do lote já tinham ido)
    const { falso, pedidos } = cliente((id) => (id === 's9' ? { data: null, error: { message: 'TypeError: Failed to fetch' } } : { data: [{ id }], error: null }));
    const erro = await removerSugestoesPendentes(sugestoes(20), falso).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(RefazerInterrompido);
    const interrompido = erro as InstanceType<typeof RefazerInterrompido>;
    expect(interrompido.removidos).toEqual([...Array.from({ length: 9 }, (_, i) => `s${i}`), ...['s10', 's11', 's12', 's13', 's14', 's15']]);
    expect(interrompido.causa).toEqual({ message: 'TypeError: Failed to fetch' });
    // o terceiro lote nem foi pedido
    expect(pedidos).toHaveLength(16);
  });

  test('pedido que estoura (rede caiu) também vira RefazerInterrompido', async () => {
    const { falso } = cliente((id) => (id === 's0' ? new TypeError('Failed to fetch') : { data: [{ id }], error: null }));
    const erro = await removerSugestoesPendentes(sugestoes(2), falso).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(RefazerInterrompido);
    expect((erro as InstanceType<typeof RefazerInterrompido>).removidos).toEqual(['s1']);
  });
});
