import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { validar } from '../../src/dominio/motor/validar';
import type { Premissa } from '../../src/dominio/motor/tipos';
import type { Registro, TipoRegistro } from '../../src/dominio/tipos';
import { rascunhoNovo } from '../../src/dominio/motor/formulario';
import { paraLinhaPremissa } from '../../src/dados/linhaPremissa';
import { admin, cadastrar, limpar, RODADA } from './ambiente';

let editor: SupabaseClient, total: SupabaseClient;
beforeAll(async () => { [editor, total] = (await Promise.all([1, 2].map(cadastrar))).map((x) => x.cliente); });
afterAll(async () => {
  await admin.from('premissas').delete().like('descricao', `${RODADA}%`);
  await limpar();
});

describe('premissas', () => {
  test('Edição lê as 29 premissas iniciais; Visualização não lê nem escreve', async () => {
    const { data, error } = await editor.from('premissas').select('*');
    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThanOrEqual(29);
    const v = await total.from('premissas').select('*');
    expect(v.data).toEqual([]);
    const ins = await total.from('premissas').insert({ modelo: 'intervalo', forca: 'preferencia', descricao: 'x' });
    expect(ins.error).not.toBeNull();
  });

  test('premissas cadastradas: Instrutiva a 49 dias da anterior gera alerta obrigatório', async () => {
    const premissas = (await editor.from('premissas').select('*')).data as Premissa[];
    const tipos = (await editor.from('tipos_registro').select('*')).data as TipoRegistro[];
    const instrutiva = tipos.find((t) => t.nome === 'Sessão Instrutiva')!.id;
    const r = (id: string, data: string): Registro => ({ id, tipo_id: instrutiva, data, hora: null, titulo: 'x',
      descricao: null, status: 'confirmado', origem: 'manual', chave_geracao: null, atualizado_em: '' });
    const alertas = validar({ ano: 2027, premissas, tipos, registros: [r('a', '2027-03-07'), r('b', '2027-04-25')] });
    const doPar = alertas.filter((a) => a.registrosIds.includes('a') && a.registrosIds.includes('b'));
    expect(doPar.some((a) => a.forca === 'obrigatoria' && a.mensagem.includes('49 dias'))).toBe(true);
  });
});

describe('CRUD de premissas', () => {
  test('editor cria, edita e exclui; registro gerado fica com premissa_id nulo; visualização não altera', async () => {
    const { data: tipo } = await editor.from('tipos_registro').select('id').eq('nome', 'Casamento').single();
    const r = { ...rascunhoNovo('dia_semana'), tipo_alvo_id: tipo!.id, descricao: `${RODADA} casamento no sábado`,
      parametros: { dias: [6] } };
    const ins = await editor.from('premissas').insert(paraLinhaPremissa(r, 9990)).select('*').single();
    expect(ins.error).toBeNull();
    const id = ins.data!.id as string;

    const upd = await editor.from('premissas')
      .update(paraLinhaPremissa({ ...r, forca: 'preferencia', parametros: { dias: [5, 6] } }, 9990)).eq('id', id);
    expect(upd.error).toBeNull();
    const lida = await editor.from('premissas').select('forca, parametros').eq('id', id).single();
    expect(lida.data).toEqual({ forca: 'preferencia', parametros: { dias: [5, 6] } });

    const reg = await admin.from('registros').insert({ tipo_id: tipo!.id, data: '2031-05-10',
      titulo: `${RODADA} gerado`, status: 'pendente', origem: 'motor', premissa_id: id }).select('id').single();
    expect(reg.error).toBeNull();

    // RLS: Visualização não enxerga a linha, então o update não afeta nada (ou é recusado)
    const tentativa = await total.from('premissas').update({ ativa: false }).eq('id', id).select('id');
    if (!tentativa.error) expect(tentativa.data ?? []).toEqual([]);
    const intacta = await admin.from('premissas').select('ativa').eq('id', id).single();
    expect(intacta.data).toEqual({ ativa: true });

    const del = await editor.from('premissas').delete().eq('id', id);
    expect(del.error).toBeNull();
    const depois = await admin.from('registros').select('premissa_id').eq('id', reg.data!.id).single();
    expect(depois.data).toEqual({ premissa_id: null });
  });
});
