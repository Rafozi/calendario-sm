import { describe, expect, test } from 'vitest';
import { anoDaChave } from '../../../src/dominio/chaves';
import { diaDaSemana, diferencaDias, somarDias } from '../../../src/dominio/datas';
import { validar } from '../../../src/dominio/motor/validar';
import type { DataISO, Registro } from '../../../src/dominio/tipos';
import { PREMISSAS, anoDe, cadeia, conta, gerarComoApp, manual, sorteador } from './bancoDeTeste';
import { T, ctx, tipos } from './fixtures';

/**
 * Propriedades que enxergam AUSÊNCIA (auditoria 6). O teste de propriedade antigo só conferia o que o Gerar sugeria:
 * um ano sem nenhuma Direção passava "por vacuidade". Aqui a pergunta é outra: depois de um registro manual, de um
 * descarte, de uma exclusão ou de uma sessão movida, o ano ainda tem cada tipo flexível? E gerar de novo não muda nada?
 */

const FLEXIVEIS = [T.instrutiva, T.direcao, T.quad];
const SESSAO = new Set(tipos.filter((t) => t.e_sessao).map((t) => t.id));
const NOME: Record<string, string> = Object.fromEntries(tipos.map((t) => [t.id, t.nome.replace('Sessão ', '')]));
const DIAS_VALIDOS: Record<string, number[]> = {
  [T.instrutiva]: [0], [T.quad]: [4], [T.direcao]: [5, 6], [T.ci]: [5, 6], [T.extra]: [4], [T.escala]: [6], [T.transmissao]: [6],
};

const doAno = (regs: Registro[], tipo: string, ano: number) =>
  regs.filter((r) => r.tipo_id === tipo && conta(r) && anoDe(r.data) === ano).map((r) => r.data).sort();
const contagem = (regs: Registro[], ano: number) => Object.fromEntries(FLEXIVEIS.map((t) => [t, doAno(regs, t, ano).length]));
const obrigatorios = (ano: number, regs: Registro[]) => validar(ctx(regs, PREMISSAS, ano)).filter((a) => a.forca === 'obrigatoria');
const diasDoAno = (ano: number, de = '01-01', ate = '12-31') => {
  const out: DataISO[] = [];
  for (let d = `${ano}-${de}`; d <= `${ano}-${ate}`; d = somarDias(d, 1)) out.push(d);
  return out;
};

// Cenário real: só 2027 gerado (o Gerar de 2028 ainda não rodou). A última Instrutiva de 2027 é 14/11.
const SO_2027 = cadeia(2027, 2027);
const REF_2028 = gerarComoApp(2028, SO_2027);
const N_REF_2028 = contagem(REF_2028.final, 2028);
const FIXOS_2028 = new Set(REF_2028.novos.filter((r) => [T.escala, T.anual, T.transmissao, T.casal].includes(r.tipo_id)).map((r) => r.data));

/** Tipos flexíveis que ficaram com menos que (referência − 1) no ano. */
function tiposSumindo(ano: number, final: Registro[], referencia: Record<string, number>, tolerancia = 1): string[] {
  return FLEXIVEIS.filter((t) => doAno(final, t, ano).length < referencia[t] - tolerancia)
    .map((t) => `${NOME[t]}: ${doAno(final, t, ano).map((d) => d.slice(5)).join(' ') || 'NENHUMA'} (referência ${referencia[t]})`);
}

describe('nenhum tipo some: um registro manual antes do 1º Gerar de 2028 (só 2027 gerado)', () => {
  test('referência de 2028: 6 Instrutivas, 5 Direções, 7 Quadros', () => {
    expect(doAno(SO_2027, T.instrutiva, 2027).pop()).toBe('2027-11-14');
    expect(N_REF_2028).toEqual({ [T.instrutiva]: 6, [T.direcao]: 5, [T.quad]: 7 });
  });

  const livres = (tipo: string, de: string, ate: string) =>
    diasDoAno(2028, de, ate).filter((d) => DIAS_VALIDOS[tipo].includes(diaDaSemana(d)) && !FIXOS_2028.has(d));
  const cadaN = (xs: DataISO[], n: number) => xs.filter((_, i) => i % n === 0);

  test.each([
    // Caráter Instrutivo em jan–fev era o gatilho mais comum (0 Direções): todas as sextas e sábados livres
    ['Caráter Instrutivo', T.ci, [...livres(T.ci, '01-01', '02-29'), ...cadaN(livres(T.ci, '03-01', '12-31'), 20)]],
    // Direção na 1ª semana de janeiro deixava o ano sem Quadro
    ['Direção', T.direcao, [...livres(T.direcao, '01-01', '01-31'), ...cadaN(livres(T.direcao, '02-01', '12-31'), 10)]],
    // Quadro na 1ª semana de março deixava o ano sem Direção
    ['Quadro de Mestres', T.quad, [...livres(T.quad, '01-01', '03-31'), ...cadaN(livres(T.quad, '04-01', '12-31'), 8)]],
    ['Instrutiva', T.instrutiva, cadaN(livres(T.instrutiva, '01-01', '12-31'), 4)],
  ])('manual de %s em cada data: o ano fica com pelo menos (referência − 1) de cada tipo flexível', (_nome, tipo, datas) => {
    expect(datas.length).toBeGreaterThan(8);
    const falhas: string[] = [];
    for (const data of datas) {
      const { final } = gerarComoApp(2028, [...SO_2027, manual(tipo, data)]);
      const sumiu = tiposSumindo(2028, final, N_REF_2028);
      if (sumiu.length) falhas.push(`${NOME[tipo]} manual em ${data} → ${sumiu.join('; ')}`);
    }
    expect(falhas).toEqual([]);
  }, 120_000);
});

describe('nenhum tipo some: casos concretos da auditoria 6 (só 2027 gerado, depois o Gerar de 2028)', () => {
  test('Caráter Instrutivo manual em 05/02/2028: 2028 tem Direções, e na ordem certa (Quadro → Direção → Caráter Instrutivo)', () => {
    const { final, res } = gerarComoApp(2028, [...SO_2027, manual(T.ci, '2028-02-05')]);
    expect(doAno(final, T.direcao, 2028).length).toBeGreaterThanOrEqual(4);
    expect(doAno(final, T.quad, 2028).length).toBeGreaterThanOrEqual(6);
    // havia solução (ex.: Quadro em 13/01 e Direção em 14/01): a ordem das primeiras não fica quebrada
    const [quadro] = doAno(final, T.quad, 2028); const [direcao] = doAno(final, T.direcao, 2028);
    expect(quadro < direcao && direcao < '2028-02-05').toBe(true);
    expect(res.naoSugeridas).toEqual([]);
    expect(obrigatorios(2028, final).filter((a) => /deveria vir depois|Nenhuma/.test(a.mensagem))).toEqual([]);
  });

  test('Quadro manual em 02/03/2028: 2028 tem Direções', () => {
    const { final } = gerarComoApp(2028, [...SO_2027, manual(T.quad, '2028-03-02')]);
    expect(doAno(final, T.direcao, 2028).length).toBeGreaterThanOrEqual(4);
    expect(obrigatorios(2028, final).filter((a) => /Nenhuma/.test(a.mensagem))).toEqual([]);
  });

  test('Direção manual em 07/01/2028: 2028 tem Quadros', () => {
    const { final } = gerarComoApp(2028, [...SO_2027, manual(T.direcao, '2028-01-07')]);
    expect(doAno(final, T.quad, 2028).length).toBeGreaterThanOrEqual(6);
    expect(doAno(final, T.direcao, 2028).length).toBeGreaterThanOrEqual(4);
    expect(obrigatorios(2028, final).filter((a) => /Nenhuma/.test(a.mensagem))).toEqual([]);
  });

  test.each([
    ['descartada', SO_2027.map((r) => (r.tipo_id === T.instrutiva && r.data === '2027-11-14' ? { ...r, status: 'descartado' as const } : r))],
    ['excluída', SO_2027.filter((r) => !(r.tipo_id === T.instrutiva && r.data === '2027-11-14'))],
  ])('última Instrutiva de 2027 (14/11) %s: 2028 tem Instrutivas, a 1ª na janela preferida e as outras de 60 a 80 dias', (_n, banco) => {
    const { final, res } = gerarComoApp(2028, banco);
    const inst = doAno(final, T.instrutiva, 2028);
    expect(inst.length).toBeGreaterThanOrEqual(5);
    expect(inst[0] >= '2028-02-20' && inst[0] <= '2028-03-10').toBe(true);
    inst.slice(1).forEach((d, i) => expect(diferencaDias(inst[i], d)).toBeGreaterThanOrEqual(60));
    inst.slice(1).forEach((d, i) => expect(diferencaDias(inst[i], d)).toBeLessThanOrEqual(80));
    expect(res.naoSugeridas).toEqual([]);
  });

  test.each(['2027-10-03', '2027-10-10', '2027-07-04'])('única Instrutiva do ano anterior cedo (%s): 2028 tem Instrutivas', (data) => {
    const banco = [...SO_2027.filter((r) => r.tipo_id !== T.instrutiva), manual(T.instrutiva, data)];
    const { final } = gerarComoApp(2028, banco);
    expect(doAno(final, T.instrutiva, 2028).length).toBeGreaterThanOrEqual(5);
  });

  test('2026 lançado à mão (Instrutivas até 04/10/2026) e 1º Gerar de 2027: 2027 tem Instrutivas', () => {
    const banco = ['2026-03-01', '2026-05-10', '2026-07-19', '2026-10-04'].map((d) => manual(T.instrutiva, d));
    const { final } = gerarComoApp(2027, banco);
    expect(doAno(final, T.instrutiva, 2027).length).toBeGreaterThanOrEqual(5);
  });

  test('janela da anterior sem domingo (anterior em 13/10: só cabe 01/01, um sábado): sugere outro domingo e segue a cadeia', () => {
    const banco = [...SO_2027.filter((r) => r.tipo_id !== T.instrutiva), manual(T.instrutiva, '2027-10-13')];
    expect(somarDias('2027-10-13', 80)).toBe('2028-01-01');
    expect(diaDaSemana('2028-01-01')).toBe(6);
    const { final } = gerarComoApp(2028, banco);
    const inst = doAno(final, T.instrutiva, 2028);
    expect(inst.length).toBeGreaterThanOrEqual(5);
    expect(inst.every((d) => diaDaSemana(d) === 0)).toBe(true);
  });
});

describe('Instrutiva com registro manual à frente: o menor buraco possível (auditoria 6, M1)', () => {
  const ATE_2027 = cadeia(2026, 2027);
  const quebrados = (ano: number, final: Registro[]) => obrigatorios(ano, final).filter((a) => /Instrutiva: .* estão a/.test(a.mensagem));

  test('cadeia desde 2026 e manual em 24/09/2028: nenhum intervalo fora de 60–80 (antes ficava um buraco de 154 dias)', () => {
    expect(doAno(ATE_2027, T.instrutiva, 2027).pop()).toBe('2027-11-28');
    const { final } = gerarComoApp(2028, [...ATE_2027, manual(T.instrutiva, '2028-09-24')]);
    expect(quebrados(2028, final).map((a) => a.mensagem)).toEqual([]);
    expect(doAno(final, T.instrutiva, 2028).length).toBeGreaterThanOrEqual(5);
  });

  test('manual em 13/09/2043: o fim de semana livre gasto lá na frente não faz pular a 1ª do ano (ficava um buraco de 315 dias)', () => {
    // a conta de "pular esta e ir direto à manual" somava os fins de semana livres do caminho inteiro; só o da própria data conta
    // As Instrutivas de 2042 ficam nas datas do caso relatado. A cadeia de hoje dá outras: desde a auditoria 7 o Gerar não
    // sugere em 25/12, e a Instrutiva de 25/12/2039 mudou de dia.
    const DATAS_2042 = ['2042-02-16', '2042-04-27', '2042-06-29', '2042-08-31', '2042-11-02'];
    const ate2042 = cadeia(2026, 2042).flatMap((r) => {
      if (r.tipo_id !== T.instrutiva || anoDe(r.data) !== 2042) return [r];
      const data = DATAS_2042[Number(r.chave_geracao!.split(':')[2]) - 1];
      return data ? [{ ...r, data }] : [];
    });
    expect(doAno(ate2042, T.instrutiva, 2042)).toEqual(DATAS_2042);
    const { final, res } = gerarComoApp(2043, [...ate2042, manual(T.instrutiva, '2043-09-13')]);
    expect(obrigatorios(2043, final).filter((a) => a.mensagem.startsWith('Sessão Instrutiva:')).map((a) => a.mensagem)).toEqual([]);
    expect(doAno(final, T.instrutiva, 2043).filter((d) => d < '2043-09-13').length).toBe(4);
    expect(res.naoSugeridas.filter((a) => a.mensagem.includes('Instrutiva'))).toEqual([]);
  }, 60_000);

  test('quando todo caminho quebra um intervalo, fica o de menor excesso, nunca uma sugestão colada', () => {
    // 14/11/2027 → manual a 91, 98 ou 105 dias: nenhuma data fica a 60–80 dias das duas
    for (const d of [91, 98, 105].map((n) => somarDias('2027-11-14', n))) {
      const { final, novos } = gerarComoApp(2028, [...SO_2027, manual(T.instrutiva, d)]);
      const inst = doAno(final, T.instrutiva, 2028);
      const todas = ['2027-11-14', ...inst];
      const gaps = todas.slice(1).map((x, i) => diferencaDias(todas[i], x));
      // nenhuma sugerida a menos de 60 dias de outra
      expect(gaps.filter((g) => g < 60)).toEqual([]);
      expect(novos.filter((r) => r.tipo_id === T.instrutiva).length).toBeGreaterThanOrEqual(3);
    }
  });
});

interface Cenario { rotulo: string; ano: number; antes: Registro[]; descartados: Record<string, number> }

/**
 * Sorteio: manuais de vários tipos (inclusive Caráter Instrutivo, Extra, Escala e Transmissão; 1 em 4 no dia da semana
 * errado) antes OU depois do 1º Gerar, e descartar, excluir e mover o que o Gerar criou.
 */
function sortearCenarios(ref: Registro[], ano: number, n: number, semente: number): Cenario[] {
  const s = sorteador(semente);
  const dias = diasDoAno(ano);
  const TIPOS = [T.instrutiva, T.instrutiva, T.quad, T.direcao, T.direcao, T.ci, T.ci, T.extra, T.escala, T.transmissao];
  const sortearManual = (ocupados: Set<DataISO>) => {
    const tipo = s.item(TIPOS);
    const validos = dias.filter((d) => !ocupados.has(d) && (s.proximo() < 0.75 ? DIAS_VALIDOS[tipo].includes(diaDaSemana(d)) : true));
    const m = manual(tipo, s.item(validos), s.proximo() < 0.8 ? 'confirmado' : 'pendente');
    ocupados.add(m.data);
    return m;
  };
  const out: Cenario[] = [];
  for (let i = 0; i < n; i++) {
    const seguinteGerado = s.proximo() < 0.3;
    let banco = ref.filter((r) => anoDe(r.data) < ano || (seguinteGerado && anoDe(r.data) === ano + 1));
    const descartados: Record<string, number> = {};
    const ops: string[] = [];
    if (s.proximo() < 0.5) {
      const ocupados = new Set<DataISO>();
      const quantos = 1 + s.inteiro(3);
      for (let j = 0; j < quantos; j++) { const m = sortearManual(ocupados); banco = [...banco, m]; ops.push(`+${NOME[m.tipo_id]}@${m.data}`); }
      ops.unshift('antes do Gerar:');
    } else {
      banco = gerarComoApp(ano, banco).banco;
      ops.push('depois do Gerar:');
      const quantos = 1 + s.inteiro(3);
      for (let j = 0; j < quantos; j++) {
        const op = s.item(['manual', 'descartar', 'descartar', 'excluir', 'excluir', 'mover']);
        const gerados = banco.filter((r) => r.chave_geracao && anoDaChave(r.chave_geracao) === ano && conta(r)
          && [T.instrutiva, T.quad, T.direcao, T.ci, T.transmissao, T.escala].includes(r.tipo_id));
        if (op === 'manual') {
          const m = sortearManual(new Set(banco.filter((r) => conta(r) && SESSAO.has(r.tipo_id)).map((r) => r.data)));
          banco = [...banco, m]; ops.push(`+${NOME[m.tipo_id]}@${m.data}`);
          continue;
        }
        const alvo = s.item(gerados);
        if (op === 'descartar') {
          banco = banco.map((r) => (r.id === alvo.id ? { ...r, status: 'descartado' as const } : r));
          descartados[alvo.tipo_id] = (descartados[alvo.tipo_id] ?? 0) + 1;
          ops.push(`descarta ${NOME[alvo.tipo_id]} ${alvo.data}`);
        } else if (op === 'excluir') {
          banco = banco.filter((r) => r.id !== alvo.id);
          ops.push(`exclui ${NOME[alvo.tipo_id]} ${alvo.data}`);
        } else {
          const para = somarDias(alvo.data, (s.proximo() < 0.5 ? -1 : 1) * (1 + s.inteiro(21)));
          banco = banco.map((r) => (r.id === alvo.id ? { ...r, data: para } : r));
          ops.push(`move ${NOME[alvo.tipo_id]} ${alvo.data}→${para}`);
        }
      }
    }
    out.push({ rotulo: `${ano}#${i}${seguinteGerado ? ' (ano seguinte gerado)' : ''} ${ops.join(' ')}`, ano, antes: banco, descartados });
  }
  return out;
}

describe('propriedades do Gerar que enxergam ausência (sorteio, várias sementes)', () => {
  // banco de referência compartilhado: 2026 a 2031 gerados em sequência
  const REF = cadeia(2026, 2031);
  const MUDAM_DE_DIA = new Set([T.instrutiva, T.quad, T.direcao, T.ci, T.extra, T.transmissao]);

  test.each([[101, 2028], [202, 2029], [303, 2030], [404, 2028], [505, 2030]])('semente %i, ano %i', (semente, ano) => {
    const referencia = contagem(REF, ano);
    const falhas: string[] = [];
    for (const c of sortearCenarios(REF, ano, 7, semente * 7919 + ano)) {
      const problemas: string[] = [];
      const g1 = gerarComoApp(ano, c.antes);
      // (d) nenhum tipo flexível some: no máximo 2 a menos que a referência, fora o que o editor descartou
      for (const t of FLEXIVEIS) {
        const n = doAno(g1.final, t, ano).length;
        const minimo = Math.max(1, referencia[t] - 2 - (c.descartados[t] ?? 0));
        if (n < minimo) problemas.push(`(d) ${NOME[t]}: ${n} no ano (referência ${referencia[t]}, mínimo ${minimo})`);
      }
      // (e) tipo que muda de dia (flexíveis e Transmissão) nunca é sugerido num dia que já tem outra sessão
      for (const s of g1.novos.filter((r) => MUDAM_DE_DIA.has(r.tipo_id))) {
        // (a Transmissão a confirmar divide o dia com a Escala de que deriva: as duas viram uma ao confirmar)
        const outras = g1.final.filter((r) => r.id !== s.id && r.data === s.data && conta(r) && SESSAO.has(r.tipo_id)
          && !(s.tipo_id === T.transmissao && s.status === 'pendente' && r.tipo_id === T.escala));
        if (outras.length) problemas.push(`(e) ${NOME[s.tipo_id]} sugerida em ${s.data}, que já tem ${outras.map((o) => NOME[o.tipo_id]).join(' e ')}`);
      }
      // (i) nenhuma sessão criada em 01/01, 25/12 ou 31/12, de tipo nenhum, fora a Escala Anual (decisão do dono, auditorias 7 e 8)
      for (const s of g1.novos.filter((r) => r.tipo_id !== T.anual && /-(01-01|12-25|12-31)$/.test(r.data))) {
        problemas.push(`(i) ${NOME[s.tipo_id]} sugerida em ${s.data}`);
      }
      // (k) descartar é definitivo no ano: nada do mesmo tipo é criado no dia de uma descartada (auditoria 8)
      for (const d of c.antes.filter((r) => r.status === 'descartado' && anoDe(r.data) === ano)) {
        for (const s of g1.novos.filter((r) => r.tipo_id === d.tipo_id && r.data === d.data)) {
          problemas.push(`(k) ${NOME[s.tipo_id]} sugerida em ${s.data}, dia de uma descartada`);
        }
      }
      // (j) com o ano seguinte já gerado, nenhuma Instrutiva nova a menos de 60 dias da primeira de lá
      const primeiraSeguinte = doAno(c.antes, T.instrutiva, ano + 1)[0];
      for (const s of g1.novos.filter((r) => r.tipo_id === T.instrutiva && primeiraSeguinte && diferencaDias(r.data, primeiraSeguinte) < 60)) {
        problemas.push(`(j) Instrutiva sugerida em ${s.data}, a ${diferencaDias(s.data, primeiraSeguinte)} dias da de ${primeiraSeguinte}`);
      }
      if (!Array.isArray(g1.res.avisos)) problemas.push('(j) `avisos` não é uma lista');
      // (f) gerar duas vezes não muda nada
      const g2 = gerarComoApp(ano, g1.banco);
      if (g2.res.sugestoes.length || g2.res.conversoes.length) {
        problemas.push(`(f) o 2º Gerar ainda cria ${[...g2.res.sugestoes.map((x) => `${NOME[x.tipoId]} ${x.data}`),
          ...g2.res.conversoes.map((x) => `conversão em ${x.data}`)].join(', ')}`);
      }
      // (g) chaves únicas e do próprio ano
      const chaves = g1.banco.filter((r) => r.chave_geracao).map((r) => r.chave_geracao!);
      if (new Set(chaves).size !== chaves.length) problemas.push('(g) chave de geração repetida');
      if (g1.res.sugestoes.some((x) => anoDe(x.data) !== ano || anoDaChave(x.chaveGeracao) !== ano)) problemas.push('(g) sugestão fora do ano');
      // (h) o que não foi sugerido aparece como obrigatório (falta uma sessão do tipo, não é detalhe de preferência)
      for (const a of g1.res.naoSugeridas.filter((x) => /Não foi possível sugerir/.test(x.mensagem) && x.forca !== 'obrigatoria'
        && FLEXIVEIS.some((t) => x.chave.startsWith(`nao:${t}:`)))) problemas.push(`(h) "${a.mensagem}" saiu como ${a.forca}`);
      if (problemas.length) falhas.push(`${c.rotulo}\n    ${problemas.join('\n    ')}`);
    }
    expect(falhas).toEqual([]);
  }, 120_000);

  test('ano seguinte ao descarte ou à exclusão da última do ano (Instrutiva, Quadro, Direção): nenhum tipo com zero', () => {
    const falhas: string[] = [];
    for (const ano of [2027, 2028, 2029, 2030]) {
      const banco = REF.filter((r) => anoDe(r.data) <= ano);
      const referencia = contagem(REF, ano + 1);
      for (const tipo of FLEXIVEIS) {
        const ultima = banco.filter((r) => r.tipo_id === tipo && anoDe(r.data) === ano).sort((a, b) => a.data.localeCompare(b.data)).pop()!;
        const descartada = banco.map((r) => (r.id === ultima.id ? { ...r, status: 'descartado' as const } : r));
        const { final } = gerarComoApp(ano + 1, descartada);
        const sumiu = tiposSumindo(ano + 1, final, referencia);
        if (sumiu.length) falhas.push(`${NOME[tipo]} de ${ultima.data} descartada → ${ano + 1}: ${sumiu.join('; ')}`);
      }
    }
    expect(falhas).toEqual([]);
  }, 120_000);
});
