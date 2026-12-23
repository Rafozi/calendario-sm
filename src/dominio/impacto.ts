import { anoDaChave } from './chaves';
import { deISO } from './datas';
import { aplicarConversoes, gerar, type ChavesGeracao, type Sugestao } from './motor/gerar';
import type { Alerta, Premissa } from './motor/tipos';
import { validar } from './motor/validar';
import type { DataISO, Registro, TipoRegistro } from './tipos';

/** A frase do cartão Gerar e de depois de salvar uma regra em ano já gerado. */
export const REGRA_SO_VALE_PARA_O_NOVO = 'Regra mudada só vale para o que ainda não foi gerado.';

/**
 * Como o registro está diante de uma regra que mudou:
 * - sugestao: criado pelo Gerar e ainda pendente (pode ser refeito com a regra nova);
 * - confirmado: criado pelo Gerar e já confirmado;
 * - manual: lançado à mão (ou qualquer outro que não veio do Gerar).
 */
export type SituacaoRegistro = 'sugestao' | 'confirmado' | 'manual';

export interface RegistroAfetado {
  id: string; data: DataISO; tipoId: string; tipoNome: string; titulo: string;
  situacao: SituacaoRegistro;
  /** Ano para o qual o Gerar criou o registro (da chave de geração); null se não veio do Gerar. */
  anoGerado: number | null;
  /** Sugestão pendente que o Gerar deste ano criou: só essas o "Refazer as sugestões pendentes" remove. */
  refazivel: boolean;
  /** Versão lida, para só remover a sugestão se ninguém mexeu nela depois. */
  atualizado_em: string;
  /** Os alertas que o registro ganha (ou perde) com a regra nova. */
  alertas: Alerta[];
}

export interface Impacto {
  ano: number;
  /** Registros que passam a ter um alerta que não tinham, por data. */
  ganham: RegistroAfetado[];
  /** Registros que deixam de ter um alerta, por data. */
  perdem: RegistroAfetado[];
  /** Alertas novos que não apontam para registro nenhum (ex.: "Falta Escala no 2º sábado de março"). */
  novosSemRegistro: Alerta[];
  /** Alertas sem registro que deixam de existir. */
  resolvidosSemRegistro: Alerta[];
}

/** O ano já passou pelo Gerar: tem sessão criada por ele (com a data no ano, ou gerada para o ano e movida). */
export function anoJaGerado(registros: Registro[], ano: number): boolean {
  return registros.some((r) => r.origem === 'motor' && r.status !== 'descartado'
    && (deISO(r.data).ano === ano || (r.chave_geracao !== null && anoDaChave(r.chave_geracao) === ano)));
}

export function situacaoDoRegistro(r: Pick<Registro, 'origem' | 'status'>): SituacaoRegistro {
  if (r.origem !== 'motor') return 'manual';
  return r.status === 'pendente' ? 'sugestao' : 'confirmado';
}

// o mesmo alerta que só muda de força (preferência para obrigatória) conta como alerta novo
const identidade = (a: Alerta) => `${a.forca}|${a.chave}`;

/**
 * O que muda nos alertas do ano quando as premissas passam de `antes` para `depois`, com os registros como estão:
 * quem ganha alerta e quem perde. Usa o mesmo `validar` das telas, uma vez com cada conjunto de premissas.
 * `registros` deve trazer o ano anterior e o seguinte como margem, como em `validar`.
 */
export function impactoDaMudanca(e: {
  ano: number; tipos: TipoRegistro[]; registros: Registro[]; antes: Premissa[]; depois: Premissa[];
}): Impacto {
  const base = { ano: e.ano, tipos: e.tipos, registros: e.registros };
  const alertasAntes = validar({ ...base, premissas: e.antes });
  const alertasDepois = validar({ ...base, premissas: e.depois });
  const idsAntes = new Set(alertasAntes.map(identidade));
  const idsDepois = new Set(alertasDepois.map(identidade));
  const novos = alertasDepois.filter((a) => !idsAntes.has(identidade(a)));
  const resolvidos = alertasAntes.filter((a) => !idsDepois.has(identidade(a)));

  const porId = new Map(e.registros.map((r) => [r.id, r]));
  const nomeDoTipo = new Map(e.tipos.map((t) => [t.id, t.nome]));
  const afetados = (alertas: Alerta[]): RegistroAfetado[] => {
    const mapa = new Map<string, RegistroAfetado>();
    for (const a of alertas) {
      for (const id of a.registrosIds) {
        const r = porId.get(id);
        if (!r) continue;
        const situacao = situacaoDoRegistro(r);
        const anoGerado = r.chave_geracao !== null ? anoDaChave(r.chave_geracao) : null;
        const item = mapa.get(id) ?? {
          id, data: r.data, tipoId: r.tipo_id, tipoNome: nomeDoTipo.get(r.tipo_id) ?? r.titulo, titulo: r.titulo,
          situacao, anoGerado, atualizado_em: r.atualizado_em, alertas: [],
          refazivel: situacao === 'sugestao' && anoGerado === e.ano,
        };
        item.alertas.push(a);
        mapa.set(id, item);
      }
    }
    return [...mapa.values()].sort((x, y) => x.data.localeCompare(y.data) || x.id.localeCompare(y.id));
  };
  const semRegistro = (alertas: Alerta[]) => alertas.filter((a) => !a.registrosIds.some((id) => porId.has(id)));

  return {
    ano: e.ano, ganham: afetados(novos), perdem: afetados(resolvidos),
    novosSemRegistro: semRegistro(novos), resolvidosSemRegistro: semRegistro(resolvidos),
  };
}

/** A mudança não cria alerta nenhum: nada a decidir. */
export const semImpacto = (i: Impacto): boolean => i.ganham.length === 0 && i.novosSemRegistro.length === 0;

/**
 * As premissas como eram antes da mudança, a partir das de agora: `antes` é a premissa como estava (alterada ou
 * religada/desligada) ou null se ela acabou de ser criada.
 */
export function premissasAntes(agora: Premissa[], id: string, antes: Premissa | null): Premissa[] {
  return antes ? agora.map((p) => (p.id === id ? antes : p)) : agora.filter((p) => p.id !== id);
}

// ---------- dois anos ----------

/** "2027", "2026 e 2027", "2026, 2027 e 2028". */
export const anosPorExtenso = (anos: number[]): string =>
  (anos.length <= 1 ? anos.join('') : `${anos.slice(0, -1).join(', ')} e ${anos.at(-1)}`);

/** Anos que uma regra mudada na tela do `ano` pode afetar e que já passaram pelo Gerar: o anterior, o da tela e o seguinte. */
export function anosAConferir(registros: Registro[], ano: number): number[] {
  return [ano - 1, ano, ano + 1].filter((a) => anoJaGerado(registros, a));
}

/**
 * O impacto da mudança em cada ano já gerado em volta do ano da tela (um `Impacto` por ano, inclusive os sem
 * alerta novo). `registros` deve cobrir de `ano - 2` a `ano + 2` (a margem de cada vizinho).
 */
export function impactosDaMudanca(e: {
  ano: number; tipos: TipoRegistro[]; registros: Registro[]; antes: Premissa[]; depois: Premissa[];
}): Impacto[] {
  return anosAConferir(e.registros, e.ano).map((ano) => impactoDaMudanca({ ...e, ano }));
}

/** Os registros afetados de um ano, separados como o painel mostra. */
export function gruposDoImpacto(i: Impacto): {
  /** sugestões pendentes deste ano: as que o Refazer deste ano alcança */
  pendentes: RegistroAfetado[];
  /** confirmados e lançados à mão: ninguém mexe neles */
  ficam: RegistroAfetado[];
  /** sugestões pendentes geradas para outro ano (a margem de dezembro ou janeiro): refazem-se pelo ano delas */
  deOutroAno: RegistroAfetado[];
} {
  return {
    pendentes: i.ganham.filter((r) => r.refazivel),
    ficam: i.ganham.filter((r) => r.situacao !== 'sugestao'),
    deOutroAno: i.ganham.filter((r) => r.situacao === 'sugestao' && !r.refazivel),
  };
}

// ---------- alcance do Refazer ----------

export interface AlcanceDoTipo { tipoId: string; tipoNome: string; desde: DataISO; quantidade: number }
export interface AlcanceDoRefazer {
  /** as sugestões que saem, por data */
  sugestoes: Registro[];
  /** por tipo afetado: a data do primeiro conflito e quantas sugestões saem dali até o fim do ano */
  porTipo: AlcanceDoTipo[];
}

/**
 * O que o "Refazer as sugestões pendentes" de um ano tira do calendário (decisão do dono, auditoria 8): todas as
 * sugestões pendentes do tipo afetado, do primeiro conflito até o fim do ano, e não só as que ganharam alerta
 * (tirando só essas, as seguintes seguravam o número delas e o ano ficava com buraco).
 * Tipo afetado: o que tem pelo menos uma sugestão pendente do ano com alerta novo. Primeiro conflito: o registro
 * mais antigo desse tipo que ganhou alerta, seja qual for a situação dele.
 * Só entram sugestões do Gerar deste ano que continuam pendentes: confirmado, lançado à mão e descartado ficam.
 */
export function alcanceDoRefazer(impacto: Impacto, registros: Registro[]): AlcanceDoRefazer {
  const porTipo: AlcanceDoTipo[] = [];
  const sugestoes: Registro[] = [];
  const tiposAfetados = [...new Set(impacto.ganham.filter((r) => r.refazivel).map((r) => r.tipoId))];
  for (const tipoId of tiposAfetados) {
    const doTipo = impacto.ganham.filter((r) => r.tipoId === tipoId);
    const desde = doTipo.map((r) => r.data).sort()[0];
    const saem = registros.filter((r) => r.tipo_id === tipoId && r.origem === 'motor' && r.status === 'pendente'
      && r.chave_geracao !== null && anoDaChave(r.chave_geracao) === impacto.ano && r.data >= desde);
    if (saem.length === 0) continue;
    porTipo.push({ tipoId, tipoNome: doTipo[0].tipoNome, desde, quantidade: saem.length });
    sugestoes.push(...saem);
  }
  sugestoes.sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
  porTipo.sort((a, b) => a.desde.localeCompare(b.desde) || a.tipoNome.localeCompare(b.tipoNome));
  return { sugestoes, porTipo };
}

// ---------- sugestão movida à mão ----------

/**
 * A data que o Gerar calculou para a sugestão:
 * - `data_gerada`, quando o registro tem (migração 29): o Gerar grava ao criar e mover não muda. É o sinal de verdade;
 * - sem ela (registro antigo em que o banco não conseguiu preencher), o método antigo, lendo o que o Gerar gravou:
 * - chave com a data inteira (`<tipo>:2027-03-06`, das sessões de data certa): a própria data;
 * - chave numerada (`<tipo>:2027:3`, das sessões por intervalo ou frequência): o começo do motivo que o Gerar
 *   escreve na descrição, "Sessão Instrutiva em dom, 14/03: …", com o ano da chave.
 * Devolve null quando não dá para saber (a descrição foi reescrita, ou a chave é só do mês).
 * O método antigo só vale como reserva: desde que mover passou a acertar a data dentro da descrição
 * (`descricaoComData`), o começo do motivo acompanha a data nova e deixou de dizer onde o Gerar tinha posto.
 */
export function dataCalculada(r: Pick<Registro, 'chave_geracao' | 'descricao' | 'data_gerada'>): DataISO | null {
  if (!r.chave_geracao) return null;
  if (r.data_gerada) return r.data_gerada;
  const naChave = /:(\d{4}-\d{2}-\d{2})$/.exec(r.chave_geracao);
  if (naChave) return naChave[1];
  const ano = anoDaChave(r.chave_geracao);
  const noMotivo = /^[^:]*? em (?:[^\s,:]+, )?(\d{2})\/(\d{2}):/.exec(r.descricao ?? '');
  return ano !== null && noMotivo ? `${ano}-${noMotivo[2]}-${noMotivo[1]}` : null;
}

export interface SugestaoMovida {
  id: string; tipoNome: string;
  /** onde a sugestão está hoje */
  data: DataISO;
  /** a data que o Gerar tinha calculado; null quando não dá para saber */
  calculada: DataISO | null;
}

/**
 * Entre as sugestões que o Refazer vai tirar, as que o editor mudou de dia (a data de hoje não é a que o Gerar
 * calculou) e as `incertas`, em que não dá para saber. Nos dois casos a data escolhida à mão se perde: a tela avisa
 * antes (decisão do dono, auditoria 8: "refazer, mas avisar").
 */
export function sugestoesMovidas(sugestoes: Registro[], tipos: TipoRegistro[]): { movidas: SugestaoMovida[]; incertas: SugestaoMovida[] } {
  const nome = new Map(tipos.map((t) => [t.id, t.nome]));
  const movidas: SugestaoMovida[] = [];
  const incertas: SugestaoMovida[] = [];
  for (const r of sugestoes) {
    const calculada = dataCalculada(r);
    if (calculada === r.data) continue;
    (calculada ? movidas : incertas).push({ id: r.id, tipoNome: nome.get(r.tipo_id) ?? r.titulo, data: r.data, calculada });
  }
  return { movidas, incertas };
}

// ---------- prévia e saldo do Refazer ----------

/** Uma data em que uma sugestão do Gerar foi descartada: o Gerar não volta a sugerir o mesmo tipo nela. */
export interface DataDescartada { tipo_id: string; data: DataISO }

/** Tira as sugestões que cairiam no dia de uma descartada do mesmo tipo ("descartar é definitivo no ano"). */
export function semDatasDescartadas(sugestoes: Sugestao[], descartadas: DataDescartada[]): Sugestao[] {
  if (descartadas.length === 0) return sugestoes;
  const bloqueadas = new Set(descartadas.map((d) => `${d.tipo_id}|${d.data}`));
  return sugestoes.filter((s) => !bloqueadas.has(`${s.tipoId}|${s.data}`));
}

export interface ContagemDoAno {
  /** sessões e eventos que contam (pendentes e confirmados) com a data no ano, por tipo */
  porTipo: Map<string, number>;
  obrigatorios: number;
  preferencias: number;
}

/** Quantos registros de cada tipo o ano tem e quantos alertas, com as regras dadas. */
export function contarAno(e: { ano: number; tipos: TipoRegistro[]; premissas: Premissa[]; registros: Registro[] }): ContagemDoAno {
  const porTipo = new Map<string, number>();
  for (const r of e.registros) {
    if ((r.status !== 'pendente' && r.status !== 'confirmado') || deISO(r.data).ano !== e.ano) continue;
    porTipo.set(r.tipo_id, (porTipo.get(r.tipo_id) ?? 0) + 1);
  }
  const alertas = validar(e);
  const obrigatorios = alertas.filter((a) => a.forca === 'obrigatoria').length;
  return { porTipo, obrigatorios, preferencias: alertas.length - obrigatorios };
}

export interface SaldoDoTipo { tipoId: string; tipoNome: string; antes: number; depois: number }
export interface Saldo {
  ano: number;
  /** os tipos refeitos e os que mudaram de quantidade */
  tipos: SaldoDoTipo[];
  obrigatoriosAntes: number; obrigatoriosDepois: number;
  preferenciasAntes: number; preferenciasDepois: number;
  /** ficou pior: mais alertas obrigatórios, ou algum tipo com menos sessões */
  pior: boolean;
}

/** O saldo do Refazer: antes e depois, por tipo e em alertas. `tiposRefeitos` aparecem sempre, mesmo sem mudar. */
export function saldoDoRefazer(e: {
  ano: number; tipos: TipoRegistro[]; antes: ContagemDoAno; depois: ContagemDoAno; tiposRefeitos: string[];
}): Saldo {
  const ids = new Set([...e.tiposRefeitos, ...e.antes.porTipo.keys(), ...e.depois.porTipo.keys()]);
  const tipos: SaldoDoTipo[] = [];
  for (const t of e.tipos) {
    if (!ids.has(t.id)) continue;
    const antes = e.antes.porTipo.get(t.id) ?? 0;
    const depois = e.depois.porTipo.get(t.id) ?? 0;
    if (antes !== depois || e.tiposRefeitos.includes(t.id)) tipos.push({ tipoId: t.id, tipoNome: t.nome, antes, depois });
  }
  return {
    ano: e.ano, tipos,
    obrigatoriosAntes: e.antes.obrigatorios, obrigatoriosDepois: e.depois.obrigatorios,
    preferenciasAntes: e.antes.preferencias, preferenciasDepois: e.depois.preferencias,
    pior: e.depois.obrigatorios > e.antes.obrigatorios || tipos.some((t) => t.depois < t.antes),
  };
}

/**
 * O Refazer feito só na memória, para a tela dizer o resultado ANTES de aplicar: tira as sugestões, roda o mesmo
 * Gerar que a tela rodaria (com as chaves e as descartadas do ano) e compara o ano de antes com o de depois.
 * `registros` com um ano de margem de cada lado; `premissas` já com a regra nova.
 */
export function preverRefazer(e: {
  ano: number; tipos: TipoRegistro[]; premissas: Premissa[]; registros: Registro[];
  /** as sugestões que saem (de `alcanceDoRefazer`) */
  remover: Registro[];
  /** chaves já gravadas para o ano, com a data (inclusive as descartadas) */
  chaves: ReadonlyMap<string, DataISO>;
  descartadas: DataDescartada[];
}): { saldo: Saldo; sugestoes: Sugestao[]; depois: Registro[] } {
  const ids = new Set(e.remover.map((r) => r.id));
  const chavesQueSaem = new Set(e.remover.map((r) => r.chave_geracao));
  const base = e.registros.filter((r) => !ids.has(r.id));
  const chaves: ChavesGeracao = new Map([...e.chaves].filter(([c]) => !chavesQueSaem.has(c)));
  const contexto = { ano: e.ano, tipos: e.tipos, premissas: e.premissas };
  const r = gerar({ ...contexto, registros: base }, chaves);
  const sugestoes = semDatasDescartadas(r.sugestoes, e.descartadas);
  const depois: Registro[] = [
    ...aplicarConversoes(base, r.conversoes),
    ...sugestoes.map((s): Registro => ({
      id: `previa:${s.chaveGeracao}`, tipo_id: s.tipoId, data: s.data, hora: s.hora, titulo: s.titulo, descricao: s.motivo,
      status: s.status, origem: 'motor', chave_geracao: s.chaveGeracao, atualizado_em: '', data_gerada: s.data,
    })),
  ];
  const saldo = saldoDoRefazer({
    ano: e.ano, tipos: e.tipos, tiposRefeitos: [...new Set(e.remover.map((x) => x.tipo_id))],
    antes: contarAno({ ...contexto, registros: e.registros }), depois: contarAno({ ...contexto, registros: depois }),
  });
  return { saldo, sugestoes, depois };
}

const antesEDepois = (antes: number, depois: number): string =>
  (antes === depois ? `${antes === 0 ? 'nenhum' : antes}, antes e depois` : `${antes} antes, ${depois} depois`);

/** O saldo em frases simples, uma por linha: cada tipo refeito e os alertas do ano. */
export function linhasDoSaldo(s: Saldo): string[] {
  return [
    ...s.tipos.map((t) => `${t.tipoNome}: ${t.antes === t.depois ? `continua com ${t.antes}` : `${t.antes} antes, ${t.depois} depois`}.`),
    `Alertas obrigatórios em ${s.ano}: ${antesEDepois(s.obrigatoriosAntes, s.obrigatoriosDepois)}.`,
    `Avisos de preferência em ${s.ano}: ${antesEDepois(s.preferenciasAntes, s.preferenciasDepois)}.`,
  ];
}
