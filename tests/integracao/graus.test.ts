/**
 * Graus e perfis de acesso (migração 20261221000030). O grau define o perfil; "administrador" dá o acesso do Mestre
 * Representante sem mudar o grau; só administrador mexe em usuários; o calendário não fica sem administrador; e cada
 * perfil de visualização tem a lista de tipos que não vê. Dados fictícios. O cadastro pelos dois tipos de link está em
 * convites.test.ts.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hojeBrasil, somarDias } from '../../src/dominio/datas';
import { RODADA, admin, cadastrar, limpar } from './ambiente';

const hoje = hojeBrasil();
type Pessoa = { cliente: SupabaseClient; id: string; email: string };
let mestre: Pessoa, irma: Pessoa, conselho: Pessoa;
let tipoOculto: string, tipoComum: string;
let ocultosAntes: string[] = [];
const titulos = {
  oculto: `${RODADA} g oculto`, comum: `${RODADA} g comum`, longe: `${RODADA} g longe`, pendente: `${RODADA} g pendente`,
};

const linha = async (id: string) => {
  const { data, error } = await admin.from('usuarios').select('grau, nivel_id, admin, ativo').eq('id', id).single();
  if (error) throw error;
  return data as { grau: string | null; nivel_id: number; admin: boolean; ativo: boolean };
};
async function visiveis(c: SupabaseClient) {
  const { data, error } = await c.from('registros').select('titulo').like('titulo', `${RODADA} g %`);
  if (error) throw error;
  return new Set(data.map((r) => r.titulo));
}

beforeAll(async () => {
  [mestre, irma, conselho] = await Promise.all([cadastrar(1), cadastrar(4), cadastrar(3)]);
  const { data: comum } = await admin.from('tipos_registro').select('id').eq('nome', 'Sessão de Escala').single();
  tipoComum = comum!.id;
  const { data: novo, error } = await admin.from('tipos_registro')
    .insert({ nome: `${RODADA} tipo oculto`, categoria: 'informacao', cor: '#123456' }).select('id').single();
  if (error) throw error;
  tipoOculto = novo.id;
  const { error: erroReg } = await admin.from('registros').insert([
    { tipo_id: tipoOculto, data: somarDias(hoje, 5), titulo: titulos.oculto },
    { tipo_id: tipoComum, data: somarDias(hoje, 5), titulo: titulos.comum },
    { tipo_id: tipoComum, data: somarDias(hoje, 200), titulo: titulos.longe },
    { tipo_id: tipoComum, data: somarDias(hoje, 5), titulo: titulos.pendente, status: 'pendente' },
  ]);
  if (erroReg) throw erroReg;
  const { data: n4 } = await admin.from('niveis').select('tipos_ocultos').eq('id', 4).single();
  ocultosAntes = n4!.tipos_ocultos;
});

afterAll(async () => {
  await admin.from('niveis').update({ tipos_ocultos: ocultosAntes }).eq('id', 4);
  await limpar();
  await admin.from('tipos_registro').delete().eq('id', tipoOculto);
});

describe('o grau define o perfil', () => {
  test('os quatro perfis têm os nomes novos e os mesmos números', async () => {
    const { data } = await admin.from('niveis').select('id, nome, tipo').order('id');
    expect(data).toEqual([
      { id: 1, nome: 'Mestre Representante', tipo: 'edicao' },
      { id: 2, nome: 'Quadro de Mestre', tipo: 'visualizacao' },
      { id: 3, nome: 'Corpo do Conselho', tipo: 'visualizacao' },
      { id: 4, nome: 'Irmandade', tipo: 'visualizacao' },
    ]);
  });

  test('o administrador muda o grau e o perfil acompanha; nivel_id mandado junto não vale', async () => {
    expect(await linha(conselho.id)).toMatchObject({ grau: 'corpo_do_conselho', nivel_id: 3 });
    const { error } = await mestre.cliente.from('usuarios').update({ grau: 'corpo_instrutivo', nivel_id: 1 }).eq('id', conselho.id);
    expect(error).toBeNull();
    expect(await linha(conselho.id)).toMatchObject({ grau: 'corpo_instrutivo', nivel_id: 4, admin: false });
    await mestre.cliente.from('usuarios').update({ grau: 'quadro_de_mestre' }).eq('id', conselho.id);
    expect(await linha(conselho.id)).toMatchObject({ grau: 'quadro_de_mestre', nivel_id: 2 });
    // trocar só o perfil de quem tem grau não muda nada: o grau é quem manda
    await mestre.cliente.from('usuarios').update({ nivel_id: 1 }).eq('id', conselho.id);
    expect(await linha(conselho.id)).toMatchObject({ grau: 'quadro_de_mestre', nivel_id: 2 });
    await mestre.cliente.from('usuarios').update({ grau: 'corpo_do_conselho' }).eq('id', conselho.id);
  });

  test('grau que não existe é recusado', async () => {
    const { error } = await mestre.cliente.from('usuarios').update({ grau: 'administrador' }).eq('id', conselho.id);
    expect(error).not.toBeNull();
    expect((await linha(conselho.id)).grau).toBe('corpo_do_conselho');
  });
});

describe('quem não é administrador não mexe em usuários', () => {
  test('não muda o próprio grau, nem vira administrador, nem altera outra pessoa', async () => {
    await irma.cliente.from('usuarios').update({ grau: 'mestre_representante' }).eq('id', irma.id);
    await irma.cliente.from('usuarios').update({ admin: true }).eq('id', irma.id);
    await irma.cliente.from('usuarios').update({ nivel_id: 1 }).eq('id', irma.id);
    await irma.cliente.from('usuarios').update({ ativo: false }).eq('id', mestre.id);
    await irma.cliente.from('usuarios').update({ grau: 'quadro_de_socios' }).eq('id', mestre.id);
    expect(await linha(irma.id)).toEqual({ grau: 'quadro_de_socios', nivel_id: 4, admin: false, ativo: true });
    expect(await linha(mestre.id)).toEqual({ grau: 'mestre_representante', nivel_id: 1, admin: false, ativo: true });
    // e continua sem ver os outros usuários nem os convites
    expect((await irma.cliente.from('usuarios').select('id')).data).toHaveLength(1);
    expect((await irma.cliente.from('convites').select('id')).data).toEqual([]);
  });

  test('não altera os perfis', async () => {
    await irma.cliente.from('niveis').update({ tipos_ocultos: [], ve_nao_confirmados: true }).eq('id', 4);
    const { data } = await admin.from('niveis').select('ve_nao_confirmados').eq('id', 4).single();
    expect(data!.ve_nao_confirmados).toBe(false);
  });
});

describe('tipos ocultos por perfil', () => {
  test('o administrador marca o tipo como oculto para a Irmandade: ela deixa de ver, os outros perfis não', async () => {
    expect((await visiveis(irma.cliente)).has(titulos.oculto)).toBe(true);
    const { error } = await mestre.cliente.from('niveis').update({ tipos_ocultos: [...ocultosAntes, tipoOculto] }).eq('id', 4);
    expect(error).toBeNull();
    const daIrma = await visiveis(irma.cliente);
    expect(daIrma.has(titulos.oculto)).toBe(false);
    expect(daIrma.has(titulos.comum)).toBe(true);
    // o outro perfil não foi mexido; o Mestre Representante vê tudo
    expect((await visiveis(conselho.cliente)).has(titulos.oculto)).toBe(true);
    expect(await visiveis(mestre.cliente)).toEqual(new Set(Object.values(titulos)));
  });

  test('o perfil Mestre Representante não aceita restrição, e nome e tipo dos perfis não mudam pelo app', async () => {
    expect((await mestre.cliente.from('niveis').update({ tipos_ocultos: [tipoOculto] }).eq('id', 1)).error).not.toBeNull();
    expect((await mestre.cliente.from('niveis').update({ horizonte_meses: 2 }).eq('id', 1)).error).not.toBeNull();
    expect((await mestre.cliente.from('niveis').update({ nome: 'Outro nome' }).eq('id', 4)).error).not.toBeNull();
    expect((await mestre.cliente.from('niveis').update({ tipo: 'edicao' }).eq('id', 4)).error).not.toBeNull();
    const { data } = await admin.from('niveis').select('nome, tipo, tipos_ocultos, horizonte_meses').in('id', [1, 4]).order('id');
    expect(data![0]).toEqual({ nome: 'Mestre Representante', tipo: 'edicao', tipos_ocultos: [], horizonte_meses: null });
    expect(data![1]).toMatchObject({ nome: 'Irmandade', tipo: 'visualizacao' });
  });
});

describe('acesso de administrador sem mudar de grau', () => {
  test('antes: a Irmandade não vê o tipo oculto, nem longe, nem pendente, e não escreve', async () => {
    expect(await visiveis(irma.cliente)).toEqual(new Set([titulos.comum]));
    const { error } = await irma.cliente.from('registros').insert({ tipo_id: tipoComum, data: hoje, titulo: `${RODADA} g recusado` });
    expect(error).not.toBeNull();
  });

  test('marcada como administradora: continua com o grau e o perfil, e passa a ver e editar tudo', async () => {
    const { error } = await mestre.cliente.from('usuarios').update({ admin: true }).eq('id', irma.id);
    expect(error).toBeNull();
    expect(await linha(irma.id)).toEqual({ grau: 'quadro_de_socios', nivel_id: 4, admin: true, ativo: true });
    // sem horizonte, com pendentes e sem tipos ocultos, mesmo com o perfil Irmandade
    expect(await visiveis(irma.cliente)).toEqual(new Set(Object.values(titulos)));
    const { error: erroCriar } = await irma.cliente.from('registros').insert({ tipo_id: tipoComum, data: hoje, titulo: `${RODADA} admin criou` });
    expect(erroCriar).toBeNull();
    // gerencia usuários, convites e perfis
    expect((await irma.cliente.from('usuarios').select('id')).data!.length).toBeGreaterThan(1);
    expect((await irma.cliente.from('convites').insert({ grau_fixo: null }).select('id').single()).error).toBeNull();
    expect((await irma.cliente.from('usuarios').update({ grau: 'corpo_do_conselho' }).eq('id', conselho.id)).error).toBeNull();
  });

  test('tirado o acesso, volta a só ver o que o perfil deixa', async () => {
    const { error } = await mestre.cliente.from('usuarios').update({ admin: false }).eq('id', irma.id);
    expect(error).toBeNull();
    expect(await visiveis(irma.cliente)).toEqual(new Set([titulos.comum]));
    expect((await irma.cliente.from('usuarios').select('id')).data).toHaveLength(1);
  });

  test('administradora desativada não administra', async () => {
    await admin.from('usuarios').update({ admin: true, ativo: false }).eq('id', irma.id);
    expect(await visiveis(irma.cliente)).toEqual(new Set());
    expect((await irma.cliente.from('usuarios').update({ ativo: true }).eq('id', irma.id).select('id')).data ?? []).toEqual([]);
    expect((await linha(irma.id)).ativo).toBe(false);
    await admin.from('usuarios').update({ admin: false, ativo: true }).eq('id', irma.id);
  });
});

describe('quem já existia antes do grau (grau não informado)', () => {
  test('sem grau fica no perfil que tinha; no perfil que administra é administrador, e só perde depois de informar o grau', async () => {
    // como a migração deixou quem era do nível Edição: sem grau, perfil 1, administrador
    await admin.from('usuarios').update({ grau: null, nivel_id: 1 }).eq('id', conselho.id);
    expect(await linha(conselho.id)).toMatchObject({ grau: null, nivel_id: 1, admin: true });
    const { error } = await mestre.cliente.from('usuarios').update({ admin: false }).eq('id', conselho.id);
    expect(error?.message).toMatch(/Informe o grau/);
    // informado o grau, continua administrador (pela marca) até alguém tirar
    await mestre.cliente.from('usuarios').update({ grau: 'corpo_do_conselho' }).eq('id', conselho.id);
    expect(await linha(conselho.id)).toMatchObject({ grau: 'corpo_do_conselho', nivel_id: 3, admin: true });
    expect((await mestre.cliente.from('usuarios').update({ admin: false }).eq('id', conselho.id)).error).toBeNull();
    expect(await linha(conselho.id)).toMatchObject({ grau: 'corpo_do_conselho', nivel_id: 3, admin: false });
  });

  test('o app anterior troca o perfil de quem não tem grau: sair do perfil que administra tira o acesso', async () => {
    await admin.from('usuarios').update({ grau: null, nivel_id: 1 }).eq('id', conselho.id);
    const { error } = await mestre.cliente.from('usuarios').update({ nivel_id: 3, ativo: true }).eq('id', conselho.id);
    expect(error).toBeNull();
    expect(await linha(conselho.id)).toMatchObject({ grau: null, nivel_id: 3, admin: false });
    await admin.from('usuarios').update({ grau: 'corpo_do_conselho' }).eq('id', conselho.id);
  });
});

describe('o calendário não fica sem administrador', () => {
  test('o último administrador ativo não é desativado, não perde o grau nem a marca', async () => {
    // Para o Mestre deste teste ser o último, os outros administradores do banco de testes ficam desativados por um
    // instante (os testes de integração rodam um arquivo de cada vez) e voltam no `finally`.
    const { data: outros, error } = await admin.from('usuarios').select('id')
      .eq('ativo', true).neq('id', mestre.id).or('admin.eq.true,nivel_id.eq.1');
    if (error) throw error;
    const ids = outros.map((u) => u.id);
    try {
      if (ids.length) {
        const { error: erroDesativar } = await admin.from('usuarios').update({ ativo: false }).in('id', ids);
        if (erroDesativar) throw erroDesativar;
      }
      const recusa = /sem nenhum administrador ativo/;
      expect((await mestre.cliente.from('usuarios').update({ ativo: false }).eq('id', mestre.id)).error?.message).toMatch(recusa);
      expect((await mestre.cliente.from('usuarios').update({ grau: 'quadro_de_socios' }).eq('id', mestre.id)).error?.message).toMatch(recusa);
      // nem por fora do app (manutenção)
      expect((await admin.from('usuarios').update({ ativo: false }).eq('id', mestre.id)).error?.message).toMatch(recusa);
      expect(await linha(mestre.id)).toEqual({ grau: 'mestre_representante', nivel_id: 1, admin: false, ativo: true });

      // com outra pessoa administradora, o Mestre pode deixar de ser
      await mestre.cliente.from('usuarios').update({ admin: true }).eq('id', irma.id);
      expect((await mestre.cliente.from('usuarios').update({ grau: 'quadro_de_socios' }).eq('id', mestre.id)).error).toBeNull();
      expect(await linha(mestre.id)).toMatchObject({ grau: 'quadro_de_socios', nivel_id: 4, admin: false });
      // e agora a outra é a última: também fica protegida
      expect((await irma.cliente.from('usuarios').update({ admin: false }).eq('id', irma.id)).error?.message).toMatch(recusa);
      expect((await irma.cliente.from('usuarios').update({ ativo: false }).eq('id', irma.id)).error?.message).toMatch(recusa);
    } finally {
      if (ids.length) await admin.from('usuarios').update({ ativo: true }).in('id', ids);
    }
  });
});

// O dono do calendário já existia: administrador sem grau. Ele mesmo informa o grau e continua administrador.
test('administrador sem grau informa o próprio grau e continua administrador', async () => {
  const { cliente, id } = await cadastrar(1);
  await admin.from('usuarios').update({ grau: null, nivel_id: 1, admin: true }).eq('id', id);
  const { error } = await cliente.from('usuarios').update({ grau: 'quadro_de_mestre', admin: true }).eq('id', id);
  expect(error).toBeNull();
  const { data } = await admin.from('usuarios').select('grau, nivel_id, admin').eq('id', id).single();
  expect(data).toEqual({ grau: 'quadro_de_mestre', nivel_id: 2, admin: true });
  const { data: ok } = await cliente.rpc('sou_editor');
  expect(ok).toBe(true);
});
