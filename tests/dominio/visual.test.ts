import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { FILTRO_PADRAO, LEGENDA, PALETA, agruparTipos, classificar, corDoRegistro, corDoTipo, filtrar, marcarTipos, registrosPorDia } from '../../src/dominio/visual';
import type { Registro, TipoRegistro } from '../../src/dominio/tipos';

const tipo: TipoRegistro = { id: 't1', codigo: null, nome: 'Escala', categoria: 'evento', cor: '#2563eb', e_sessao: true };
const r = (id: string, extra: Partial<Registro> = {}): Registro => ({
  id, tipo_id: 't1', data: '2027-01-02', hora: null, titulo: id, descricao: null,
  status: 'confirmado', origem: 'manual', chave_geracao: null, atualizado_em: '', ...extra,
});

const t = (extra: Partial<TipoRegistro>): TipoRegistro => ({ ...tipo, ...extra });
const INFO = { categoria: 'informacao', e_sessao: false } as const;

describe('classificar: família e tom', () => {
  test('lua e feriado valem pelo código, venham de onde vierem', () => {
    expect(classificar(t({ codigo: 'lua', ...INFO }))).toBe('lua');
    expect(classificar(t({ codigo: 'feriado', ...INFO }), 'calculado')).toBe('feriado');
    expect(classificar(t({ codigo: 'feriado', ...INFO }), 'regional')).toBe('feriado');
    expect(classificar(t({ codigo: 'lua', ...INFO }), 'regional')).toBe('lua');
  });
  test('núcleo: sessão, evento e informação', () => {
    expect(classificar(tipo)).toBe('nucleo_sessao');
    expect(classificar(tipo, 'motor')).toBe('nucleo_sessao');
    expect(classificar(t({ nome: 'Casamento', e_sessao: false }), 'manual')).toBe('nucleo_evento');
    expect(classificar(t({ codigo: 'comemorativa', ...INFO }), 'calculado')).toBe('nucleo_informacao');
    expect(classificar(t({ codigo: 'aniversario', ...INFO }))).toBe('nucleo_informacao');
    expect(classificar(t({ nome: 'Aviso', ...INFO }), 'manual')).toBe('nucleo_informacao');
  });
  test('região: pela origem ou pelo código do tipo, mesmo lançado à mão', () => {
    expect(classificar(t({ codigo: 'regional', e_sessao: false }), 'regional')).toBe('regiao_evento');
    expect(classificar(t({ codigo: 'regional', e_sessao: false }), 'manual')).toBe('regiao_evento');
    expect(classificar(t({ codigo: 'regional_info', ...INFO }), 'manual')).toBe('regiao_informacao');
    expect(classificar(t({ codigo: 'regional_sessao', e_sessao: false }), 'manual')).toBe('regiao_sessao');
    expect(classificar(t({ codigo: 'regional_sessao', e_sessao: false }), 'regional')).toBe('regiao_sessao');
  });
  test('região com tipo do núcleo: o tom vem da categoria, e sessão do núcleo importada é evento da região', () => {
    expect(classificar(tipo, 'regional')).toBe('regiao_evento');
    expect(classificar(t({ nome: 'Aviso', ...INFO }), 'regional')).toBe('regiao_informacao');
  });
  test('sem tipo conhecido: evento do núcleo ou da região', () => {
    expect(classificar(undefined)).toBe('nucleo_evento');
    expect(classificar(undefined, 'regional')).toBe('regiao_evento');
  });
});

test('cor do registro e do tipo saem da paleta, não da coluna cor do banco', () => {
  expect(corDoRegistro(r('a'), tipo)).toBe(PALETA.nucleo_sessao);
  expect(corDoRegistro(r('b', { origem: 'regional' }), tipo)).toBe(PALETA.regiao_evento);
  expect(corDoRegistro(r('c'), undefined)).toBe(PALETA.nucleo_evento);
  expect(corDoTipo(t({ codigo: 'regional_sessao', e_sessao: false }))).toBe(PALETA.regiao_sessao);
  expect(Object.values(PALETA)).not.toContain(tipo.cor);
});

// ---------- contraste (WCAG 2), com a mesma conta do color-mix(in srgb, …) de estilo.css ----------
type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const misturar = (a: RGB, b: RGB, parteDeA: number): RGB => a.map((v, i) => v * parteDeA + b[i] * (1 - parteDeA)) as RGB;
const luminancia = (c: RGB): number => {
  const [R, G, B] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};
const contraste = (a: RGB, b: RGB): number => {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
};
const BRANCO: RGB = [255, 255, 255];
const PRETO: RGB = [0, 0, 0];

describe('paleta', () => {
  const css = readFileSync(new URL('../../src/app/estilo.css', import.meta.url), 'utf8');
  test('são 8 cores diferentes, todas em #rrggbb', () => {
    const cores = Object.values(PALETA);
    expect(cores).toHaveLength(8);
    expect(new Set(cores).size).toBe(8);
    for (const c of cores) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(LEGENDA.flatMap((f) => f.itens.map((i) => i.chave)).sort()).toEqual(Object.keys(PALETA).sort());
  });
  test('o chip do CSS usa a fórmula que este teste confere', () => {
    expect(css).toContain('background: color-mix(in srgb, var(--c) 13%, white); color: color-mix(in srgb, var(--c) 72%, black);');
  });
  test.each(Object.entries(PALETA))('%s: texto do chip com contraste AA (4,5:1)', (_nome, hex) => {
    const c = rgb(hex);
    expect(contraste(misturar(c, PRETO, 0.72), misturar(c, BRANCO, 0.13))).toBeGreaterThanOrEqual(4.5);
  });
  test.each(Object.entries(PALETA))('%s: ponto visível sobre o branco (3:1)', (_nome, hex) => {
    expect(contraste(rgb(hex), BRANCO)).toBeGreaterThanOrEqual(3);
  });
  test.each(['nucleo_sessao', 'regiao_sessao'] as const)('%s: texto branco sobre a cor cheia (sessão confirmada) com AA', (chave) => {
    expect(css).toContain('.chip.sessao:not(.pendente) { background: var(--c); color: #fff; }');
    expect(contraste(BRANCO, rgb(PALETA[chave]))).toBeGreaterThanOrEqual(4.5);
  });
  test('a região é laranja (não verde) e o feriado fica longe do laranja no matiz', () => {
    const matiz = (hex: string) => {
      const [R, G, B] = rgb(hex).map((v) => v / 255);
      const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
      const h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
      return (h * 60 + 360) % 360;
    };
    for (const tom of ['sessao', 'evento', 'informacao'] as const) {
      const h = matiz(PALETA[`regiao_${tom}`]);
      expect(h).toBeGreaterThanOrEqual(10); expect(h).toBeLessThanOrEqual(40);
      const distancia = Math.abs(((matiz(PALETA.feriado) - h + 540) % 360) - 180);
      expect(distancia).toBeGreaterThanOrEqual(35);
    }
  });
  test('os três tons de cada família vão do mais escuro (sessão) ao mais claro (informação), com folga entre eles', () => {
    for (const f of ['nucleo', 'regiao'] as const) {
      const [s, e, i] = (['sessao', 'evento', 'informacao'] as const).map((tom) => contraste(rgb(PALETA[`${f}_${tom}`]), BRANCO));
      expect(s / e).toBeGreaterThanOrEqual(1.4);
      expect(e / i).toBeGreaterThanOrEqual(1.4);
    }
  });
});

test('filtrar por origem e tipo', () => {
  const regs = [r('a'), r('b', { origem: 'regional' }), r('c', { tipo_id: 't2' })];
  expect(filtrar(regs, FILTRO_PADRAO).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  expect(filtrar(regs, { ...FILTRO_PADRAO, origem: 'regional' }).map((x) => x.id)).toEqual(['b']);
  expect(filtrar(regs, { ...FILTRO_PADRAO, origem: 'local' }).map((x) => x.id)).toEqual(['a', 'c']);
  expect(filtrar(regs, { ...FILTRO_PADRAO, tiposOcultos: new Set(['t2']) }).map((x) => x.id)).toEqual(['a', 'b']);
});

test('marcarTipos marca e desmarca vários de uma vez, sem mexer na origem', () => {
  const f = { tiposOcultos: new Set(['a']), origem: 'local' as const };
  expect([...marcarTipos(f, ['b', 'c'], false).tiposOcultos].sort()).toEqual(['a', 'b', 'c']);
  expect([...marcarTipos(f, ['a', 'b'], true).tiposOcultos]).toEqual([]);
  expect(marcarTipos(f, ['b'], false).origem).toBe('local');
  expect([...f.tiposOcultos]).toEqual(['a']);
});

test('agruparTipos: família, tom e ordem alfabética; o tipo "Regional" fica em Região, Eventos', () => {
  const tipos = [
    t({ id: 'q', nome: 'Quadro de Mestres' }), t({ id: 'd', nome: 'Direção' }),
    t({ id: 'c', nome: 'Casamento', e_sessao: false }), t({ id: 'an', nome: 'Aniversário de Mestre', ...INFO }),
    t({ id: 'r', codigo: 'regional', nome: 'Regional', e_sessao: false }),
    t({ id: 'ri', codigo: 'regional_info', nome: 'Informação Regional', ...INFO }),
    t({ id: 'rs', codigo: 'regional_sessao', nome: 'Sessão Regional', e_sessao: false }),
    t({ id: 'f', codigo: 'feriado', nome: 'Feriado', ...INFO }), t({ id: 'l', codigo: 'lua', nome: 'Fase da Lua', ...INFO }),
  ];
  const g = agruparTipos(tipos).map((f) => [f.nome, f.grupos.map((x) => [x.grupo, x.tipos.map((y) => y.id)])]);
  expect(g).toEqual([
    ['Núcleo', [['Sessões', ['d', 'q']], ['Eventos', ['c']], ['Informações', ['an']]]],
    ['Região', [['Sessões', ['rs']], ['Eventos', ['r']], ['Informações', ['ri']]]],
    ['Outros', [['Fase da lua', ['l']], ['Feriado', ['f']]]],
  ]);
  expect(agruparTipos([t({ id: 'x', nome: 'Escala' })]).map((f) => f.nome)).toEqual(['Núcleo']);
});

test('registrosPorDia aceita vários no mesmo dia', () => {
  const m = registrosPorDia([r('a'), r('b'), r('c', { data: '2027-01-03' })]);
  expect(m.get('2027-01-02')?.map((x) => x.id)).toEqual(['a', 'b']);
  expect(m.get('2027-01-03')).toHaveLength(1);
});
