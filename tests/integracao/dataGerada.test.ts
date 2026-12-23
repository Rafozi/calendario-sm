/**
 * registros.data_gerada (migração 29): a data que o Gerar calculou. O Gerar grava ao criar; mover preserva; o app
 * (papel authenticated) não consegue alterar. É por ela que o Refazer sabe que uma sugestão foi mudada de dia, agora
 * que a descrição acompanha a data. Dados fictícios.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { paraLinhasSugestao } from '../../src/dados/linhasSugestao';
import { descricaoComData } from '../../src/dominio/descricaoComData';
import { dataCalculada } from '../../src/dominio/impacto';
import type { Sugestao } from '../../src/dominio/motor/gerar';
import { RODADA, admin, cadastrar, limpar } from './ambiente';

let editor: SupabaseClient;
let tipoId: string, premissaId: string;
const ANO = 2031;
// 2031: 09/03 é domingo, 15/03 é sábado
const MOTIVO = 'Sessão Instrutiva em dom, 09/03: domingo, atende todas as preferências.';
const chave = (n: number | string) => `${RODADA}dg:${ANO}:${n}`;
const lido = async (c: number | string) => (await admin.from('registros')
  .select('id, data, data_gerada, descricao, chave_geracao, atualizado_em').eq('chave_geracao', chave(c)).single()).data!;

beforeAll(async () => {
  editor = (await cadastrar(1)).cliente;
  tipoId = (await admin.from('tipos_registro').select('id').eq('nome', 'Sessão Instrutiva').single()).data!.id;
  premissaId = (await admin.from('premissas').select('id').eq('modelo', 'intervalo').limit(1).single()).data!.id;
});
afterAll(async () => {
  await admin.from('registros').delete().like('chave_geracao', `${RODADA}dg:%`);
  await limpar();
});

const sugestao = (n: number, data: string): Sugestao => ({
  tipoId, data, hora: null, titulo: `${RODADA} sugestão ${n}`, chaveGeracao: chave(n), premissaId, motivo: MOTIVO, status: 'pendente',
});

describe('data_gerada', () => {
  test('o Gerar grava a data calculada ao criar a sugestão', async () => {
    const r = await editor.from('registros')
      .upsert(paraLinhasSugestao([sugestao(1, `${ANO}-03-09`)]), { onConflict: 'chave_geracao', ignoreDuplicates: true }).select('id');
    expect(r.error).toBeNull();
    expect(await lido(1)).toMatchObject({ data: `${ANO}-03-09`, data_gerada: `${ANO}-03-09` });
  });

  test('app antigo, que não manda a coluna: o banco preenche sozinho; e não aceita uma data inventada', async () => {
    const semColuna = paraLinhasSugestao([sugestao(2, `${ANO}-04-06`)]).map(({ data_gerada: _fora, ...l }) => l);
    expect((await editor.from('registros').insert(semColuna)).error).toBeNull();
    expect((await lido(2)).data_gerada).toBe(`${ANO}-04-06`);
    const inventada = paraLinhasSugestao([sugestao(3, `${ANO}-05-04`)]).map((l) => ({ ...l, data_gerada: '2001-01-01' }));
    expect((await editor.from('registros').insert(inventada)).error).toBeNull();
    expect((await lido(3)).data_gerada).toBe(`${ANO}-05-04`);
  });

  test('registro lançado à mão nasce sem data gerada, mesmo que o app mande uma', async () => {
    const { data, error } = await editor.from('registros')
      .insert({ tipo_id: tipoId, data: `${ANO}-06-01`, titulo: `${RODADA} manual`, origem: 'manual', data_gerada: `${ANO}-06-01` })
      .select('id, data_gerada').single();
    expect(error).toBeNull();
    expect(data!.data_gerada).toBeNull();
  });

  test('mover preserva a data gerada e a descrição passa a dizer a data nova', async () => {
    const antes = await lido(1);
    const nova = `${ANO}-03-15`;
    const { data, error } = await editor.from('registros')
      .update({ data: nova, descricao: descricaoComData(antes.descricao, antes.data, nova) })
      .eq('id', antes.id).eq('atualizado_em', antes.atualizado_em).select('id');
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    const depois = await lido(1);
    expect(depois).toMatchObject({
      data: nova, data_gerada: `${ANO}-03-09`,
      descricao: 'Sessão Instrutiva em sáb, 15/03: sábado, atende todas as preferências.',
    });
    // o sinal de "mudada de dia" continua: a calculada é a que o Gerar gravou, não a que a descrição diz agora
    expect(dataCalculada(depois)).toBe(`${ANO}-03-09`);
    expect(dataCalculada({ ...depois, data_gerada: null })).toBe(nova);
  });

  test('o app não consegue alterar a data gerada: o valor mandado é ignorado, o resto da alteração vale', async () => {
    const antes = await lido(1);
    const r = await editor.from('registros').update({ data_gerada: '2001-01-01', hora: '09:00' }).eq('id', antes.id).select('id');
    expect(r.error).toBeNull();
    expect(r.data).toHaveLength(1);
    expect((await lido(1)).data_gerada).toBe(`${ANO}-03-09`);
    await editor.from('registros').update({ data_gerada: null }).eq('id', antes.id);
    expect((await lido(1)).data_gerada).toBe(`${ANO}-03-09`);
    // confirmar e descartar (alterações de status) também não mexem nela
    await editor.from('registros').update({ status: 'confirmado' }).eq('id', antes.id);
    expect((await lido(1)).data_gerada).toBe(`${ANO}-03-09`);
  });

  test('o service_role (backup, restauração) grava a coluna como quiser', async () => {
    const antes = await lido(2);
    expect((await admin.from('registros').update({ data_gerada: `${ANO}-04-07` }).eq('id', antes.id)).error).toBeNull();
    expect((await lido(2)).data_gerada).toBe(`${ANO}-04-07`);
  });
});
