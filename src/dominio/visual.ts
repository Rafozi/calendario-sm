import type { DataISO, Registro, TipoRegistro } from './tipos';

/**
 * Cores dos registros (decisão do dono, 22/12/2026): a cor diz de quem é o registro e o tom diz o que ele é.
 * - núcleo: azul, em três tons (sessão, evento, informação);
 * - região: roxo, em três tons (sessão, evento, informação);
 * - fase da lua: cinza-ardósia; feriado: vermelho-rosado (longe do vermelho de erro).
 * O verde do app fica para ação, seleção e "hoje": nenhum registro é verde. A coluna `tipos_registro.cor` continua
 * no banco, mas a tela não usa mais.
 *
 * Cada cor passa em dois testes (tests/dominio/visual.test.ts): o texto do chip (cor a 72% com preto, sobre cor a 13%
 * com branco, como em estilo.css) tem contraste de pelo menos 4,5:1, e o ponto tem pelo menos 3:1 sobre o branco.
 */
export type Familia = 'nucleo' | 'regiao' | 'lua' | 'feriado';
export type Tom = 'sessao' | 'evento' | 'informacao';
export type ChaveCor = `nucleo_${Tom}` | `regiao_${Tom}` | 'lua' | 'feriado';

export const PALETA: Readonly<Record<ChaveCor, string>> = {
  nucleo_sessao: '#143d8c', nucleo_evento: '#1a66c7', nucleo_informacao: '#3a98d4',
  regiao_sessao: '#5a1ea6', regiao_evento: '#7434e0', regiao_informacao: '#aa78ee',
  lua: '#64748b',
  feriado: '#e11d48',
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

/** A legenda: as famílias e os tons, na ordem em que aparecem no painel de filtros. */
export const LEGENDA: readonly { nome: string; itens: readonly { chave: ChaveCor; nome: string }[] }[] = [
  { nome: 'Núcleo', itens: [{ chave: 'nucleo_sessao', nome: 'sessão' }, { chave: 'nucleo_evento', nome: 'evento' }, { chave: 'nucleo_informacao', nome: 'informação' }] },
  { nome: 'Região', itens: [{ chave: 'regiao_sessao', nome: 'sessão' }, { chave: 'regiao_evento', nome: 'evento' }, { chave: 'regiao_informacao', nome: 'informação' }] },
  { nome: 'Outros', itens: [{ chave: 'lua', nome: 'lua' }, { chave: 'feriado', nome: 'feriado' }] },
];

export const ehPendente = (r: Registro) => r.status === 'pendente';

export interface Filtro { tiposOcultos: Set<string>; origem: 'todos' | 'local' | 'regional' }
export const FILTRO_PADRAO: Filtro = { tiposOcultos: new Set(), origem: 'todos' };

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
