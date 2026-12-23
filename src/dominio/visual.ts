import type { DataISO, Registro, TipoRegistro } from './tipos';

/**
 * Cores dos registros (decisão do dono, 22/12/2026): a cor diz de quem é o registro e o tom diz o que ele é.
 * - núcleo: azul, em três tons (sessão, evento, informação);
 * - região: laranja, em três tons (sessão, evento, informação), para destacar bem do núcleo (pedido do dono);
 * - fase da lua: cinza-ardósia; feriado: carmim (vermelho frio, puxado para o rosa), para não se confundir com o laranja
 *   no ponto de 6 px nem com o vermelho de erro.
 * O verde do app fica para ação, seleção e "hoje": nenhum registro é verde. A coluna `tipos_registro.cor` continua
 * no banco, mas a tela não usa mais.
 *
 * Cada cor passa em dois testes (tests/dominio/visual.test.ts): o texto do chip (cor a 72% com preto, sobre cor a 13%
 * com branco, como em estilo.css) tem contraste de pelo menos 4,5:1, e o ponto tem pelo menos 3:1 sobre o branco. Os tons
 * de sessão também passam com texto branco sobre a cor cheia (sessão confirmada no calendário), 4,5:1.
 */
export type Familia = 'nucleo' | 'regiao' | 'lua' | 'feriado';
export type Tom = 'sessao' | 'evento' | 'informacao';
export type ChaveCor = `nucleo_${Tom}` | `regiao_${Tom}` | 'lua' | 'feriado';

export const PALETA: Readonly<Record<ChaveCor, string>> = {
  nucleo_sessao: '#143d8c', nucleo_evento: '#1a66c7', nucleo_informacao: '#3a98d4',
  regiao_sessao: '#8f310b', regiao_evento: '#c2410c', regiao_informacao: '#ea580c',
  lua: '#64748b',
  feriado: '#be185d',
};

/** Os códigos dos três tipos da região: evento, informação e sessão regional. */
export const CODIGOS_REGIONAIS: ReadonlySet<string> = new Set(['regional', 'regional_info', 'regional_sessao']);

type TipoParaCor = Pick<TipoRegistro, 'codigo' | 'categoria' | 'e_sessao'>;

/**
 * A que cor um registro pertence. Lua e feriado valem pelo código do tipo, venham de onde vierem. É da região o que
 * veio da agenda regional (origem `regional`) ou é de um dos tipos regionais, mesmo lançado à mão; o resto é do núcleo
 * (inclusive data comemorativa, aniversário, casamento, sugeridos e calculados). Sem tipo conhecido, é evento.
 */
export function classificar(tipo: TipoParaCor | undefined, origem?: Registro['origem']): ChaveCor {
  if (tipo?.codigo === 'lua') return 'lua';
  if (tipo?.codigo === 'feriado') return 'feriado';
  const info = tipo?.categoria === 'informacao';
  if (origem === 'regional' || (tipo?.codigo != null && CODIGOS_REGIONAIS.has(tipo.codigo))) {
    return info ? 'regiao_informacao' : tipo?.codigo === 'regional_sessao' ? 'regiao_sessao' : 'regiao_evento';
  }
  return tipo?.e_sessao ? 'nucleo_sessao' : info ? 'nucleo_informacao' : 'nucleo_evento';
}

/** Cor de um tipo, para a legenda e para as listas de tipos (sem olhar a origem de um registro). */
export const corDoTipo = (tipo: TipoParaCor | undefined): string => PALETA[classificar(tipo)];

export function corDoRegistro(r: Pick<Registro, 'origem'>, tipo: TipoParaCor | undefined): string {
  return PALETA[classificar(tipo, r.origem)];
}

/**
 * A legenda: as famílias e os tons, na ordem em que aparecem no painel de filtros. `grupo` é o título do tom no painel
 * (as pílulas dos tipos ficam embaixo dele); em "Outros" cada tom tem um tipo só e o painel não mostra título.
 */
export const LEGENDA: readonly {
  chave: 'nucleo' | 'regiao' | 'outros'; nome: string; titulos: boolean;
  itens: readonly { chave: ChaveCor; nome: string; grupo: string }[];
}[] = [
  { chave: 'nucleo', nome: 'Núcleo', titulos: true, itens: [
    { chave: 'nucleo_sessao', nome: 'sessão', grupo: 'Sessões' },
    { chave: 'nucleo_evento', nome: 'evento', grupo: 'Eventos' },
    { chave: 'nucleo_informacao', nome: 'informação', grupo: 'Informações' }] },
  { chave: 'regiao', nome: 'Região', titulos: true, itens: [
    { chave: 'regiao_sessao', nome: 'sessão', grupo: 'Sessões' },
    { chave: 'regiao_evento', nome: 'evento', grupo: 'Eventos' },
    { chave: 'regiao_informacao', nome: 'informação', grupo: 'Informações' }] },
  { chave: 'outros', nome: 'Outros', titulos: false, itens: [
    { chave: 'lua', nome: 'lua', grupo: 'Fase da lua' },
    { chave: 'feriado', nome: 'feriado', grupo: 'Feriado' }] },
];

/**
 * Os tipos arrumados como no painel de filtros: família → tom → tipos em ordem alfabética. O grupo de cada tipo sai de
 * classificar() sem origem (o tipo "Regional" fica em Região → Eventos). Tons sem nenhum tipo ficam de fora; famílias
 * sem nenhum tipo também.
 */
export function agruparTipos<T extends TipoParaCor & { nome: string }>(tipos: readonly T[]) {
  const ordenados = [...tipos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return LEGENDA
    .map((f) => ({
      ...f,
      grupos: f.itens
        .map((i) => ({ ...i, cor: PALETA[i.chave], tipos: ordenados.filter((t) => classificar(t) === i.chave) }))
        .filter((g) => g.tipos.length > 0),
    }))
    .filter((f) => f.grupos.length > 0);
}

export const ehPendente = (r: Registro) => r.status === 'pendente';

export interface Filtro { tiposOcultos: Set<string>; origem: 'todos' | 'local' | 'regional' }
export const FILTRO_PADRAO: Filtro = { tiposOcultos: new Set(), origem: 'todos' };

/** Marca (mostra) ou desmarca (esconde) vários tipos de uma vez, sem mexer nos outros nem na origem. */
export function marcarTipos(f: Filtro, ids: Iterable<string>, marcar: boolean): Filtro {
  const s = new Set(f.tiposOcultos);
  for (const id of ids) { if (marcar) s.delete(id); else s.add(id); }
  return { ...f, tiposOcultos: s };
}

export function filtrar(regs: Registro[], f: Filtro): Registro[] {
  return regs.filter((r) =>
    !f.tiposOcultos.has(r.tipo_id)
    && (f.origem === 'todos' || (f.origem === 'regional') === (r.origem === 'regional')));
}

export function registrosPorDia(regs: Registro[]): Map<DataISO, Registro[]> {
  const m = new Map<DataISO, Registro[]>();
  for (const r of regs) {
    const lista = m.get(r.data) ?? [];
    lista.push(r);
    m.set(r.data, lista);
  }
  for (const lista of m.values()) {
    lista.sort((a, b) => (a.hora ?? '').localeCompare(b.hora ?? '') || a.titulo.localeCompare(b.titulo, 'pt-BR'));
  }
  return m;
}
