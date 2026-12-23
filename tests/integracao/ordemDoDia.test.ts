import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { admin, cadastrar, limpar } from './ambiente';

// um dia de ano distante, que nenhum outro teste usa (dados fictícios)
const DIA = '2089-05-17';
const LONGE = '2089-05-18';
const IDS = ['00000000-0000-4000-8000-00000000a001', '00000000-0000-4000-8000-00000000a002'];
let editor: SupabaseClient, total: SupabaseClient, parcial: SupabaseClient;

beforeAll(async () => {
  await admin.from('ordem_do_dia').delete().in('data', [DIA, LONGE]);
  [editor, total, parcial] = (await Promise.all([1, 2, 4].map(cadastrar))).map((x) => x.cliente);
});

afterAll(async () => {
  await admin.from('ordem_do_dia').delete().in('data', [DIA, LONGE]);
  await limpar();
});

describe('ordem do dia (RLS)', () => {
  test('o banco informa a versão 28 ou mais', async () => {
    const { data } = await admin.from('app_config').select('valor').eq('chave', 'versao_banco').single();
    expect(Number(data!.valor)).toBeGreaterThanOrEqual(28);
  });

  test('o nível Edição grava e regrava a ordem de um dia', async () => {
    let r = await editor.from('ordem_do_dia').upsert({ data: DIA, ids: IDS }, { onConflict: 'data' });
    expect(r.error).toBeNull();
    r = await editor.from('ordem_do_dia').upsert({ data: DIA, ids: [...IDS].reverse() }, { onConflict: 'data' });
    expect(r.error).toBeNull();
    const { data } = await admin.from('ordem_do_dia').select('ids, atualizado_por').eq('data', DIA).single();
    expect(data!.ids).toEqual([...IDS].reverse());
    expect(data!.atualizado_por).not.toBeNull();
  });

  test('quem visualiza lê a ordem gravada', async () => {
    const { data, error } = await total.from('ordem_do_dia').select('ids').eq('data', DIA);
    expect(error).toBeNull();
    expect(data).toEqual([{ ids: [...IDS].reverse() }]);
  });

  test('quem visualiza não grava, não muda e não apaga', async () => {
    const ins = await total.from('ordem_do_dia').insert({ data: LONGE, ids: IDS });
    expect(ins.error).not.toBeNull();
    await total.from('ordem_do_dia').update({ ids: IDS }).eq('data', DIA);
    await total.from('ordem_do_dia').delete().eq('data', DIA);
    const { data } = await admin.from('ordem_do_dia').select('ids').eq('data', DIA).single();
    expect(data!.ids).toEqual([...IDS].reverse());
  });

  test('nível com horizonte não lê a ordem de dias além do que enxerga', async () => {
    const { data, error } = await parcial.from('ordem_do_dia').select('ids').eq('data', DIA);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  test('sem login, nada', async () => {
    const { createClient } = await import('@supabase/supabase-js');
    const anonimo = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { data } = await anonimo.from('ordem_do_dia').select('ids').eq('data', DIA);
    expect(data ?? []).toEqual([]);
  });
});
