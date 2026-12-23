import { describe, expect, test } from 'vitest';
import { descricaoComData } from '../../src/dominio/descricaoComData';
import { dataCalculada } from '../../src/dominio/impacto';
import { cadeia } from './motor/bancoDeTeste';

// 2027: 14/03 é domingo, 20/03 é sábado, 18/03 é quinta
describe('descricaoComData', () => {
  test('troca a data antiga pela nova no formato em que aparece', () => {
    expect(descricaoComData('Sessão Instrutiva em dom, 14/03: atende todas as preferências.', '2027-03-14', '2027-03-20'))
      .toBe('Sessão Instrutiva em sáb, 20/03: atende todas as preferências.');
    expect(descricaoComData('Combinado para 14/03 com o mestre.', '2027-03-14', '2027-03-20')).toBe('Combinado para 20/03 com o mestre.');
    expect(descricaoComData('Data: 14/03/2027.', '2027-03-14', '2027-03-20')).toBe('Data: 20/03/2027.');
    expect(descricaoComData('Fica para Dom, 14/03', '2027-03-14', '2027-03-18')).toBe('Fica para Qui, 18/03');
    expect(descricaoComData('domingo, 14/03 e de novo 14/03', '2027-03-14', '2027-03-18')).toBe('quinta, 18/03 e de novo 18/03');
  });

  test('o dia da semana por extenso que o Gerar escreve logo depois da data acompanha', () => {
    expect(descricaoComData('Sessão Instrutiva em dom, 14/03: domingo, 63 dias da anterior, atende todas as preferências.', '2027-03-14', '2027-03-20'))
      .toBe('Sessão Instrutiva em sáb, 20/03: sábado, 63 dias da anterior, atende todas as preferências.');
    // depois da data vem outra coisa: fica
    expect(descricaoComData('Casamento em dom, 14/03: sexta era a outra opção.', '2027-03-14', '2027-03-20'))
      .toBe('Casamento em sáb, 20/03: sexta era a outra opção.');
  });

  test('mudança de ano: a data sem ano troca dia e mês; a data com ano troca o ano também', () => {
    expect(descricaoComData('Casamento em sáb, 27/03 (27/03/2027).', '2027-03-27', '2028-04-01')).toBe('Casamento em sáb, 01/04 (01/04/2028).');
  });

  test('outras datas citadas ficam como estão', () => {
    const d = 'Sessão em dom, 14/03: a 63 dias da anterior, em 10/01; evita 15/03, 14/04, 14/03/2026 e 114/03.';
    expect(descricaoComData(d, '2027-03-14', '2027-03-20'))
      .toBe('Sessão em sáb, 20/03: a 63 dias da anterior, em 10/01; evita 15/03, 14/04, 14/03/2026 e 114/03.');
    expect(descricaoComData('processo 14/03/5 e 14/035', '2027-03-14', '2027-03-20')).toBe('processo 14/03/5 e 14/035');
  });

  test('sem menção à data antiga, sem descrição ou sem mudança de data: devolve igual', () => {
    expect(descricaoComData('Escala: 1º sábado de março.', '2027-03-06', '2027-03-13')).toBe('Escala: 1º sábado de março.');
    expect(descricaoComData(null, '2027-03-06', '2027-03-13')).toBeNull();
    expect(descricaoComData('', '2027-03-06', '2027-03-13')).toBe('');
    expect(descricaoComData('em sáb, 06/03', '2027-03-06', '2027-03-06')).toBe('em sáb, 06/03');
    expect(descricaoComData('em sáb, 06/03', '2027-03-06', 'data ruim')).toBe('em sáb, 06/03');
  });

  test('não escreve "movido": o texto novo só difere nas datas', () => {
    const novo = descricaoComData('Casamento em sáb, 06/03: atende todas as preferências.', '2027-03-06', '2027-03-13');
    expect(novo).toBe('Casamento em sáb, 13/03: atende todas as preferências.');
    expect(novo).not.toMatch(/movid|alterad|→|para /i);
  });

  test('em todo motivo que o Gerar de verdade escreve com a data, a descrição movida passa a dizer a data nova', () => {
    const banco = cadeia(2026, 2027).filter((r) => r.origem === 'motor' && /^[^:]* em [^:]*\d{2}\/\d{2}:/.test(r.descricao ?? ''));
    expect(banco.length).toBeGreaterThan(30);
    for (const r of banco) {
      const nova = r.data.endsWith('-15') ? `${r.data.slice(0, 8)}16` : `${r.data.slice(0, 8)}15`;
      const movida = { ...r, data: nova, descricao: descricaoComData(r.descricao, r.data, nova), data_gerada: null };
      // lida pelo método antigo (sem data_gerada), a descrição nova aponta a data nova
      expect(dataCalculada(movida), r.descricao!).toBe(nova);
    }
  });
});
