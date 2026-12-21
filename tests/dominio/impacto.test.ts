import { describe, expect, test } from 'vitest';
import { anoJaGerado, impactoDaMudanca, premissasAntes, semImpacto, situacaoDoRegistro } from '../../src/dominio/impacto';
import type { Premissa } from '../../src/dominio/motor/tipos';
import type { Registro, TipoRegistro } from '../../src/dominio/tipos';

const CASAMENTO = 't-casamento';
const ESCALA = 't-escala';
const tipos: TipoRegistro[] = [
  { id: CASAMENTO, codigo: null, nome: 'Casamento', categoria: 'evento', cor: '#000', e_sessao: false },
  { id: ESCALA, codigo: null, nome: 'Sessão de Escala', categoria: 'evento', cor: '#000', e_sessao: true },
];
const reg = (id: string, data: string, extra: Partial<Registro> = {}): Registro => ({
  id, tipo_id: CASAMENTO, data, hora: null, titulo: 'Casamento', descricao: null, status: 'confirmado',
  origem: 'manual', chave_geracao: null, atualizado_em: `v-${id}`, ...extra,
});
const sabado: Premissa = {
  id: 'p-dia', modelo: 'dia_semana', tipo_alvo_id: CASAMENTO, parametros: { dias: [6] },
  forca: 'obrigatoria', ativa: true, descricao: 'Casamento no sábado', ordem: 10,
};
const domingo: Premissa = { ...sabado, parametros: { dias: [0] } };

// 2027: 06/03 e 13/03 são sábados, 07/03 é domingo
const registros = [
  reg('sug', '2027-03-06', { origem: 'motor', status: 'pendente', chave_geracao: `${CASAMENTO}:2027:1` }),
  reg('conf', '2027-03-13', { origem: 'motor', status: 'confirmado', chave_geracao: `${CASAMENTO}:2027:2` }),
  reg('manual', '2027-03-07'),
  reg('descartado', '2027-03-20', { origem: 'motor', status: 'descartado', chave_geracao: `${CASAMENTO}:2027:3` }),
];

describe('impactoDaMudanca', () => {
  test('regra trocada de sábado para domingo: os de sábado ganham alerta e o de domingo perde', () => {
    const i = impactoDaMudanca({ ano: 2027, tipos, registros, antes: [sabado], depois: [domingo] });
    expect(i.ano).toBe(2027);
    expect(i.ganham.map((r) => r.id)).toEqual(['sug', 'conf']);
    expect(i.perdem.map((r) => r.id)).toEqual(['manual']);
    const [sug, conf] = i.ganham;
    expect(sug).toMatchObject({ data: '2027-03-06', tipoId: CASAMENTO, tipoNome: 'Casamento', situacao: 'sugestao',
      refazivel: true, atualizado_em: 'v-sug' });
    expect(sug.alertas).toHaveLength(1);
    expect(sug.alertas[0].mensagem).toContain('domingo');
    expect(sug.alertas[0].forca).toBe('obrigatoria');
    expect(conf).toMatchObject({ situacao: 'confirmado', refazivel: false });
    expect(i.perdem[0]).toMatchObject({ situacao: 'manual', refazivel: false });
    expect(semImpacto(i)).toBe(false);
  });

  test('sem mudança que crie alerta: sem impacto', () => {
    const igual = impactoDaMudanca({ ano: 2027, tipos, registros, antes: [sabado], depois: [{ ...sabado, descricao: 'outro texto' }] });
    expect(igual.ganham).toEqual([]);
    expect(igual.perdem).toEqual([]);
    expect(semImpacto(igual)).toBe(true);
    // desligar a regra só tira alertas
    const desligada = impactoDaMudanca({ ano: 2027, tipos, registros, antes: [sabado], depois: [{ ...sabado, ativa: false }] });
    expect(desligada.ganham).toEqual([]);
    expect(desligada.perdem.map((r) => r.id)).toEqual(['manual']);
    expect(semImpacto(desligada)).toBe(true);
  });

  test('ligar uma regra desligada, criar uma regra e passar de desejável a obrigatória contam como alerta novo', () => {
    const ligada = impactoDaMudanca({ ano: 2027, tipos, registros, antes: [{ ...sabado, ativa: false }], depois: [sabado] });
    expect(ligada.ganham.map((r) => r.id)).toEqual(['manual']);
    const criada = impactoDaMudanca({ ano: 2027, tipos, registros, antes: premissasAntes([sabado], sabado.id, null), depois: [sabado] });
    expect(criada.ganham.map((r) => r.id)).toEqual(['manual']);
    const desejavel = impactoDaMudanca({ ano: 2027, tipos, registros, antes: [{ ...sabado, forca: 'desejavel' }], depois: [sabado] });
    expect(desejavel.ganham.map((r) => r.id)).toEqual(['manual']);
  });

  test('o mesmo alerta que passa de preferência a obrigatória aparece como novo', () => {
    const i = impactoDaMudanca({ ano: 2027, tipos, registros, antes: [{ ...sabado, forca: 'preferencia' }], depois: [sabado] });
    expect(i.ganham.map((r) => r.id)).toEqual(['manual']);
    expect(i.ganham[0].alertas[0].forca).toBe('obrigatoria');
  });

  test('registro descartado não entra; registro de outro ano fica fora dos alertas do ano', () => {
    const i = impactoDaMudanca({ ano: 2027, tipos, antes: [sabado], depois: [domingo],
      registros: [...registros, reg('de2028', '2028-03-04')] });
    expect(i.ganham.map((r) => r.id)).toEqual(['sug', 'conf']);
  });

  test('alerta novo que não aponta para registro (falta de sessão) vai para novosSemRegistro', () => {
    const escala: Premissa = { id: 'p-esc', modelo: 'recorrencia_mensal', tipo_alvo_id: ESCALA,
      parametros: { diaSemana: 6, ocorrencias: [1], meses: [3] }, forca: 'obrigatoria', ativa: true, descricao: 'Escala', ordem: 1 };
    const naData = [reg('e1', '2027-03-06', { tipo_id: ESCALA, titulo: 'Sessão de Escala' })];
    const i = impactoDaMudanca({ ano: 2027, tipos, registros: naData, antes: [escala],
      depois: [{ ...escala, parametros: { diaSemana: 6, ocorrencias: [2], meses: [3] } }] });
    expect(i.ganham).toEqual([]);
    expect(i.novosSemRegistro).toHaveLength(1);
    expect(i.novosSemRegistro[0].mensagem).toContain('13/03');
    expect(semImpacto(i)).toBe(false);
  });

  test('sugestão pendente gerada para outro ano não é refazível pelo Gerar deste', () => {
    const i = impactoDaMudanca({ ano: 2027, tipos, antes: [sabado], depois: [domingo],
      registros: [reg('movida', '2027-03-06', { origem: 'motor', status: 'pendente', chave_geracao: `${CASAMENTO}:2026:9` })] });
    expect(i.ganham[0]).toMatchObject({ situacao: 'sugestao', refazivel: false });
  });
});

test('premissasAntes repõe a premissa como era, ou tira a recém-criada', () => {
  const outra: Premissa = { ...sabado, id: 'p-outra' };
  expect(premissasAntes([domingo, outra], sabado.id, sabado)).toEqual([sabado, outra]);
  expect(premissasAntes([domingo, outra], sabado.id, null)).toEqual([outra]);
});

test('situacaoDoRegistro e anoJaGerado', () => {
  expect(situacaoDoRegistro({ origem: 'motor', status: 'pendente' })).toBe('sugestao');
  expect(situacaoDoRegistro({ origem: 'motor', status: 'confirmado' })).toBe('confirmado');
  expect(situacaoDoRegistro({ origem: 'manual', status: 'pendente' })).toBe('manual');
  expect(anoJaGerado(registros, 2027)).toBe(true);
  expect(anoJaGerado(registros, 2028)).toBe(false);
  expect(anoJaGerado([reg('m', '2027-03-07')], 2027)).toBe(false);
  // gerado para 2027 e movido para 2028: 2027 continua gerado
  expect(anoJaGerado([reg('x', '2028-01-02', { origem: 'motor', chave_geracao: `${CASAMENTO}:2027:1` })], 2027)).toBe(true);
});
