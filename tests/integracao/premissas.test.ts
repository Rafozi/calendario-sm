import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { validar } from '../../src/dominio/motor/validar';
import type { Premissa } from '../../src/dominio/motor/tipos';
import type { Registro, TipoRegistro } from '../../src/dominio/tipos';
import { cadastrar, limpar } from './ambiente';

let editor: SupabaseClient, total: SupabaseClient;
beforeAll(async () => { [editor, total] = (await Promise.all([1, 2].map(cadastrar))).map((x) => x.cliente); });
afterAll(limpar);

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
