import { describe, expect, test } from 'vitest';
import { diaDaSemana, diferencaDias, somarDias } from '../../../src/dominio/datas';
import { gerar, type Sugestao } from '../../../src/dominio/motor/gerar';
import type { Alerta } from '../../../src/dominio/motor/tipos';
import { validar } from '../../../src/dominio/motor/validar';
import type { DataISO, Registro } from '../../../src/dominio/tipos';
import { T, ctx, tipos } from './fixtures';
import { premissasIniciais } from './premissasIniciais';

/**
 * Propriedades do "Gerar" com registros manuais (auditoria 5). As duas rodadas anteriores de correção do motor criaram,
 * cada uma, um defeito novo no mesmo trecho; os testes de caso só conferiam o caso relatado. Aqui o sorteio (semente
 * fixa, sempre o mesmo) põe Instrutivas, Quadros e Direções à mão antes do Gerar e confere:
 *  (a) nenhum dia com duas sessões (fora a Escala com a Transmissão a confirmar, que viram uma ao confirmar);
 *  (b) nenhuma sugestão entra num alerta obrigatório com outro registro quando havia como evitar;
 *  (c) nenhuma sugestão fica colada (menos que o intervalo mínimo) numa manual do mesmo tipo quando ela sobra;
 *  (d) nenhuma sessão criada em 01/01, 25/12 ou 31/12, de tipo nenhum, fora a Escala Anual (decisão do dono, auditorias 7 e 8).
 */

const PREMISSAS = premissasIniciais();
const SESSAO = new Set(tipos.filter((t) => t.e_sessao).map((t) => t.id));
const conta = (r: Registro) => r.status === 'pendente' || r.status === 'confirmado';
const anoDe = (d: DataISO) => Number(d.slice(0, 4));

/** mulberry32: gerador pseudoaleatório pequeno e determinístico. */
function sorteador(semente: number) {
  let a = semente >>> 0;
  const proximo = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { proximo, inteiro: (n: number) => Math.floor(proximo() * n), item: <X>(xs: X[]) => xs[Math.floor(proximo() * xs.length)] };
}

const comoRegistros = (s: Sugestao[]): Registro[] => s.map((x) => ({
  id: `db:${x.chaveGeracao}`, tipo_id: x.tipoId, data: x.data, hora: null, titulo: x.titulo, descricao: x.motivo,
  status: x.status, origem: 'motor', chave_geracao: x.chaveGeracao, atualizado_em: '',
}));
const manual = (tipo_id: string, data: DataISO): Registro => ({
  id: `m:${tipo_id}:${data}`, tipo_id, data, hora: null, titulo: 'manual', descricao: null, status: 'confirmado',
  origem: 'manual', chave_geracao: null, atualizado_em: '',
});

/** Como o app: o Gerar de um ano vê os registros de ano−1 a ano+1 e as chaves já gravadas (com a data). */
function gerarComoApp(ano: number, banco: Registro[]) {
  const registros = banco.filter((r) => Math.abs(anoDe(r.data) - ano) <= 1 && r.status !== 'descartado');
  const chaves = new Map(banco.filter((r) => r.chave_geracao).map((r) => [r.chave_geracao!, r.data]));
  const res = gerar(ctx(registros, PREMISSAS, ano), chaves);
  return { res, final: [...registros, ...comoRegistros(res.sugestoes)] };
}

/** Banco de referência: 2026 a 2031 gerados em sequência, como no uso real. */
const REFERENCIA: Registro[] = [];
for (let ano = 2026; ano <= 2031; ano++) REFERENCIA.push(...gerarComoApp(ano, REFERENCIA).res.sugestoes.map((s) => comoRegistros([s])[0]));

const obrigatorios = (ano: number, regs: Registro[]) => validar(ctx(regs, PREMISSAS, ano)).filter((a) => a.forca === 'obrigatoria');
const naoDesejaveis = (ano: number, regs: Registro[]) => validar(ctx(regs, PREMISSAS, ano));

/** Dias da semana válidos (premissa obrigatória ou, na Direção, de preferência) de cada tipo sorteado. */
const DIAS_VALIDOS: Record<string, number[]> = { [T.instrutiva]: [0], [T.quad]: [4], [T.direcao]: [5, 6] };
/** Menor intervalo entre duas do mesmo tipo, entre todas as premissas de intervalo (obrigatórias ou não). */
const MINIMO: Record<string, number> = { [T.instrutiva]: 60, [T.quad]: 45, [T.direcao]: 75 };

interface Cenario { ano: number; seguinteGerado: boolean; manuais: Registro[] }

function sortearCenarios(ano: number, n: number, semente: number): Cenario[] {
  const s = sorteador(semente);
  // dias que o próprio Gerar vai ocupar com sessões de data certa (Escala, Escala Anual, Transmissão, Casal)
  const fixos = new Set(gerarComoApp(ano, REFERENCIA.filter((r) => anoDe(r.data) < ano)).res.sugestoes
    .filter((x) => [T.escala, T.anual, T.transmissao, T.casal].includes(x.tipoId)).map((x) => x.data));
  const diasDoAno: DataISO[] = [];
  for (let d = `${ano}-01-01`; d <= `${ano}-12-31`; d = somarDias(d, 1)) diasDoAno.push(d);
  const out: Cenario[] = [];
  for (let i = 0; i < n; i++) {
    const manuais: Registro[] = [];
    const quantos = 1 + s.inteiro(3);
    for (let j = 0; j < quantos; j++) {
      const tipo = s.item([T.instrutiva, T.instrutiva, T.quad, T.direcao]);
      const livres = diasDoAno.filter((d) => DIAS_VALIDOS[tipo].includes(diaDaSemana(d)) && !fixos.has(d)
        && !manuais.some((m) => m.data === d));
      manuais.push(manual(tipo, s.item(livres)));
    }
    out.push({ ano, seguinteGerado: s.proximo() < 0.3, manuais });
  }
  return out;
}

function rodar(c: Cenario) {
  const banco = [
    ...REFERENCIA.filter((r) => anoDe(r.data) < c.ano || (c.seguinteGerado && anoDe(r.data) === c.ano + 1)),
    ...c.manuais,
  ];
  return gerarComoApp(c.ano, banco);
}

/** Registros do ano no mesmo dia (sessões): propriedade (a). */
function diasComDuas(ano: number, regs: Registro[]): string[] {
  const porDia = new Map<DataISO, Registro[]>();
  for (const r of regs) {
    if (anoDe(r.data) !== ano || !conta(r) || !SESSAO.has(r.tipo_id)) continue;
    porDia.set(r.data, [...(porDia.get(r.data) ?? []), r]);
  }
  // o par permitido: a Escala e a Transmissão a confirmar que deriva dela (as duas viram uma ao confirmar)
  const par = (rs: Registro[]) => rs.length === 2 && rs.some((r) => r.tipo_id === T.escala)
    && rs.some((r) => r.tipo_id === T.transmissao && r.status === 'pendente');
  return [...porDia].filter(([, rs]) => rs.length > 1 && !par(rs)).map(([d, rs]) => `${d}: ${rs.map((r) => r.id).join(' + ')}`);
}

/** 01/01, 25/12 e 31/12: o Gerar não cria sessão nesses dias, fora a Escala Anual (data fixa). Propriedade (d). */
const semSugestao = (d: DataISO) => /-(01-01|12-25|12-31)$/.test(d);
const emFeriado = (sugestoes: Sugestao[]): string[] => sugestoes
  .filter((s) => s.tipoId !== T.anual && semSugestao(s.data)).map((s) => `${s.tipoId} sugerida em ${s.data}`);

const envolve = (as: Alerta[], id: string) => as.filter((a) => a.registrosIds.includes(id));

/**
 * Propriedade (b): para cada sugestão num alerta obrigatório junto com outro registro, não podia haver
 * (1) outra data no ano, com tudo o mais igual, em que ela não entra em alerta obrigatório nenhum; nem
 * (2) ficar sem ela e ter menos alertas obrigatórios (o dono prefere o intervalo longo à sessão colada).
 */
function evitaveisObrigatorios(ano: number, final: Registro[], sugeridos: Set<string>): string[] {
  const out: string[] = [];
  const atuais = obrigatorios(ano, final);
  const suspeitas = new Set(atuais.filter((a) => a.registrosIds.length > 1)
    .flatMap((a) => a.registrosIds.filter((id) => sugeridos.has(id))));
  for (const id of suspeitas) {
    const s = final.find((r) => r.id === id)!;
    const outros = final.filter((r) => r.id !== id);
    const sem = obrigatorios(ano, outros);
    if (sem.length < atuais.length) out.push(`${s.tipo_id} ${s.data}: sem ela, ${sem.length} obrigatórios em vez de ${atuais.length}`);
    for (let d = `${ano}-01-01`; d <= `${ano}-12-31`; d = somarDias(d, 1)) {
      if (d === s.data || semSugestao(d)) continue; // em 01/01, 25/12 e 31/12 o Gerar não sugere
      const movida = { ...s, data: d };
      const depois = obrigatorios(ano, [...outros, movida]);
      if (envolve(depois, id).length === 0 && depois.length < atuais.length) {
        out.push(`${s.tipo_id} ${s.data}: em ${d} não teria alerta obrigatório`);
        break;
      }
    }
  }
  return out;
}

/**
 * Propriedade (c): sugestão a menos que o intervalo mínimo de uma manual do mesmo tipo (sem outra entre elas) só se
 * não der para ficar sem ela: sem a sugestão, o ano teria mais alertas obrigatórios ou o mesmo tanto de alertas.
 */
function coladasEmManual(ano: number, final: Registro[], sugeridos: Set<string>): string[] {
  const out: string[] = [];
  const total = naoDesejaveis(ano, final);
  const nObrig = total.filter((a) => a.forca === 'obrigatoria').length;
  for (const tipo of Object.keys(MINIMO)) {
    const doTipo = final.filter((r) => r.tipo_id === tipo && conta(r)).sort((a, b) => a.data.localeCompare(b.data));
    doTipo.forEach((s, i) => {
      if (!sugeridos.has(s.id) || anoDe(s.data) !== ano) return;
      const vizinhas = [doTipo[i - 1], doTipo[i + 1]].filter((m) => m && m.origem === 'manual');
      if (!vizinhas.some((m) => Math.abs(diferencaDias(m.data, s.data)) < MINIMO[tipo])) return;
      const sem = naoDesejaveis(ano, final.filter((r) => r.id !== s.id));
      if (sem.filter((a) => a.forca === 'obrigatoria').length <= nObrig && sem.length < total.length) {
        out.push(`${tipo} ${s.data} colada na manual (${vizinhas.map((m) => m.data).join(', ')}): sem ela, ${sem.length} alertas em vez de ${total.length}`);
      }
    });
  }
  return out;
}

describe('propriedades do Gerar com registros manuais (sorteio com semente fixa)', () => {
  test.each([2027, 2028, 2029, 2030])('%i', (ano) => {
    const falhas: string[] = [];
    for (const c of sortearCenarios(ano, 24, ano * 7919)) {
      const { final, res } = rodar(c);
      const sugeridos = new Set(comoRegistros(res.sugestoes).map((r) => r.id));
      const rotulo = `${c.manuais.map((m) => `${m.tipo_id}@${m.data}`).join(' ')}${c.seguinteGerado ? ' (ano seguinte gerado)' : ''}`;
      const problemas = [
        ...diasComDuas(ano, final).map((x) => `(a) ${x}`),
        ...evitaveisObrigatorios(ano, final, sugeridos).map((x) => `(b) ${x}`),
        ...coladasEmManual(ano, final, sugeridos).map((x) => `(c) ${x}`),
        ...emFeriado(res.sugestoes).map((x) => `(d) ${x}`),
      ];
      if (problemas.length) falhas.push(`${rotulo}\n    ${problemas.join('\n    ')}`);
    }
    expect(falhas).toEqual([]);
  }, 120_000);
});

describe('auditoria 5: casos concretos', () => {
  // só 2027 gerado (o Gerar de 2028 ainda não rodou), como nas sondas da auditoria: a última Instrutiva é 14/11/2027
  const so2027 = gerarComoApp(2027, []).res.sugestoes.map((s) => comoRegistros([s])[0]);
  test('Instrutiva manual em 18/06/2028 com 2027 gerado: nenhuma sugerida a menos de 60 dias dela', () => {
    expect(so2027.filter((r) => r.tipo_id === T.instrutiva).map((r) => r.data).sort().pop()).toBe('2027-11-14');
    const banco = [...so2027, manual(T.instrutiva, '2028-06-18')];
    const { res, final } = gerarComoApp(2028, banco);
    const inst = res.sugestoes.filter((s) => s.tipoId === T.instrutiva).map((s) => s.data);
    expect(inst.filter((d) => Math.abs(diferencaDias(d, '2028-06-18')) < 60)).toEqual([]);
    expect(inst.filter((d) => d < '2028-06-18')).toEqual(['2028-01-16', '2028-04-02']);
    // há solução (ex.: 16/01 → 02/04 → 18/06): nenhum alerta obrigatório de Instrutiva no ano
    expect(obrigatorios(2028, final).filter((a) => /Instrutiva/.test(a.mensagem))).toEqual([]);
  });

  test.each([
    ['2028-06-25', '23/01 → 09/04 → 25/06'],
    ['2028-09-10', 'três sugeridas entre 14/11 e 10/09'],
    ['2028-04-02', 'a 140 dias de 14/11: uma sugerida no meio'],
  ])('Instrutiva manual em %s com 2027 gerado: sem intervalo obrigatório quebrado quando há solução (%s)', (data) => {
    const { final } = gerarComoApp(2028, [...so2027, manual(T.instrutiva, data)]);
    expect(obrigatorios(2028, final).filter((a) => /Instrutiva: .* estão a/.test(a.mensagem))).toEqual([]);
  });

  test('Instrutiva manual sem solução no intervalo: prefere o intervalo longo a uma sugestão colada', () => {
    // 2027 termina em 14/11; 20/02/2028 fica a 98 dias: nenhuma data cabe a 60–80 das duas
    const data = somarDias('2027-11-14', 98);
    const banco = [...so2027, manual(T.instrutiva, data)];
    const { res } = gerarComoApp(2028, banco);
    const inst = res.sugestoes.filter((s) => s.tipoId === T.instrutiva).map((s) => s.data);
    expect(inst.filter((d) => Math.abs(diferencaDias(d, data)) < 60)).toEqual([]);
    expect(inst.length).toBeGreaterThanOrEqual(3);
  });

  test('Direção manual em 12/02/2044 com a cadeia real até 2043: nenhuma outra Direção em jan ou fev', () => {
    let banco: Registro[] = [];
    for (let ano = 2042; ano <= 2043; ano++) {
      banco = [...banco, ...gerarComoApp(ano, banco).res.sugestoes.map((s) => comoRegistros([s])[0])];
      if (ano > 2042) banco = [...banco, ...gerarComoApp(ano - 1, banco).res.sugestoes.map((s) => comoRegistros([s])[0])];
    }
    const { res } = gerarComoApp(2044, [...banco, manual(T.direcao, '2044-02-12')]);
    const dir = res.sugestoes.filter((s) => s.tipoId === T.direcao).map((s) => s.data);
    expect(dir.filter((d) => d <= '2044-02-28')).toEqual([]);
    expect(dir.every((d) => diferencaDias('2044-02-12', d) >= 75)).toBe(true);
  });
});
