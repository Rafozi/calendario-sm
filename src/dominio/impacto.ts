import { anoDaChave } from './chaves';
import { deISO } from './datas';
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
  /** Sugestão pendente que o Gerar deste ano criou: é a única que "Refazer as sugestões pendentes" remove. */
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
        const item = mapa.get(id) ?? {
          id, data: r.data, tipoId: r.tipo_id, tipoNome: nomeDoTipo.get(r.tipo_id) ?? r.titulo, titulo: r.titulo,
          situacao, atualizado_em: r.atualizado_em, alertas: [],
          refazivel: situacao === 'sugestao' && r.chave_geracao !== null && anoDaChave(r.chave_geracao) === e.ano,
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
