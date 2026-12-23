import { diaDaSemana, diferencaDias, paraISO, somarDias } from '../datas';
import type { DataISO, Registro } from '../tipos';
import { anoDe, conta, diaEvitado, sessoesNoDia } from './contexto';
import { eventosRegionaisPorDia } from './modelos/dia';
import type { Alerta, ContextoAno, ParamsDiaSemana, ParamsRecorrenciaMensal } from './tipos';
import { validar } from './validar';

/** Um dia para onde o registro do alerta pode ir: o alerta some e nenhum obrigatório novo aparece. */
export interface SugestaoDeDia {
  /** O registro que muda de dia e a data em que ele está hoje. */
  registroId: string; deData: DataISO;
  data: DataISO;
  /** Mensagens dos alertas de preferência que surgem com a mudança (vazio: nenhum alerta novo). */
  preferenciasNovas: string[];
}

export interface OpcoesSugerir {
  /** Quantos dias para trás e para frente da data atual testar. Padrão: 45. */
  janela?: number;
  /** Quantas sugestões devolver. Padrão: 3. */
  maximo?: number;
  /** Só considera este registro como o que muda de dia (o formulário oferece só para o registro aberto). */
  somente?: string;
  /**
   * Descartados do ano (tipo e data): descartar vale para o ano inteiro (regra do dono), então o registro nunca vai para
   * um dia em que o mesmo tipo foi descartado.
   */
  descartadas?: readonly Pick<Registro, 'tipo_id' | 'data'>[];
}

/** Dia a até isto do começo ou do fim do ano: a mudança também é conferida no ano vizinho (intervalos atravessam o ano). */
export const PERTO_DA_VIRADA = 120;

const JANELA = 45;
const MAXIMO = 3;

/**
 * Tipos de data fixa: o alvo de uma Escala Anual ("data fixa anual") ou de uma recorrência que cria datas (Escala do 1º
 * e 3º sábado). Mudar um desses de dia não resolve nada: a premissa de data fixa logo acusa a data vazia.
 * A recorrência que só reserva datas (Casal no 5º sábado) não prende o tipo.
 */
function tiposDeDataFixa(ctx: ContextoAno): Set<string> {
  return new Set(ctx.premissas
    .filter((p) => p.ativa && p.tipo_alvo_id && (p.modelo === 'data_fixa_anual'
      || (p.modelo === 'recorrencia_mensal' && !(p.parametros as unknown as ParamsRecorrenciaMensal)?.apenasReservar)))
    .map((p) => p.tipo_alvo_id!));
}

/**
 * Registro que dá para mudar de dia por aqui: evento do núcleo (sessão ou não), pendente ou confirmado, criado pelo Gerar
 * ou lançado à mão. Ficam de fora os calculados (feriado, lua, data comemorativa, aniversário), os regionais (da planilha
 * ou dos tipos "Regional" e "Sessão Regional"), os de tipo de data fixa (Escala Anual, Escala do 1º/3º sábado) e os
 * descartados.
 */
export function registroMovivel(ctx: ContextoAno, r: Registro, fixos = tiposDeDataFixa(ctx)): boolean {
  if (!conta(r) || (r.origem !== 'motor' && r.origem !== 'manual')) return false;
  const tipo = ctx.tipos.find((t) => t.id === r.tipo_id);
  if (!tipo || tipo.categoria !== 'evento') return false;
  if (tipo.codigo === 'regional' || tipo.codigo === 'regional_sessao') return false;
  return !fixos.has(r.tipo_id);
}

/**
 * Os registros do alerta que dá para mudar de dia (ver `registroMovivel`). Quando o alerta indica um para a ação de um
 * toque (ex.: a Escala perto da Escala Anual), é só ele. Registro de outro ano (o alerta de intervalo cita a última do
 * ano anterior) fica de fora: a sugestão não muda nada de ano. `somente`: só este registro (o formulário oferece só para o
 * registro aberto).
 */
export function alvosDoAlerta(ctx: ContextoAno, alerta: Alerta, somente?: string): Registro[] {
  const fixos = tiposDeDataFixa(ctx);
  const porId = new Map(ctx.registros.map((r) => [r.id, r]));
  const ids = [...new Set([...(alerta.acao ? [alerta.acao.registroId] : []), ...alerta.registrosIds])]
    .filter((id) => !somente || id === somente);
  const moviveis = ids.map((id) => porId.get(id)).filter((r): r is Registro => !!r && anoDe(r.data) === ctx.ano && registroMovivel(ctx, r, fixos));
  const indicado = alerta.acao && moviveis.find((r) => r.id === alerta.acao!.registroId);
  return indicado ? [indicado] : moviveis;
}

/** Os dias que a busca percorre: até `janela` dias antes e depois da data atual, sem sair do ano do alerta. */
export function janelaDaBusca(ctx: ContextoAno, data: DataISO, janela = JANELA): { de: DataISO; ate: DataISO } {
  const inicio = paraISO(ctx.ano, 1, 1);
  const fim = paraISO(ctx.ano, 12, 31);
  const de = somarDias(data, -janela);
  const ate = somarDias(data, janela);
  return { de: de < inicio ? inicio : de, ate: ate > fim ? fim : ate };
}

/**
 * Até 3 dias para onde mover um registro do alerta (ver `alvosDoAlerta`), como o Gerar escolheria: nunca 01/01, 25/12 ou
 * 31/12; nunca num dia com evento regional; sessão nunca num dia que já tem outra sessão; só no dia da semana que as
 * premissas obrigatórias do tipo pedem. Para cada dia possível simula a mudança e confere o ano: só serve se o alerta
 * some e nenhum alerta obrigatório novo aparece (perto da virada, nem no ano vizinho); nunca num dia em que o mesmo tipo
 * foi descartado no ano. Quando o alerta cita dois registros que mudam (ex.: duas Instrutivas
 * perto demais), testa os dois. Ordem: menos preferências novas; depois mexer no pendente antes do confirmado; depois
 * mais perto da data atual; depois mais cedo. Sem registro que dê para mudar, ou sem dia que sirva, devolve [].
 */
export function sugerirDias(ctx: ContextoAno, alerta: Alerta, opcoes: OpcoesSugerir = {}): SugestaoDeDia[] {
  const alvos = alvosDoAlerta(ctx, alerta, opcoes.somente);
  if (alvos.length === 0) return [];
  const maximo = opcoes.maximo ?? MAXIMO;
  const ativas = ctx.premissas.filter((p) => p.ativa);
  const regionais = eventosRegionaisPorDia(ctx);
  const chavesAntes = new Set(validar(ctx).map((a) => a.chave));
  const descartadas = new Set((opcoes.descartadas ?? []).map((d) => `${d.tipo_id}|${d.data}`));
  const inicio = paraISO(ctx.ano, 1, 1);
  const fim = paraISO(ctx.ano, 12, 31);
  // alertas de antes do ano vizinho: calculados só se algum dia candidato precisar
  const antesVizinho = new Map<number, Set<string>>();
  const chavesDoVizinho = (ano: number) => {
    let c = antesVizinho.get(ano);
    if (!c) { c = new Set(validar({ ...ctx, ano }).map((a) => a.chave)); antesVizinho.set(ano, c); }
    return c;
  };
  const candidatas: (SugestaoDeDia & { distancia: number; confirmado: boolean })[] = [];

  for (const alvo of alvos) {
    const { de, ate } = janelaDaBusca(ctx, alvo.data, opcoes.janela ?? JANELA);
    const diasDaSemana = ativas
      .filter((p) => p.modelo === 'dia_semana' && p.forca === 'obrigatoria' && p.tipo_alvo_id === alvo.tipo_id)
      .map((p) => (p.parametros as unknown as ParamsDiaSemana)?.dias).filter((d): d is number[] => Array.isArray(d));
    const ehSessao = ctx.tipos.find((t) => t.id === alvo.tipo_id)?.e_sessao ?? false;
    // do mais perto para o mais longe (no empate, o mais cedo): achadas `maximo` datas sem alerta novo, nenhuma mais longe
    // passa na frente delas, e a busca deste registro para
    const dias: DataISO[] = [];
    for (let n = 1; n <= diferencaDias(de, ate); n++) {
      for (const d of [somarDias(alvo.data, -n), somarDias(alvo.data, n)]) if (d >= de && d <= ate) dias.push(d);
    }
    let limpas = 0;
    for (const d of dias) {
      if (limpas >= maximo) break;
      if (diaEvitado(d) || regionais.has(d) || descartadas.has(`${alvo.tipo_id}|${d}`)) continue;
      const ds = diaDaSemana(d);
      if (!diasDaSemana.every((dias) => dias.includes(ds))) continue;
      if (ehSessao && sessoesNoDia(ctx, d, alvo.id).length > 0) continue;
      const registros = ctx.registros.map((r) => (r.id === alvo.id ? { ...r, data: d } : r));
      const depois = validar({ ...ctx, registros });
      if (depois.some((a) => a.chave === alerta.chave)) continue;
      const novos = depois.filter((a) => !chavesAntes.has(a.chave));
      if (novos.some((a) => a.forca === 'obrigatoria')) continue;
      // perto da virada, o ano vizinho também: obrigatório novo lá descarta o dia; preferência nova conta, com o ano
      const vizinho = diferencaDias(inicio, d) < PERTO_DA_VIRADA ? ctx.ano - 1
        : diferencaDias(d, fim) < PERTO_DA_VIRADA ? ctx.ano + 1 : null;
      const mensagens = novos.map((a) => a.mensagem);
      if (vizinho !== null) {
        const antes = chavesDoVizinho(vizinho);
        const novosLa = validar({ ...ctx, ano: vizinho, registros }).filter((a) => !antes.has(a.chave));
        if (novosLa.some((a) => a.forca === 'obrigatoria')) continue;
        mensagens.push(...novosLa.map((a) => `${a.mensagem} (em ${vizinho})`));
      }
      if (mensagens.length === 0) limpas++;
      candidatas.push({
        registroId: alvo.id, deData: alvo.data, data: d, preferenciasNovas: mensagens,
        distancia: Math.abs(diferencaDias(alvo.data, d)), confirmado: alvo.status === 'confirmado',
      });
    }
  }
  return candidatas
    .sort((a, b) => a.preferenciasNovas.length - b.preferenciasNovas.length || Number(a.confirmado) - Number(b.confirmado)
      || a.distancia - b.distancia || a.data.localeCompare(b.data))
    .slice(0, maximo)
    .map(({ registroId, deData, data, preferenciasNovas }) => ({ registroId, deData, data, preferenciasNovas }));
}

/** "a Sessão da Direção" (título que começa com "Sessão"), senão o título entre aspas. */
export function nomeDoRegistro(titulo: string | undefined): string {
  const t = titulo?.trim();
  if (!t) return 'o registro';
  return /^sess[ãa]o\b/i.test(t) ? `a ${t}` : `"${t}"`;
}
