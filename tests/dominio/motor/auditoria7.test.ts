import { describe, expect, test } from 'vitest';
import { anoDaChave } from '../../../src/dominio/chaves';
import { diferencaDias, somarDias } from '../../../src/dominio/datas';
import { gerar } from '../../../src/dominio/motor/gerar';
import { validar } from '../../../src/dominio/motor/validar';
import type { Registro } from '../../../src/dominio/tipos';
import { PREMISSAS, anoDe, cadeia, conta, gerarComoApp, manual } from './bancoDeTeste';
import { T, ctx, reg } from './fixtures';

/** Correções da auditoria 7 no motor: ano seguinte já gerado, 01/01 e 25/12, ordem das primeiras e conversões. */

const doAno = (regs: Registro[], tipo: string, ano: number) =>
  regs.filter((r) => r.tipo_id === tipo && conta(r) && anoDe(r.data) === ano).map((r) => r.data).sort();
const obrigatorios = (ano: number, regs: Registro[]) => validar(ctx(regs, PREMISSAS, ano)).filter((a) => a.forca === 'obrigatoria');
const INTERVALO = [T.instrutiva, T.quad, T.direcao];
const feriado = (d: string) => d.endsWith('-01-01') || d.endsWith('-12-25');
// 2026 a 2037 gerados em sequência, como nas sondas da auditoria
const ATE_2037 = cadeia(2026, 2037);

describe('auditoria 7, M2: o Gerar olha a primeira sessão do ano seguinte já gerado (decisão do dono)', () => {
  const ATE_2030 = cadeia(2026, 2030);

  test('geração sem nada a dizer: `avisos` é uma lista vazia', () => {
    expect(gerar(ctx([], PREMISSAS, 2027)).avisos).toEqual([]);
  });

  test('última Instrutiva de 2029 movida de 04/11 para 28/10: a de dezembro não é criada e o Gerar avisa', () => {
    const ultima = ATE_2030.filter((r) => r.tipo_id === T.instrutiva && anoDe(r.data) === 2029).sort((a, b) => a.data.localeCompare(b.data)).pop()!;
    expect(ultima.data).toBe('2029-11-04');
    expect(doAno(ATE_2030, T.instrutiva, 2030)[0]).toBe('2030-01-13');
    const banco = ATE_2030.map((r) => (r.id === ultima.id ? { ...r, data: '2029-10-28' } : r));
    const { res } = gerarComoApp(2029, banco);
    expect(res.sugestoes.filter((s) => s.tipoId === T.instrutiva)).toEqual([]);
    expect(res.avisos).toEqual(['Sessão Instrutiva de dezembro não foi criada: ficaria a 14 dias da de 13/01/2030.']);
    // gerar de novo continua sem criar
    expect(gerarComoApp(2029, banco).res.sugestoes).toEqual([]);
  });

  test('"Excluir ano" de 2027 com 2028 gerado e uma Instrutiva manual em 31/01/2027: nenhuma nova a menos de 60 dias da de 2028', () => {
    const ate2028 = cadeia(2026, 2028);
    const primeira2028 = doAno(ate2028, T.instrutiva, 2028)[0];
    const banco = [...ate2028.filter((r) => !(r.chave_geracao && anoDaChave(r.chave_geracao) === 2027)), manual(T.instrutiva, '2027-01-31')];
    const { res } = gerarComoApp(2027, banco);
    const novas = res.sugestoes.filter((s) => s.tipoId === T.instrutiva).map((s) => s.data);
    expect(novas.length).toBeGreaterThanOrEqual(3);
    expect(novas.filter((d) => diferencaDias(d, primeira2028) < 60)).toEqual([]);
    expect(res.avisos.some((a) => /Instrutiva de dezembro não foi criada: ficaria a \d+ dias da de \d{2}\/\d{2}\/2028\./.test(a))).toBe(true);
  });

  test('varredura 2027–2032: mover a última Instrutiva do ano para antes nunca cria outra a menos de 60 dias da 1ª do ano seguinte', () => {
    const ref = cadeia(2026, 2033);
    const falhas: string[] = [];
    for (let ano = 2027; ano <= 2032; ano++) {
      const banco = ref.filter((r) => anoDe(r.data) <= ano + 1);
      const ultima = banco.filter((r) => r.tipo_id === T.instrutiva && r.chave_geracao && anoDaChave(r.chave_geracao) === ano)
        .sort((a, b) => a.data.localeCompare(b.data)).pop()!;
      const proxima = doAno(banco, T.instrutiva, ano + 1)[0];
      for (const dd of [-7, -14, -21, -28]) {
        const { res } = gerarComoApp(ano, banco.map((r) => (r.id === ultima.id ? { ...r, data: somarDias(r.data, dd) } : r)));
        for (const s of res.sugestoes.filter((x) => x.tipoId === T.instrutiva && diferencaDias(x.data, proxima) < 60)) {
          falhas.push(`${ultima.data} movida ${dd} d → nova ${s.data}, a ${diferencaDias(s.data, proxima)} d de ${proxima}`);
        }
      }
    }
    expect(falhas).toEqual([]);
  }, 120_000);
});

describe('auditoria 7: nenhuma Direção, Quadro ou Instrutiva sugerida em 01/01 ou 25/12 (decisão do dono)', () => {
  test('cada ano gerado do zero, de 2026 a 2050', () => {
    const achadas: string[] = [];
    for (let ano = 2026; ano <= 2050; ano++) {
      const r = gerar(ctx([], PREMISSAS, ano));
      achadas.push(...r.sugestoes.filter((s) => INTERVALO.includes(s.tipoId) && feriado(s.data)).map((s) => `${s.tipoId} ${s.data}`));
      for (const t of INTERVALO) expect(r.sugestoes.some((s) => s.tipoId === t)).toBe(true);
    }
    expect(achadas).toEqual([]);
  }, 120_000);

  test('cadeia de 2026 a 2050, como no uso real', () => {
    const banco = cadeia(2026, 2050);
    expect(banco.filter((r) => INTERVALO.includes(r.tipo_id) && feriado(r.data)).map((r) => `${r.tipo_id} ${r.data}`)).toEqual([]);
  }, 120_000);

  test('registro manual em 01/01 continua valendo: é a primeira Direção do ano e nenhuma outra é sugerida em jan–fev', () => {
    const { res } = gerarComoApp(2028, [...cadeia(2027, 2027), manual(T.direcao, '2028-01-01')]);
    expect(res.sugestoes.filter((s) => s.tipoId === T.direcao && s.data <= '2028-02-29')).toEqual([]);
  });

  test('Caráter Instrutivo manual em 08/01/2038 (não há como cumprir a ordem): a Direção menos ruim não cai em 01/01', () => {
    const { res } = gerarComoApp(2038, [...ATE_2037, manual(T.ci, '2038-01-08')]);
    const dir = res.sugestoes.filter((s) => s.tipoId === T.direcao).map((s) => s.data).sort();
    expect(dir.length).toBeGreaterThanOrEqual(4);
    expect(dir.filter(feriado)).toEqual([]);
  });
});

describe('auditoria 7, M1: ordem das primeiras com o tipo seguinte já lançado fora da janela dele', () => {
  test('Caráter Instrutivo manual em 09/01/2038 e Direção manual em 05/03/2038: Quadro em 07/01 e Direção em 08/01, sem alerta de ordem', () => {
    const banco = [...ATE_2037, manual(T.ci, '2038-01-09'), manual(T.direcao, '2038-03-05')];
    const { res, final } = gerarComoApp(2038, banco);
    expect(doAno(final, T.quad, 2038)[0]).toBe('2038-01-07');
    expect(doAno(final, T.direcao, 2038)[0]).toBe('2038-01-08');
    expect(obrigatorios(2038, final).filter((a) => /deveria vir depois|Primeira Sessão da Direção/.test(a.mensagem))).toEqual([]);
    expect(res.naoSugeridas).toEqual([]);
  });

  test('Caráter Instrutivo manual em 29/01/2038 e Quadro manual em 22/04/2038: o 1º Quadro deixa lugar para a Direção antes de 29/01', () => {
    const banco = [...ATE_2037, manual(T.ci, '2038-01-29'), manual(T.quad, '2038-04-22')];
    const { final } = gerarComoApp(2038, banco);
    const [q] = doAno(final, T.quad, 2038); const [d] = doAno(final, T.direcao, 2038);
    expect(q < d && d < '2038-01-29').toBe(true);
    expect(obrigatorios(2038, final).filter((a) => /deveria vir depois|Primeira Sessão da Direção/.test(a.mensagem))).toEqual([]);
  });
});

describe('auditoria 7, B2/B3: qual Escala vira a Transmissão', () => {
  // 2028 começa num sábado: a Escala de 01/01 não nasce e o Gerar avisa (auditoria 8). Os testes abaixo são de 2028 e
  // por isso passaram a esperar também este aviso, além dos da conversão.
  const ESCALA_DE_01_01 = 'A Sessão de Escala de 01/01/2028 não foi criada porque cai em dia evitado (01/01, 25/12 e 31/12). Se quiser, crie à mão.';
  const pendente = reg(T.escala, '2028-01-22', { id: 'z-pendente', status: 'pendente' });
  const confirmada = reg(T.escala, '2028-01-22', { id: 'a-confirmada', status: 'confirmado' });

  test.each([['pendente primeiro', [pendente, confirmada]], ['confirmada primeiro', [confirmada, pendente]]])(
    'duas Escalas manuais no mesmo sábado (%s): vira Transmissão a confirmada, e o Gerar avisa da que sobrou', (_n, regs) => {
      const r = gerar(ctx(regs, PREMISSAS, 2028));
      expect(r.conversoes.map((c) => c.registroId)).toEqual(['a-confirmada']);
      expect(r.avisos).toEqual(['Em 22/01 havia 2 registros de Sessão de Escala: um virou Transmissão da Assistência e o outro continua no dia. Exclua o que sobrou.', ESCALA_DE_01_01]);
    });

  test('a ordem dos registros na entrada não muda as conversões', () => {
    const a = reg(T.escala, '2028-05-20', { id: 'm-2', status: 'pendente' });
    const b = reg(T.escala, '2028-05-20', { id: 'm-1', status: 'pendente' });
    const r1 = gerar(ctx([pendente, a, b], PREMISSAS, 2028));
    const r2 = gerar(ctx([b, a, pendente], PREMISSAS, 2028));
    expect(r1.conversoes).toEqual(r2.conversoes);
    expect(r1.conversoes.map((c) => c.registroId)).toEqual(['z-pendente', 'm-1']);
  });

  test('Escala gerada e Escala manual no mesmo sábado: vira Transmissão a gerada, com a chave do mês', () => {
    const gerada = reg(T.escala, '2028-01-22', { id: 'g', origem: 'motor', chave_geracao: `${T.escala}:2028-01-22` });
    const r = gerar(ctx([confirmada, gerada], PREMISSAS, 2028), new Map([[gerada.chave_geracao!, gerada.data]]));
    expect(r.conversoes).toEqual([expect.objectContaining({ registroId: 'g', chaveGeracao: `${T.transmissao}:2028-01` })]);
  });

  test('uma só Escala manual pendente no sábado: continua virando a Transmissão confirmada (decisão do dono, auditoria 6), sem aviso', () => {
    const r = gerar(ctx([pendente], PREMISSAS, 2028));
    expect(r.conversoes).toEqual([expect.objectContaining({ registroId: 'z-pendente', status: 'confirmado', chaveGeracao: null })]);
    expect(r.avisos).toEqual([ESCALA_DE_01_01]);
  });
});
