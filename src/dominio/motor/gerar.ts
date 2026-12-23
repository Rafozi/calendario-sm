import { dataAnual, deISO, diaDaSemana, diasNoMes, diferencaDias, formatarDataCurta, paraISO, somarDias } from '../datas';
import type { DataISO, Registro } from '../tipos';
import { NOMES_DIAS, NOMES_MESES_MIN, anoDe, conta, diaEvitado, fmt, nEsimoDiaSemana, nomeTipo, sessoesNoDia } from './contexto';
import { eventosRegionaisPorDia } from './modelos/dia';
import { periodos } from './modelos/frequencia';
import type {
  Alerta, ContextoAno, ParamsCondicaoLivre, ParamsDataFixaAnual, ParamsFrequenciaMinima, ParamsIntervalo, ParamsJanelaPrimeira,
  ParamsDiaSemana, ParamsOrdemPrimeiras, ParamsProximidadeAlvo, ParamsRecorrenciaMensal, Premissa,
} from './tipos';
import { alertaPremissaComDefeito, compararAlertas, validar, validarTudo } from './validar';

export interface Sugestao {
  tipoId: string; data: DataISO; hora: string | null; titulo: string;
  chaveGeracao: string; premissaId: string; motivo: string;
  /** confirmado: data certa por premissa obrigatória (Escala, Escala Anual, Transmissão); pendente: o resto */
  status: 'pendente' | 'confirmado';
}
/**
 * Registro que já existe e muda de tipo no lugar de nascer uma sugestão nova: a Sessão de Escala registrada no sábado
 * da Transmissão vira a Transmissão da Assistência (decisão do dono, auditoria 6). Um dia, uma sessão.
 */
export interface Conversao {
  registroId: string; data: DataISO; tipoAnteriorId: string; novoTipoId: string;
  titulo: string; status: 'pendente' | 'confirmado';
  /**
   * Chave de geração depois da conversão. A Escala que o Gerar criou passa a ter a chave da Transmissão do mês (é o
   * registro que o Gerar teria criado); a Escala lançada à mão continua sem chave (continua sendo um registro manual).
   */
  chaveGeracao: string | null;
  premissaId: string; motivo: string;
}
export interface ResultadoGeracao {
  /** sugestões novas, para gravar (confirmadas ou pendentes, conforme `status`) */
  sugestoes: Sugestao[];
  /** registros existentes que mudam de tipo (aplicar antes de gravar as sugestões) */
  conversoes: Conversao[];
  /** conferência final: `validar` do ano com as sugestões */
  alertas: Alerta[];
  /** ocorrências que o motor não conseguiu sugerir */
  naoSugeridas: Alerta[];
  /**
   * Frases prontas para mostrar ao editor sobre o que o Gerar decidiu não fazer (ex.: a Instrutiva de dezembro que
   * ficaria perto demais da primeira do ano seguinte já gerado). Lista vazia quando não há nada a dizer.
   */
  avisos: string[];
}

const MAX_OCORRENCIAS = 60;
/**
 * Peso de cada ressalva de preferência, para desempatar datas com o mesmo número de ressalvas: sair da janela
 * preferida da primeira do ano pesa menos que errar o intervalo, que pesa menos que errar o dia da semana ou ocupar
 * um dia que deveria estar livre (ex.: a Direção prefere uma sexta a 63 dias da anterior a uma quarta a 75 dias).
 */
const PESO_RESSALVA: Record<string, number> = {
  janela_primeira: 1, ordem_primeiras: 1, intervalo: 2, excecao_limitada: 2, frequencia_minima: 2,
  dia_semana: 3, condicao_livre: 3,
};
/** Peso de cada alerta obrigatório ou ressalva: os de PESO_RESSALVA e, o mais pesado, duas sessões no mesmo dia. */
const PESO: Record<string, number> = { ...PESO_RESSALVA, uma_sessao_por_dia: 3, evento_regional: 3 };

/**
 * Custo de uma data candidata. Compara-se campo a campo, na ordem de `ORDEM_DO_CUSTO`; menor é melhor.
 * - obrig: alertas obrigatórios novos (fora "nenhum fim de semana livre no mês"), mais os intervalos obrigatórios que
 *   ficariam quebrados no caminho até o registro que já existe à frente, mais 1 se o tipo seguinte da ordem das
 *   primeiras ficaria sem data;
 * - pesoObrig: o peso desses alertas (errar o dia da semana pesa mais que o intervalo, que pesa mais que a janela);
 * - colados: intervalos curtos demais no caminho até o registro à frente (o dono prefere o longo ao colado);
 * - fds: vezes em que um mês fica sem fim de semana livre. Vem depois dos intervalos quebrados: quando só dá para
 *   respeitar o intervalo ocupando o último fim de semana livre do mês, o intervalo ganha e a data é sugerida mesmo
 *   assim (decisão do dono, auditoria 6); fica pendente e o alerta do fim de semana aparece. Mas vem antes do tamanho
 *   do excesso: se o intervalo quebra de qualquer jeito, não se gasta o fim de semana livre só para quebrar menos;
 * - excesso: dias além do intervalo máximo obrigatório, aqui e no caminho;
 * - fora: a data está fora da janela da ocorrência (só entra na disputa quando nenhuma data da janela sai limpa);
 * - ressalvas, peso, desejaveis: alertas de preferência novos, o peso deles e premissas desejáveis contrariadas.
 */
interface Custo {
  obrig: number; pesoObrig: number; colados: number; fds: number; excesso: number; fora: number;
  ressalvas: number; peso: number; desejaveis: number;
}
const ORDEM_DO_CUSTO: (keyof Custo)[] = ['obrig', 'pesoObrig', 'colados', 'fds', 'excesso', 'fora', 'ressalvas', 'peso', 'desejaveis'];
const CUSTO_ZERO: Custo = { obrig: 0, pesoObrig: 0, fora: 0, colados: 0, excesso: 0, fds: 0, ressalvas: 0, peso: 0, desejaveis: 0 };
function compararCusto(a: Custo, b: Custo): number {
  for (const k of ORDEM_DO_CUSTO) if (a[k] !== b[k]) return a[k] - b[k];
  return 0;
}
/** O que ainda vai dar errado no caminho de uma data até o registro que já existe à frente (ver `caminhoAte`). */
interface Adiante { quebrados: number; colados: number; excesso: number; fds: number }
const ADIANTE_ZERO: Adiante = { quebrados: 0, colados: 0, excesso: 0, fds: 0 };
interface Escolha {
  data: DataISO; ressalvas: Alerta[];
  /** alertas obrigatórios novos da data; `duros`: quantos deles não são "nenhum fim de semana livre no mês" */
  obrigatorios: Alerta[]; duros: number;
  custo: Custo;
}
interface OpcoesMelhor {
  oculto?: (r: Registro) => boolean;
  adiante?: (data: DataISO) => Adiante;
  excesso?: (data: DataISO) => number;
  semLugar?: SemLugar;
  fora?: boolean;
  /** para na primeira data sem alerta obrigatório (só interessa saber se existe uma) */
  bastaSemObrigatorio?: boolean;
}

const MODELOS_FIXOS = new Set(['recorrencia_mensal', 'data_fixa_anual', 'proximidade_alvo']);
const MODELOS_FLEXIVEIS = new Set(['intervalo', 'janela_primeira', 'frequencia_minima']);
/** Modelos que falam da primeira do ano: os alertas deles são da ocorrência que for a primeira, seja ela qual for. */
const MODELOS_DA_PRIMEIRA = new Set(['janela_primeira', 'ordem_primeiras']);
/**
 * Para uma data da primeira do ano de um tipo: 1 se o tipo seguinte da ordem das primeiras ficaria sem data, 0 se cabe.
 * `jaExiste`: a data é de um registro que já está no ano (não precisa ser simulado).
 */
type SemLugar = (data: DataISO, jaExiste?: boolean) => number;

/**
 * Chaves de geração já gravadas no banco, inclusive de registros descartados: nada com essas chaves é sugerido
 * de novo. Com a data de cada chave (Map), um descartado continua marcando o lugar da sua ocorrência: descartar
 * a última Direção do ano não faz o Gerar sugerir outra na mesma data com a chave seguinte.
 */
export type ChavesGeracao = ReadonlySet<string> | ReadonlyMap<string, DataISO>;

/** O que basta saber de um registro descartado: o tipo e o dia. Um `Registro` inteiro serve. */
export type Descartado = Pick<Registro, 'tipo_id' | 'data'>;
export interface OpcoesGerar {
  /**
   * Registros descartados (do Gerar ou lançados à mão). Descartar é definitivo no ano: o Gerar não sugere de novo o
   * mesmo tipo no dia de um descartado do ano. Só os do ano de `ctx.ano` contam; os outros são ignorados.
   *
   * Opcional. Sem esta lista, o Gerar já tira do Map de `chavesExistentes` (chave → data) os descartados que ele mesmo
   * criou: chave gravada que não está em `ctx.registros` é de um descartado, e o tipo é o começo da chave. A lista
   * serve para o que o Map não mostra: descartado sem chave (lançado à mão) ou que mudou de tipo depois de gerado.
   */
  descartados?: readonly Descartado[];
}

/** "Gerar ano" (spec §6.3). */
export function gerar(ctx: ContextoAno, chavesExistentes: ChavesGeracao = new Set(), opcoes: OpcoesGerar = {}): ResultadoGeracao {
  const g = new Gerador(ctx, chavesExistentes, opcoes.descartados ?? []);
  g.fixos();
  g.flexiveis();
  return {
    sugestoes: g.sugestoes,
    conversoes: g.conversoes,
    alertas: validar({ ...ctx, registros: g.registros }),
    naoSugeridas: g.naoSugeridas,
    avisos: g.avisos,
  };
}

/** Os registros como ficam depois das conversões (o mesmo que `aplicarConversoes` de src/dados grava no banco). */
export function aplicarConversoes(registros: Registro[], conversoes: Conversao[]): Registro[] {
  if (conversoes.length === 0) return registros;
  const porId = new Map(conversoes.map((c) => [c.registroId, c]));
  return registros.map((r) => {
    const c = porId.get(r.id);
    if (!c) return r;
    // a Escala gerada vira o registro que o Gerar criaria (chave do mês e motivo); a manual continua manual, sem chave
    return { ...r, tipo_id: c.novoTipoId, titulo: c.titulo, status: c.status,
      ...(c.chaveGeracao ? { chave_geracao: c.chaveGeracao, descricao: c.motivo } : {}) };
  });
}

class Gerador {
  registros: Registro[];
  sugestoes: Sugestao[] = [];
  conversoes: Conversao[] = [];
  naoSugeridas: Alerta[] = [];
  avisos: string[] = [];
  private ativas: Premissa[];
  private inicio: DataISO;
  private fim: DataISO;
  private ctx: ContextoAno;
  private chaves: ChavesGeracao;
  private modeloDaPremissa: Map<string, string>;
  /** premissas "um dia, uma sessão": a geral e as de "dia livre: o próprio dia" */
  private premissasDiaOcupado: Set<string>;
  /** premissas "pelo menos N fins de semana livres no período" */
  private premissasFimDeSemanaLivre: Set<string>;
  /** `tipo|data` dos descartados do ano: o Gerar não sugere o mesmo tipo nesse dia de novo */
  private descartadas = new Set<string>();
  /**
   * Dias com evento regional, quando a premissa "evento regional no mesmo dia" está ligada e é obrigatória: o tipo que
   * muda de dia não conta com eles no caminho (ver `diaPossivel`). Na escolha da data quem pesa é o alerta da premissa.
   */
  private diasRegionais: ReadonlySet<DataISO> = new Set();

  constructor(ctx: ContextoAno, chaves: ChavesGeracao, descartados: readonly Descartado[] = []) {
    this.ctx = ctx;
    this.chaves = chaves;
    this.modeloDaPremissa = new Map(ctx.premissas.map((p) => [p.id, p.modelo]));
    this.premissasDiaOcupado = new Set(ctx.premissas.filter((p) => p.modelo === 'uma_sessao_por_dia'
      || (p.modelo === 'condicao_livre' && (p.parametros as unknown as ParamsCondicaoLivre)?.exige === 'proprio_dia')).map((p) => p.id));
    this.premissasFimDeSemanaLivre = new Set(ctx.premissas.filter((p) => p.modelo === 'frequencia_minima'
      && (p.parametros as unknown as ParamsFrequenciaMinima)?.alvo === 'fim_de_semana_livre').map((p) => p.id));
    this.registros = [...ctx.registros];
    const tipos = new Set(ctx.tipos.map((t) => t.id));
    const ativas = ctx.premissas.filter((p) => p.ativa).sort((a, b) => a.ordem - b.ordem);
    // premissa de um tipo que não existe mais: não gera nada (o banco recusaria o registro), só avisa
    this.ativas = ativas.filter((p) => p.tipo_alvo_id === null || tipos.has(p.tipo_alvo_id));
    for (const p of ativas) if (!this.ativas.includes(p)) this.comDefeito(p);
    if (this.ativas.some((p) => p.modelo === 'evento_regional' && p.forca === 'obrigatoria')) {
      this.diasRegionais = new Set(eventosRegionaisPorDia(ctx).keys());
    }
    this.inicio = paraISO(ctx.ano, 1, 1);
    this.fim = paraISO(ctx.ano, 12, 31);
    const doAno = (d: DataISO) => d >= this.inicio && d <= this.fim;
    for (const d of descartados) if (doAno(d.data)) this.descartadas.add(`${d.tipo_id}|${d.data}`);
    // chave já gravada cujo registro não está entre os que contam: é de um descartado, e a data dele fica vedada
    if (chaves instanceof Map) {
      const vivas = new Set(ctx.registros.filter((r) => r.chave_geracao && conta(r)).map((r) => r.chave_geracao));
      for (const [chave, data] of chaves as ReadonlyMap<string, DataISO>) {
        const tipoId = chave.split(':')[0];
        if (!vivas.has(chave) && tipos.has(tipoId) && doAno(data)) this.descartadas.add(`${tipoId}|${data}`);
      }
    }
  }

  private existe(chave: string) {
    return this.chaves.has(chave) || this.registros.some((r) => r.chave_geracao === chave);
  }

  /** Data da ocorrência de uma chave já gravada (mesmo descartada), quando se sabe. */
  private dataDaChave(chave: string): DataISO | undefined {
    const r = this.registros.find((x) => x.chave_geracao === chave);
    if (r) return r.data;
    return this.chaves instanceof Map ? this.chaves.get(chave) : undefined;
  }

  /**
   * Dia em que o Gerar não cria sessão do tipo, nem como "menos ruim": os dias evitados (01/01, 25/12 e 31/12, para
   * todos os tipos menos a Escala Anual, que tem data fixa e não passa por aqui) e o dia de um descartado do mesmo
   * tipo no ano. Registro lançado à mão nesses dias continua valendo, sem alerta por isso.
   */
  private semSugestao(tipoId: string | null, data: DataISO): boolean {
    return diaEvitado(data) || this.descartadas.has(`${tipoId}|${data}`);
  }

  private temNoDia(data: DataISO, tipos: Set<string | null>) {
    return this.registros.some((r) => r.data === data && conta(r) && tipos.has(r.tipo_id));
  }

  private adicionar(sug: Omit<Sugestao, 'status'> & { status?: Sugestao['status'] }) {
    const s: Sugestao = { ...sug, status: sug.status ?? 'pendente' };
    this.sugestoes.push(s);
    this.registros.push({
      id: `sug:${s.chaveGeracao}`, tipo_id: s.tipoId, data: s.data, hora: s.hora, titulo: s.titulo,
      descricao: s.motivo, status: s.status, origem: 'motor', chave_geracao: s.chaveGeracao, atualizado_em: '',
    });
  }

  private ctxAtual(): ContextoAno { return { ...this.ctx, registros: this.registros }; }

  // ---------- 1. fixos e derivados ----------
  fixos() {
    const convertidas = new Map<string, Set<DataISO>>(); // tipo de origem → datas que viram outro tipo
    // datas fixas primeiro: a Transmissão (proximidade) precisa saber quais dias já estão ocupados
    for (const p of this.ativas.filter((x) => x.modelo === 'data_fixa_anual')) this.seguro(p, () => this.dataFixa(p));
    for (const p of this.ativas.filter((x) => x.modelo === 'proximidade_alvo')) this.seguro(p, () => this.proximidade(p, convertidas));
    for (const p of this.ativas.filter((x) => x.modelo === 'recorrencia_mensal')) this.seguro(p, () => this.recorrencia(p, convertidas));
  }

  /** Uma premissa com parâmetros malformados não derruba o "Gerar": vira um aviso e as outras seguem. */
  private seguro(p: Premissa, passo: () => void) {
    try { passo(); } catch { this.comDefeito(p); }
  }

  private comDefeito(p: Premissa) {
    if (!this.naoSugeridas.some((a) => a.premissaId === p.id && a.chave.endsWith(':defeito'))) {
      this.naoSugeridas.push(alertaPremissaComDefeito(p));
    }
  }

  private datasDaRecorrencia(tipoId: string | null): { data: DataISO; diaSemana: number }[] {
    return this.ativas
      .filter((p) => p.modelo === 'recorrencia_mensal' && p.tipo_alvo_id === tipoId)
      .flatMap((p) => {
        const pr = p.parametros as unknown as ParamsRecorrenciaMensal;
        return (pr.meses ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).flatMap((mes) => pr.ocorrencias
          .map((n) => nEsimoDiaSemana(this.ctx.ano, mes, pr.diaSemana, n))
          .filter((d): d is DataISO => d !== null)
          .map((data) => ({ data, diaSemana: pr.diaSemana })));
      });
  }

  /** Premissa obrigatória "Dia livre: o próprio dia" do tipo: sessão nenhuma pode ocupar o dia. */
  private exigeProprioDiaLivre(tipoId: string | null): boolean {
    return this.ativas.some((p) => p.modelo === 'condicao_livre' && p.forca === 'obrigatoria' && p.tipo_alvo_id === tipoId
      && (p.parametros as unknown as ParamsCondicaoLivre).exige === 'proprio_dia');
  }

  private proximidade(p: Premissa, convertidas: Map<string, Set<DataISO>>) {
    const pr = p.parametros as unknown as ParamsProximidadeAlvo;
    const nome = nomeTipo(this.ctx, p.tipo_alvo_id);
    const origem = this.datasDaRecorrencia(pr.tipoOrigemId);
    const diaSemanaOrigem = origem[0]?.diaSemana ?? 6;
    const conv = convertidas.get(pr.tipoOrigemId) ?? new Set<DataISO>();
    convertidas.set(pr.tipoOrigemId, conv);
    // com a premissa "Dia livre: o próprio dia", a Transmissão não cai num dia que já tem outra sessão
    // (ex.: Escala Anual); a Escala que ela substituiria não conta
    const exigeLivre = this.exigeProprioDiaLivre(p.tipo_alvo_id);
    // Dia evitado (ou de uma descartada do tipo) também não serve: nem para converter a Escala daquele sábado (que por
    // ser dia evitado nem nasce), nem para uma extra. A Transmissão do mês vai para outro sábado, como extra.
    const ocupado = (d: DataISO) => this.semSugestao(p.tipo_alvo_id, d) || (exigeLivre && sessoesNoDia(this.ctxAtual(), d)
      .some((r) => r.tipo_id !== pr.tipoOrigemId && r.tipo_id !== p.tipo_alvo_id));
    const nomeOri = nomeTipo(this.ctx, pr.tipoOrigemId);
    const datasOrigem = new Set(origem.map((o) => o.data));
    // a Transmissão que cai num dia de Escala leva os dois nomes; a extra, em outro sábado, só o dela (pedido do dono, 23/12/2026)
    const nomeNaEscala = `${nomeOri} com ${nome}`;
    for (const mes of pr.meses) {
      const inicioMes = paraISO(this.ctx.ano, mes, 1);
      const fimMes = paraISO(this.ctx.ano, mes, diasNoMes(this.ctx.ano, mes));
      const de = paraISO(this.ctx.ano, mes, Math.max(1, pr.dia - pr.tolerancia));
      const ate = paraISO(this.ctx.ano, mes, Math.min(diasNoMes(this.ctx.ano, mes), pr.dia + pr.tolerancia));
      const naJanela = origem.map((o) => o.data).filter((d) => d >= de && d <= ate && !ocupado(d));
      let data: DataISO | undefined = naJanela[0];
      let motivo = `${nome}: a ${nomeOri} de ${fmt(data ?? de)} está a até ${pr.tolerancia} dias do dia ${pr.dia}.`;
      if (!data) {
        const perto = (a: DataISO, b: DataISO) => Math.abs(diaDoMes(a) - pr.dia) - Math.abs(diaDoMes(b) - pr.dia);
        const livres = (d: DataISO) => diaDaSemana(d) === diaSemanaOrigem && !ocupado(d);
        data = diasEntre(de, ate).filter(livres).sort(perto)[0];
        motivo = `${nome} extra: nenhuma ${nomeOri} a até ${pr.tolerancia} dias do dia ${pr.dia} em ${NOMES_MESES_MIN[mes - 1]}.`;
        if (!data) {
          // a janela inteira está ocupada: o dia livre mais perto no mês; no empate, converte uma Escala
          data = diasEntre(inicioMes, fimMes).filter(livres)
            .sort((a, b) => perto(a, b) || Number(datasOrigem.has(b)) - Number(datasOrigem.has(a)) || a.localeCompare(b))[0];
          if (data) {
            motivo = datasOrigem.has(data)
              ? `${nome}: o dia ${pr.dia} já tem outra sessão, então a ${nomeOri} de ${fmt(data)} vira ${nome}.`
              : `${nome} extra: o dia ${pr.dia} já tem outra sessão, então fica para ${fmt(data)}.`;
          }
        }
        if (data && datasOrigem.has(data)) naJanela.push(data);
      }
      const chave = `${p.tipo_alvo_id}:${this.ctx.ano}-${String(mes).padStart(2, '0')}`;
      // a Transmissão do mês já existe (em qualquer dia): nada a fazer. A Escala do 3º sábado só deixa de ser gerada se
      // a Transmissão estiver nele (ela é aceita no lugar); com a Transmissão em outro dia, a Escala sai normalmente.
      const jaTem = this.registros.some((r) => r.tipo_id === p.tipo_alvo_id && conta(r) && r.data >= inicioMes && r.data <= fimMes);
      if (jaTem) continue;
      naJanela.forEach((d) => conv.add(d));
      if (this.existe(chave)) continue;
      if (!data) continue;
      // Transmissão é obrigatória: nasce confirmada, convertida de uma Escala ou extra (decisão do núcleo, 20/12/2026)
      const status = p.forca === 'obrigatoria' ? 'confirmado' : 'pendente';
      // o sábado já tem uma Sessão de Escala registrada (gerada antes ou lançada à mão): ela vira a Transmissão, em vez
      // de nascer uma segunda sessão no dia (decisão do dono, auditoria 6)
      const diaEscolhido = data;
      // Mais de uma no dia (entrada já irregular): a escolha não depende da ordem em que os registros chegam. Primeiro a
      // que o Gerar criou (fica com a chave do mês), depois a manual confirmada, e a manual pendente só por último (é a
      // que o editor ainda não decidiu); no empate, o menor id. A que sobra continua no dia e o Gerar avisa.
      const escalas = this.registros.filter((r) => r.data === diaEscolhido && conta(r) && r.tipo_id === pr.tipoOrigemId)
        .sort((a, b) => Number(!a.chave_geracao) - Number(!b.chave_geracao)
          || Number(a.status !== 'confirmado') - Number(b.status !== 'confirmado') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const escala = escalas[0];
      if (escala) {
        if (escalas.length > 1) {
          this.avisos.push(`Em ${fmt(data)} havia ${escalas.length} registros de ${nomeOri}: um virou ${nome} e `
            + `${escalas.length === 2 ? 'o outro continua' : 'os outros continuam'} no dia. Exclua o que sobrou.`);
        }
        const chaveNova = escala.chave_geracao ? chave : null;
        this.conversoes.push({
          registroId: escala.id, data, tipoAnteriorId: escala.tipo_id, novoTipoId: p.tipo_alvo_id!, titulo: nomeNaEscala, status,
          chaveGeracao: chaveNova, premissaId: p.id,
          motivo: `${nome}: a ${nomeOri} já registrada em ${fmt(data)} vira ${nome} (um dia, uma sessão).`,
        });
        this.registros = aplicarConversoes(this.registros, this.conversoes.slice(-1));
        continue;
      }
      this.adicionar({ tipoId: p.tipo_alvo_id!, data, hora: null, titulo: datasOrigem.has(data) ? nomeNaEscala : nome,
        chaveGeracao: chave, premissaId: p.id, motivo, status });
    }
  }

  private dataFixa(p: Premissa) {
    const pr = p.parametros as unknown as ParamsDataFixaAnual;
    for (const { dia, mes, nome } of pr.datas) {
      const data = dataAnual(this.ctx.ano, mes, dia); // 29/02 vira 28/02 em ano não bissexto
      const chave = `${p.tipo_alvo_id}:${data}`;
      if (this.existe(chave) || this.temNoDia(data, new Set([p.tipo_alvo_id]))) continue;
      this.adicionar({ tipoId: p.tipo_alvo_id!, data, hora: null, titulo: nome, chaveGeracao: chave, premissaId: p.id,
        motivo: `${nomeTipo(this.ctx, p.tipo_alvo_id)} de data fixa: ${nome}.`,
        status: p.forca === 'obrigatoria' ? 'confirmado' : 'pendente' });
    }
  }

  private recorrencia(p: Premissa, convertidas: Map<string, Set<DataISO>>) {
    const pr = p.parametros as unknown as ParamsRecorrenciaMensal;
    if (pr.apenasReservar) { this.reservas(p, pr); return; }
    const nome = nomeTipo(this.ctx, p.tipo_alvo_id);
    const aceitos = new Set([p.tipo_alvo_id, ...(pr.tiposAceitos ?? [])]);
    const conv = convertidas.get(p.tipo_alvo_id!) ?? new Set<DataISO>();
    for (const mes of pr.meses ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      for (const n of pr.ocorrencias) {
        const data = nEsimoDiaSemana(this.ctx.ano, mes, pr.diaSemana, n);
        if (!data || conv.has(data)) continue;
        const chave = `${p.tipo_alvo_id}:${data}`;
        if (this.existe(chave) || this.temNoDia(data, aceitos)) continue;
        if (this.semSugestao(p.tipo_alvo_id, data)) {
          // 1º sábado em 01/01 (2028, 2033, 2039...): a Escala não nasce, e o Gerar diz (decisão do dono, auditoria 8)
          if (diaEvitado(data)) {
            this.avisos.push(`A ${nome} de ${fmt(data)}/${this.ctx.ano} não foi criada porque cai em dia evitado `
              + '(01/01, 25/12 e 31/12). Se quiser, crie à mão.');
          }
          continue;
        }
        this.adicionar({
          tipoId: p.tipo_alvo_id!, data, hora: null, chaveGeracao: chave, premissaId: p.id,
          titulo: nome,
          status: p.forca === 'obrigatoria' ? 'confirmado' : 'pendente',
          motivo: `${nome}: ${n}º ${NOMES_DIAS[pr.diaSemana]} de ${NOMES_MESES_MIN[mes - 1]}.`,
        });
      }
    }
  }

  /**
   * Reservas (Sessão de Casal no 5º sábado). Com "Frequência mínima" de 1 por período (Casal: 1 por semestre), as datas
   * são agrupadas pelo período: se o período só tem uma data possível, ela nasce confirmada; se tem várias, todas ficam
   * pendentes para o editor escolher; se já há uma confirmada no período, nada é reservado. Dia com outra sessão
   * (ex.: Escala Anual num 5º sábado) não é reservado.
   */
  private reservas(p: Premissa, pr: ParamsRecorrenciaMensal) {
    const nome = nomeTipo(this.ctx, p.tipo_alvo_id);
    const freq = this.ativas.find((x) => x.modelo === 'frequencia_minima' && x.tipo_alvo_id === p.tipo_alvo_id
      && (x.parametros as unknown as ParamsFrequenciaMinima).quantidade === 1);
    const grupos = freq
      ? periodos(this.ctx.ano, (freq.parametros as unknown as ParamsFrequenciaMinima).periodo).map((x) => x.meses)
      : (pr.meses ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).map((m) => [m]);
    const mesesValidos = new Set(pr.meses ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    for (const meses of grupos) {
      const datas = meses.filter((m) => mesesValidos.has(m)).flatMap((mes) => pr.ocorrencias.map((n) => ({ mes, n,
        data: nEsimoDiaSemana(this.ctx.ano, mes, pr.diaSemana, n) })))
        .filter((x): x is { mes: number; n: number; data: DataISO } => x.data !== null)
        .filter((x) => !sessoesNoDia(this.ctxAtual(), x.data).some((r) => r.tipo_id !== p.tipo_alvo_id))
        // 5º sábado em 31/12 (2033, 2039, 2044...): não é reservado; as outras datas do semestre continuam valendo
        .filter((x) => !diaEvitado(x.data));
      const doPeriodo = (r: Registro) => r.tipo_id === p.tipo_alvo_id && meses.includes(Number(r.data.slice(5, 7)))
        && r.data.startsWith(`${this.ctx.ano}-`);
      if (freq && this.registros.some((r) => doPeriodo(r) && r.status === 'confirmado')) continue;
      const unica = freq !== undefined && datas.length === 1;
      for (const { mes, n, data } of datas) {
        const chave = `${p.tipo_alvo_id}:${data}`;
        if (this.existe(chave) || this.temNoDia(data, new Set([p.tipo_alvo_id])) || this.semSugestao(p.tipo_alvo_id, data)) continue;
        this.adicionar({
          tipoId: p.tipo_alvo_id!, data, hora: null, chaveGeracao: chave, premissaId: p.id,
          titulo: unica ? nome : `${nome} (reserva)`,
          status: unica ? 'confirmado' : 'pendente',
          motivo: unica
            ? `${nome}: ${n}º ${NOMES_DIAS[pr.diaSemana]} de ${NOMES_MESES_MIN[mes - 1]}, a única data possível no período.`
            : `${nome}: ${n}º ${NOMES_DIAS[pr.diaSemana]} de ${NOMES_MESES_MIN[mes - 1]} (data reservada; escolha uma por período).`,
        });
      }
    }
  }

  // ---------- 2. flexíveis ----------
  flexiveis() {
    let ordem: string[];
    try { ordem = this.ordemFlexiveis(); } catch {
      this.ativas.filter((p) => p.modelo === 'ordem_primeiras').forEach((p) => this.comDefeito(p));
      ordem = [...new Set(this.ativas.filter((p) => p.tipo_alvo_id && MODELOS_FLEXIVEIS.has(p.modelo)).map((p) => p.tipo_alvo_id!))];
    }
    for (const tipoId of ordem) {
      const doTipo = this.ativas.filter((p) => p.tipo_alvo_id === tipoId);
      const driver = doTipo.find((p) => MODELOS_FLEXIVEIS.has(p.modelo)) ?? doTipo[0];
      this.seguro(driver, () => {
        if (doTipo.some((p) => p.modelo === 'intervalo')) this.porIntervalo(tipoId, doTipo);
        else this.porFrequencia(tipoId, doTipo);
      });
    }
  }

  private ordemFlexiveis(): string[] {
    const fixos = new Set(this.ativas.filter((p) => MODELOS_FIXOS.has(p.modelo)).map((p) => p.tipo_alvo_id));
    const flex = new Set(this.ativas
      .filter((p) => p.tipo_alvo_id && MODELOS_FLEXIVEIS.has(p.modelo) && !fixos.has(p.tipo_alvo_id))
      .map((p) => p.tipo_alvo_id!));
    const ordem: string[] = [];
    const sequencias = this.ativas.filter((p) => p.modelo === 'ordem_primeiras')
      .sort((a, b) => (a.forca === b.forca ? a.ordem - b.ordem : a.forca === 'obrigatoria' ? -1 : 1));
    for (const s of sequencias) {
      for (const t of (s.parametros as unknown as ParamsOrdemPrimeiras).sequencia) {
        if (flex.has(t) && !ordem.includes(t)) ordem.push(t);
      }
    }
    for (const t of flex) if (!ordem.includes(t)) ordem.push(t);
    return ordem;
  }

  private porIntervalo(tipoId: string, doTipo: Premissa[]) {
    const premissasIntervalo = doTipo.filter((p) => p.modelo === 'intervalo');
    const intervalos = premissasIntervalo.map((p) => p.parametros as unknown as ParamsIntervalo);
    // janela das ocorrências seguintes: a mais larga entre todas as premissas de intervalo (o melhor() prefere as datas
    // que atendem as de preferência). Intervalo só com mínimo ("pelo menos 60 dias"): a janela vai até 20 dias depois.
    const minimo = Math.min(...intervalos.map((i) => i.minimo ?? 1));
    const maximo = Math.max(...intervalos.map((i) => i.maximo ?? (i.minimo != null ? i.minimo + 20 : 90)));
    // limite rígido para a primeira do ano: só os intervalos obrigatórios. Um intervalo de preferência ou desejável
    // nunca pode deixar o ano sem nenhuma ocorrência (ex.: Direção de 75 a 105 dias depois de uma em 29/12).
    const obrigatorios = premissasIntervalo.filter((p) => p.forca === 'obrigatoria')
      .map((p) => p.parametros as unknown as ParamsIntervalo);
    const minimoObrigatorio = Math.max(1, ...obrigatorios.map((i) => i.minimo ?? 1));
    // alcance de uma ocorrência: o maior intervalo obrigatório. Sem intervalo obrigatório (Quadro, Direção), o mais largo,
    // porque sem nenhum teto um registro manual no meio do ano viraria "a primeira" e o começo do ano ficaria vazio.
    const maximosObrigatorios = obrigatorios.filter((i) => i.maximo != null).map((i) => i.maximo!);
    const temMaximoObrigatorio = maximosObrigatorios.length > 0;
    const alcance = temMaximoObrigatorio ? Math.max(...maximosObrigatorios) : maximo;
    const janelaObrig = doTipo.find((p) => p.modelo === 'janela_primeira' && p.forca === 'obrigatoria');
    const driver = doTipo.find((p) => p.modelo === 'intervalo')!;
    const nome = nomeTipo(this.ctx, tipoId);
    const ativosDoTipo = () => this.registros.filter((r) => r.tipo_id === tipoId && conta(r))
      .sort((a, b) => a.data.localeCompare(b.data));
    const caminhos = new Map<DataISO, (data: DataISO) => Adiante>(); // um cálculo por registro à frente
    const diaPossivel = this.diaPossivel(doTipo);
    // Ano seguinte já gerado: a primeira do tipo que já existe lá. Com intervalo mínimo obrigatório (Instrutiva: 60 dias),
    // o Gerar não cria neste ano uma sessão a menos que esse mínimo dela: não cria e avisa (decisão do dono, auditoria 7).
    const temMinimoObrigatorio = obrigatorios.some((i) => i.minimo != null);
    const primeiraDoAnoSeguinte = temMinimoObrigatorio ? ativosDoTipo().find((r) => r.data > this.fim) : undefined;

    let anterior: Registro | undefined = ativosDoTipo().filter((r) => r.data < this.inicio).pop();
    for (let k = 1; k <= MAX_OCORRENCIAS; k++) {
      const chave = `${tipoId}:${this.ctx.ano}:${k}`;
      let de: DataISO; let ate: DataISO; let cortadaNoFimDoAno = false;
      // sem ocorrência no ano ainda (k = 1, ou as anteriores foram descartadas): janela da primeira do ano
      const primeiraDoAno = !anterior || anterior.data < this.inicio;
      // A anterior ficou longe demais (mais que o alcance antes de 01/01: a última do ano anterior foi descartada,
      // excluída ou marcada cedo): conta como "sem anterior". Nenhuma data do ano ficaria ao alcance dela; antes todas
      // eram recusadas e o ano saía sem o tipo (auditoria 6, A1-d). A conferência final aponta o intervalo longo.
      const longe = primeiraDoAno && !!anterior && somarDias(anterior.data, alcance) < this.inicio;
      const base = longe ? undefined : anterior;
      const jp = primeiraDoAno && k === 1 ? janelaObrig?.parametros as unknown as ParamsJanelaPrimeira | undefined : undefined;
      if (primeiraDoAno) {
        de = jp ? `${this.ctx.ano}-${jp.de}` : this.inicio;
        ate = jp ? `${this.ctx.ano}-${jp.ate}` : this.fim;
        if (base) de = maiorData(de, somarDias(base.data, minimoObrigatorio));
        // janela invertida: usa a janela obrigatória inteira e deixa a conferência apontar o que não foi atendido
        if (de > ate && jp) de = `${this.ctx.ano}-${jp.de}`;
        // sem janela obrigatória, a primeira do ano fica ao alcance da anterior (intervalo máximo). Sem esse teto, um
        // registro manual no meio do ano (ex.: Instrutiva em 10/09) puxava a "primeira" para depois dele e o começo do
        // ano ficava vazio.
        if (!jp) {
          const teto = somarDias(base ? base.data : this.inicio, alcance);
          if (teto >= de) ate = menorData(ate, teto);
        }
      } else {
        de = somarDias(anterior!.data, minimo);
        const ateSemCorte = somarDias(anterior!.data, maximo);
        cortadaNoFimDoAno = ateSemCorte > this.fim;
        ate = menorData(ateSemCorte, this.fim);
      }
      if (de > this.fim) return;
      if (this.existe(chave)) {
        const r = this.registros.find((x) => x.chave_geracao === chave && conta(x));
        if (r) { anterior = r; continue; }
        // descartada: a ocorrência k continua marcando o lugar dela, e a k+1 é contada a partir dessa data
        const data = this.dataDaChave(chave);
        if (data) anterior = marcador(tipoId, data, chave);
        continue;
      }
      // ocorrência já existente (manual ou confirmada) depois da anterior: usa-a, mas só dentro da janela desta
      // ocorrência. Um registro do ano seguinte (contexto ±1) ou de meses depois (ex.: Instrutiva manual em 10/09)
      // não pode virar "a primeira do ano": isso encerrava a cadeia e o ano saía sem as outras.
      // Com janela obrigatória da primeira (Direção até 28/02), a própria janela é o limite: um registro dentro dela é a
      // primeira, por mais longe que esteja da anterior (auditoria 5: Direção manual em 12/02 e outra sugerida em 13/02).
      // Nos outros casos, só o alcance obrigatório limita; um intervalo de preferência não.
      const limite = primeiraDoAno && base && !jp ? menorData(ate, somarDias(base.data, alcance)) : ate;
      const doAno = ativosDoTipo().filter((r) => r.data >= this.inicio && r.data <= this.fim);
      const existente = doAno.find((r) => (!anterior || r.data > anterior.data) && r.data <= limite);
      if (existente) {
        // O registro que já existe só vira "a primeira do ano" se o tipo seguinte da ordem das primeiras ainda couber
        // depois dele (ex.: Quadro lançado à mão em 04/03 e a Direção tem de sair até 28/02). Se não couber e houver
        // uma data limpa antes dele, a primeira é sugerida ali e o registro passa a ser a segunda (auditoria 8).
        const antes = primeiraDoAno ? this.primeiraAntesDe(tipoId, existente, de, ate) : null;
        if (antes) {
          this.adicionar(this.sugestao(tipoId, antes, chave, driver, base));
          anterior = this.registros[this.registros.length - 1];
        } else anterior = existente;
        continue;
      }
      // a próxima já existente (manual ou confirmada) depois da janela. Na avaliação das candidatas ela fica de fora
      // (seria "longe demais" de qualquer data do começo do ano até as do meio serem sugeridas). Com intervalo máximo
      // obrigatório (Instrutiva), o caminho até ela entra na conta pelo `caminhoAte`; sem ele (Quadro, Direção), nada
      // depois da janela pesa: trocar o intervalo de preferência com a manual por outra ressalva tirava o 1º Quadro de
      // jan–fev e a Direção (que vem depois dele) ficava sem data.
      const proxima = doAno.find((r) => r.data > ate);
      const alvo = temMaximoObrigatorio ? proxima : undefined;
      if (alvo && !caminhos.has(alvo.data)) caminhos.set(alvo.data, this.caminhoAte(tipoId, doTipo, alvo.data, minimoObrigatorio, alcance));
      const opcoes: OpcoesMelhor = {
        oculto: (r) => r.tipo_id === tipoId && ((r.data > ate && r.data <= this.fim) || (longe && r.data < this.inicio)),
        adiante: alvo && caminhos.get(alvo.data),
        excesso: temMaximoObrigatorio && base ? (d) => Math.max(0, diferencaDias(base.data, d) - alcance) : undefined,
        semLugar: primeiraDoAno ? this.semLugarParaOSeguinte(tipoId) : undefined,
      };
      let escolha = this.melhor(tipoId, diasEntre(de, ate), opcoes);
      // a janela continua no ano seguinte: se aqui só sobra data com ressalva (ex.: Direção numa quarta em 30/12),
      // a próxima ocorrência fica para a geração daquele ano
      if (cortadaNoFimDoAno && (!escolha || escolha.obrigatorios.length > 0 || escolha.ressalvas.length > 0)) {
        // ...a menos que o pedaço da janela que cai no ano seguinte não tenha nenhum dia em que o tipo possa cair (ex.:
        // sobram 01/01 a 03/01 e nenhum é domingo): deixar para lá quebraria o intervalo obrigatório, então fica a
        // data deste ano, mesmo com ressalva de preferência
        const sobraLa = diasEntre(somarDias(this.fim, 1), somarDias(anterior!.data, alcance)).some(diaPossivel);
        if (!(temMaximoObrigatorio && escolha && escolha.custo.obrig === 0 && !sobraLa)) return;
      }
      // Nenhuma data da janela sai sem alerta obrigatório: em vez de desistir do tipo (o ano ficava sem ele), olha também
      // as datas vizinhas, sem chegar mais perto da anterior que o mínimo obrigatório nem passar da próxima existente,
      // e fica com a menos ruim (auditoria 6, A1).
      if (!escolha || escolha.custo.obrig > 0) {
        const deFora = primeiraDoAno ? (base ? maiorData(this.inicio, somarDias(base.data, minimoObrigatorio)) : this.inicio) : de;
        let ateFora = menorData(this.fim, somarDias(maiorData(ate, somarDias(base ? base.data : this.inicio, alcance)), alcance));
        if (proxima) ateFora = menorData(ateFora, somarDias(proxima.data, -1));
        const vizinhas = diasEntre(deFora, ateFora).filter((d) => d < de || d > ate);
        const outra = vizinhas.length > 0 ? this.melhor(tipoId, vizinhas, { ...opcoes, fora: true }) : null;
        if (outra && (!escolha || compararCusto(outra.custo, escolha.custo) < 0)) escolha = outra;
      }
      // Com um registro à frente, entre "longe demais" e "perto demais" fica o longe (decisão do dono, 20/12/2026): se
      // sugerir aqui não deixa o caminho até ele melhor do que ir direto (menos intervalos quebrados, nenhuma colada,
      // menor excesso), não sugere esta e segue a partir dele (ex.: Instrutiva de 14/11 e manual em 20/02: fica o
      // intervalo de 98 dias, e não uma a 35 dias da manual).
      if (alvo) {
        const direto = base ? penalidade(diferencaDias(base.data, alvo.data), minimoObrigatorio, alcance) : null;
        // conta de alertas obrigatórios dos dois lados; o fim de semana livre que a própria data gasta entra na conta de
        // quem sugere (os do resto do caminho não: cada passo seguinte decide o seu)
        const fdsDaData = escolha ? escolha.obrigatorios.length - escolha.duros : 0;
        // Os alertas "da primeira do ano" (janela e ordem das primeiras) entram dos dois lados, contados no ano inteiro:
        // os que o ano tem sem a data e os que tem com ela. Antes só a data pagava por eles, mesmo quando existiam dos
        // dois jeitos: com a primeira descartada e as do meio removidas, toda data perdia para "ir direto" e o ano
        // ficava com uma sessão só do tipo (auditoria 8, caso extremo do Refazer).
        const daPrimeira = escolha ? this.alertasDaPrimeira(tipoId, escolha, primeiraDoAno) : { naData: 0, sem: 0, com: 0 };
        const pula = !escolha || (direto
          ? compararCusto(
            { ...CUSTO_ZERO, obrig: direto.quebrados + daPrimeira.sem, colados: direto.colados, excesso: direto.excesso },
            { ...CUSTO_ZERO, obrig: escolha.custo.obrig - daPrimeira.naData + daPrimeira.com + fdsDaData,
              colados: escolha.custo.colados, excesso: escolha.custo.excesso }) <= 0
          : escolha.custo.colados > 0);
        if (pula) {
          if (direto && direto.quebrados > 0) {
            this.naoSugeridas.push(naoSugerida(driver, chave, `Nenhuma data para ${nome} entre `
              + `${fmt(de)} e ${fmt(ate)} cabe antes da de ${fmt(alvo.data)}: fica o intervalo longo até ela`));
          }
          anterior = alvo;
          continue;
        }
      }
      if (!escolha) {
        // nem a menos ruim existe (todos os dias possíveis já têm sessão): avisa como obrigatória, porque falta uma
        // sessão do tipo, e segue a cadeia a partir do fim desta janela, em vez de abandonar o resto do ano
        this.naoSugeridas.push(naoSugerida(driver, chave,
          `Não foi possível sugerir ${nome} entre ${fmt(de)} e ${fmt(ate)}`, 'obrigatoria'));
        anterior = marcador(tipoId, ate, chave);
        continue;
      }
      if (primeiraDoAnoSeguinte && diferencaDias(escolha.data, primeiraDoAnoSeguinte.data) < minimoObrigatorio) {
        // ainda cabe uma data mais cedo na janela, a pelo menos o mínimo da do ano seguinte e sem piorar nada? fica ela
        const cabem = diasEntre(de, menorData(ate, somarDias(primeiraDoAnoSeguinte.data, -minimoObrigatorio)));
        const outra = cabem.length > 0 ? this.melhor(tipoId, cabem, opcoes) : null;
        if (!outra || outra.custo.obrig > escolha.custo.obrig) {
          const { dia, mes, ano } = deISO(primeiraDoAnoSeguinte.data);
          this.avisos.push(`${nome} de ${NOMES_MESES_MIN[Number(escolha.data.slice(5, 7)) - 1]} não foi criada: ficaria a `
            + `${diferencaDias(escolha.data, primeiraDoAnoSeguinte.data)} dias da de `
            + `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}.`);
          // daqui para a frente toda data fica ainda mais perto da do ano seguinte: a cadeia deste ano termina aqui
          return;
        }
        escolha = outra;
      }
      const s = this.sugestao(tipoId, escolha, chave, driver, anterior);
      this.adicionar(s);
      anterior = this.registros[this.registros.length - 1];
    }
  }

  private porFrequencia(tipoId: string, doTipo: Premissa[]) {
    for (const p of doTipo.filter((x) => x.modelo === 'frequencia_minima')) {
      const pr = p.parametros as unknown as ParamsFrequenciaMinima;
      if (pr.alvo === 'fim_de_semana_livre') continue;
      periodos(this.ctx.ano, pr.periodo).forEach(({ meses }, iPeriodo) => {
        const de = paraISO(this.ctx.ano, meses[0], 1);
        const ate = paraISO(this.ctx.ano, meses[meses.length - 1], diasNoMes(this.ctx.ano, meses[meses.length - 1]));
        if (pr.excetoSe) {
          const { tipoId: tExc, naoNoSabado = [] } = pr.excetoSe;
          const excecao = this.registros.some((r) => r.tipo_id === tExc && conta(r) && r.data >= de && r.data <= ate
            && !(diaDaSemana(r.data) === 6 && naoNoSabado.includes(Math.ceil(diaDoMes(r.data) / 7))));
          if (excecao) return;
        }
        for (let i = 1; i <= pr.quantidade; i++) {
          const chave = `${tipoId}:${this.ctx.ano}:${pr.periodo}${iPeriodo + 1}:${i}`;
          const n = this.registros.filter((r) => r.tipo_id === tipoId && conta(r) && r.data >= de && r.data <= ate).length;
          if (n >= pr.quantidade || this.existe(chave)) continue;
          const escolha = this.melhor(tipoId, diasEntre(de, ate));
          if (!escolha || escolha.obrigatorios.length > 0) {
            this.naoSugeridas.push(naoSugerida(p, chave,
              `Não foi possível sugerir ${nomeTipo(this.ctx, tipoId)} entre ${fmt(de)} e ${fmt(ate)}`));
            continue;
          }
          this.adicionar(this.sugestao(tipoId, escolha, chave, p));
        }
      });
    }
  }

  /**
   * Melhor data entre as candidatas, pelo `Custo` (ver `ORDEM_DO_CUSTO`): menos alertas obrigatórios novos (contando os
   * intervalos que ficariam quebrados até o registro à frente); depois não usar o último fim de semana livre do mês;
   * depois menos alertas de preferência, as ressalvas mais leves (ver PESO), menos premissas desejáveis contrariadas;
   * por fim, a mais cedo. Uma data limpa (sem alerta obrigatório) sempre ganha de uma com alerta: o resultado só traz
   * alerta obrigatório quando nenhuma candidata escapa (a "menos ruim"). Dia que já tem outra sessão nunca é escolhido.
   *
   * `oculto`: registros que ficam de fora da avaliação. Na cadeia de intervalos, uma ocorrência manual lá na frente
   * (ex.: Instrutiva em 10/09) seria "longe demais" de qualquer data do começo do ano, até as do meio serem sugeridas.
   */
  private melhor(tipoId: string, candidatas: DataISO[], op: OpcoesMelhor = {}): Escolha | null {
    const visiveis = op.oculto ? this.registros.filter((r) => !op.oculto!(r)) : this.registros;
    const base = { ...this.ctx, registros: visiveis };
    const antes = validarTudo(base);
    const peso = (as: Alerta[]) => as.reduce((t, a) => t + (PESO[this.modeloDaPremissa.get(a.premissaId) ?? ''] ?? 2), 0);
    let melhor: Escolha | null = null;
    for (const data of candidatas) {
      if (this.semSugestao(tipoId, data)) continue;
      const teste: Registro = {
        id: '__candidata__', tipo_id: tipoId, data, hora: null, titulo: '', descricao: null,
        status: 'pendente', origem: 'motor', chave_geracao: null, atualizado_em: '',
      };
      const depois = validarTudo({ ...base, registros: [...visiveis, teste] });
      const { novos } = compararAlertas(antes, depois, teste.id);
      const obrigatorios = novos.filter((a) => a.forca === 'obrigatoria');
      // um dia, uma sessão: tipo que muda de dia nunca vai para um dia que já tem outra, nem como "menos ruim"
      if (obrigatorios.some((a) => this.premissasDiaOcupado.has(a.premissaId))) continue;
      const fds = obrigatorios.filter((a) => this.premissasFimDeSemanaLivre.has(a.premissaId));
      const duros = obrigatorios.filter((a) => !this.premissasFimDeSemanaLivre.has(a.premissaId));
      const ressalvas = novos.filter((a) => a.forca === 'preferencia');
      const adiante = op.adiante?.(data) ?? ADIANTE_ZERO;
      const semLugar = duros.length === 0 ? op.semLugar?.(data) ?? 0 : 0;
      const custo: Custo = {
        obrig: duros.length + adiante.quebrados + semLugar,
        pesoObrig: peso(duros) + 2 * adiante.quebrados + semLugar,
        fora: op.fora ? 1 : 0,
        colados: adiante.colados,
        excesso: (op.excesso?.(data) ?? 0) + adiante.excesso,
        fds: fds.length + adiante.fds,
        ressalvas: ressalvas.length, peso: peso(ressalvas),
        desejaveis: novos.length - ressalvas.length - obrigatorios.length,
      };
      if (!melhor || compararCusto(custo, melhor.custo) < 0) melhor = { data, ressalvas, obrigatorios, duros: duros.length, custo };
      if (compararCusto({ ...melhor.custo, fora: 0 }, CUSTO_ZERO) === 0) break;
      if (op.bastaSemObrigatorio && melhor.custo.obrig === 0 && melhor.custo.fds === 0) break;
    }
    return melhor;
  }

  /** Dia em que o tipo pode cair de verdade: no dia da semana obrigatório e sem outra sessão. */
  private diaPossivel(doTipo: Premissa[]): (data: DataISO) => boolean {
    // premissa com parâmetros quebrados (sem a lista de dias) não limita nada aqui: a conferência já avisa dela
    const diasObrigatorios = doTipo.filter((p) => p.modelo === 'dia_semana' && p.forca === 'obrigatoria')
      .map((p) => (p.parametros as unknown as ParamsDiaSemana).dias).filter((dias) => Array.isArray(dias));
    const ctxAtual = this.ctxAtual();
    const tipoId = doTipo[0]?.tipo_alvo_id ?? null;
    return (d) => diasObrigatorios.every((dias) => dias.includes(diaDaSemana(d))) && sessoesNoDia(ctxAtual, d).length === 0
      && !this.semSugestao(tipoId, d) && !this.diasRegionais.has(d);
  }

  /**
   * Caminho de uma data até um registro que já existe lá na frente (`alvo`), andando só por datas em que o tipo pode
   * cair de verdade: dia da semana obrigatório e dia sem outra sessão (auditoria 6, M1: antes contava passos de 63, 70
   * ou 77 dias sem ver se aqueles domingos estavam livres). Devolve o melhor caminho possível a partir da data: menos
   * intervalos fora de `minimo`–`maximo`; depois nenhum curto demais (o dono prefere o longo ao colado); depois o menor
   * excesso sobre o máximo; depois menos vezes ocupando o último fim de semana livre de um mês (o intervalo pesa mais
   * que o fim de semana livre: decisão do dono, auditoria 6).
   */
  private caminhoAte(tipoId: string, doTipo: Premissa[], alvo: DataISO, minimo: number, maximo: number): (data: DataISO) => Adiante {
    const validas = diasEntre(this.inicio, somarDias(alvo, -1)).filter(this.diaPossivel(doTipo));
    // datas que, com uma sessão do tipo, deixam um mês sem fim de semana livre
    const premissasFds = this.ativas.filter((p) => p.forca === 'obrigatoria' && this.premissasFimDeSemanaLivre.has(p.id));
    const ctxFds = { ...this.ctx, premissas: premissasFds, registros: this.registros };
    const antesFds = new Set(premissasFds.length > 0 ? validarTudo(ctxFds).map((a) => a.chave) : []);
    const memoFds = new Map<DataISO, number>();
    const usaFds = (data: DataISO): number => {
      if (premissasFds.length === 0) return 0;
      let n = memoFds.get(data);
      if (n === undefined) {
        const teste: Registro = { id: '__caminho__', tipo_id: tipoId, data, hora: null, titulo: '', descricao: null,
          status: 'pendente', origem: 'motor', chave_geracao: null, atualizado_em: '' };
        n = validarTudo({ ...ctxFds, registros: [...this.registros, teste] }).filter((a) => !antesFds.has(a.chave)).length;
        memoFds.set(data, n);
      }
      return n;
    };
    const menor = (a: Adiante, b: Adiante) => (a.quebrados - b.quebrados || a.colados - b.colados || a.excesso - b.excesso || a.fds - b.fds) < 0;
    const custo = new Map<DataISO, Adiante>();
    const apartirDe = (x: DataISO): Adiante => {
      let m: Adiante = { ...penalidade(diferencaDias(x, alvo), minimo, maximo), fds: 0 }; // direto até o alvo
      for (const y of validas) {
        if (y <= x) continue;
        const resto = custo.get(y)!; const passo = penalidade(diferencaDias(x, y), minimo, maximo);
        const total = { quebrados: passo.quebrados + resto.quebrados, colados: passo.colados + resto.colados,
          excesso: passo.excesso + resto.excesso, fds: usaFds(y) + resto.fds };
        if (menor(total, m)) m = total;
      }
      return m;
    };
    for (let i = validas.length - 1; i >= 0; i--) custo.set(validas[i], apartirDe(validas[i]));
    return (data) => custo.get(data) ?? apartirDe(data);
  }

  /**
   * Ordem das primeiras do ano (Quadro → Direção → Caráter Instrutivo): a primeira deste tipo precisa deixar lugar para
   * a do tipo seguinte, que tem de vir depois dela, dentro da janela obrigatória dele (Direção: até 28/02) e antes da
   * primeira de um tipo mais adiante na ordem que já exista (ex.: Caráter Instrutivo lançado à mão em 05/02). Devolve,
   * para cada data candidata, 1 se o tipo seguinte ficaria sem nenhuma data livre de alerta obrigatório. Sem isso o
   * Quadro saía em 17/02 e a Direção, que tem de vir depois do Quadro e antes do Caráter Instrutivo, ficava sem data:
   * o ano saía sem Direção (auditoria 6, A1-a).
   */
  private semLugarParaOSeguinte(tipoId: string): SemLugar | undefined {
    const primeira = (t: string) => this.registros.filter((r) => r.tipo_id === t && conta(r) && r.data >= this.inicio && r.data <= this.fim)
      .map((r) => r.data).sort()[0] as DataISO | undefined;
    for (const p of this.ativas.filter((x) => x.modelo === 'ordem_primeiras' && x.forca === 'obrigatoria')) {
      const seq = (p.parametros as unknown as ParamsOrdemPrimeiras).sequencia;
      const i = seq.indexOf(tipoId);
      const seguinte = seq[i + 1];
      if (i < 0 || !seguinte) continue;
      const janela = this.ativas.find((x) => x.modelo === 'janela_primeira' && x.forca === 'obrigatoria' && x.tipo_alvo_id === seguinte)
        ?.parametros as unknown as ParamsJanelaPrimeira | undefined;
      // Se o seguinte já tem a sua primeira dentro da janela dele, a conferência normal já compara as duas datas. Mas
      // um registro do seguinte fora da janela (ex.: Direção lançada à mão em 05/03, e a janela vai até 28/02) não é a
      // primeira dele: o Gerar ainda vai sugerir uma na janela, e ela precisa de lugar (auditoria 7, M1). O mesmo vale
      // para um registro deste tipo mais tarde no ano: quem chega aqui está sugerindo a primeira, antes dele.
      const doSeguinte = primeira(seguinte);
      if (doSeguinte && (!janela || (doSeguinte >= `${this.ctx.ano}-${janela.de}` && doSeguinte <= `${this.ctx.ano}-${janela.ate}`))) continue;
      const teto = seq.slice(i + 2).map(primeira).find((d) => d !== undefined);
      // sem janela obrigatória do seguinte e sem ninguém mais adiante, o seguinte cabe em qualquer data depois desta
      if (!teto && !janela) continue;
      const memo = new Map<string, number>();
      return (data, jaExiste = false) => {
        let n = memo.get(`${data}|${jaExiste}`);
        if (n !== undefined) return n;
        const de = maiorData(somarDias(data, 1), janela ? `${this.ctx.ano}-${janela.de}` : this.inicio);
        const ate = menorData(teto ? somarDias(teto, -1) : this.fim, janela ? `${this.ctx.ano}-${janela.ate}` : this.fim);
        n = 1;
        if (de <= ate) {
          if (!jaExiste) {
            this.registros.push({ id: '__primeira__', tipo_id: tipoId, data, hora: null, titulo: '', descricao: null,
              status: 'pendente', origem: 'motor', chave_geracao: null, atualizado_em: '' });
          }
          try {
            const e = this.melhor(seguinte, diasEntre(de, ate), { bastaSemObrigatorio: true,
              oculto: (r) => r.tipo_id === seguinte && r.data > ate && r.data <= this.fim });
            if (e && e.custo.obrig === 0) n = 0;
          } finally { if (!jaExiste) this.registros.pop(); }
        }
        memo.set(`${data}|${jaExiste}`, n);
        return n;
      };
    }
    return undefined;
  }

  /**
   * Um registro que já existe (`existente`) está para ser adotado como a primeira do ano do tipo. Se, com ele como
   * primeira, a ordem das primeiras não fecha (o tipo seguinte fica sem data depois dele, ou já tem a sua primeira
   * antes dele e o alerta de ordem já existe), e há antes dele uma data sem nenhum alerta obrigatório que resolve
   * isso, devolve essa data: a primeira do ano é sugerida ali e o registro passa a ser a segunda. Nos outros casos
   * devolve null e o registro é adotado, como sempre.
   */
  private primeiraAntesDe(tipoId: string, existente: Registro, de: DataISO, ate: DataISO): Escolha | null {
    const semLugar = this.semLugarParaOSeguinte(tipoId);
    const semVaga = semLugar !== undefined && semLugar(existente.data, true) > 0;
    const daPrimeira = (a: Alerta) => a.forca === 'obrigatoria' && MODELOS_DA_PRIMEIRA.has(this.modeloDaPremissa.get(a.premissaId) ?? '');
    const jaTem = semVaga ? [] : validarTudo(this.ctxAtual()).filter((a) => daPrimeira(a) && a.registrosIds.includes(existente.id));
    if (!semVaga && jaTem.length === 0) return null;
    // o alerta que já existe é com outro registro (ex.: a Direção de 07/02): a data nova tem de vir antes dele também
    const outros = new Set(jaTem.flatMap((a) => a.registrosIds).filter((id) => id !== existente.id));
    const limite = this.registros.filter((r) => outros.has(r.id)).map((r) => r.data).reduce(menorData, existente.data);
    const antes = diasEntre(de, somarDias(limite, -1));
    if (antes.length === 0) return null;
    const e = this.melhor(tipoId, antes, { semLugar,
      oculto: (r) => r.tipo_id === tipoId && r.data > ate && r.data <= this.fim });
    if (!e || e.custo.obrig > 0 || e.custo.fds > 0) return null;
    if (semVaga) return e;
    // o alerta de ordem que o registro tem hoje precisa sumir com a data nova; se não some, não adianta sugerir
    const teste: Registro = { id: '__candidata__', tipo_id: tipoId, data: e.data, hora: null, titulo: '', descricao: null,
      status: 'pendente', origem: 'motor', chave_geracao: null, atualizado_em: '' };
    const sem = validarTudo(this.ctxAtual()).filter(daPrimeira).length;
    const com = validarTudo({ ...this.ctx, registros: [...this.registros, teste] }).filter(daPrimeira).length;
    return com < sem ? e : null;
  }

  /**
   * Alertas obrigatórios "da primeira do ano" (janela e ordem das primeiras), para decidir entre sugerir uma data e ir
   * direto ao registro que já existe à frente: `naData` são os que a candidata ganhou na avaliação dela (feita sem ver
   * os registros à frente); `sem` e `com` são os do ano inteiro, sem a candidata e com ela. Quando a primeira do ano já
   * está fora da janela ou da ordem de qualquer jeito (ex.: a primeira Direção foi descartada), `sem` e `com` são
   * iguais e o alerta não pesa para lado nenhum. Só faz a conta quando ela pode mudar: na primeira do ano, ou quando a
   * candidata ganhou um alerta desses.
   */
  private alertasDaPrimeira(tipoId: string, escolha: Escolha, primeiraDoAno: boolean): { naData: number; sem: number; com: number } {
    const daPrimeira = (a: Alerta) => a.forca === 'obrigatoria' && MODELOS_DA_PRIMEIRA.has(this.modeloDaPremissa.get(a.premissaId) ?? '');
    const naData = escolha.obrigatorios.filter(daPrimeira).length;
    const temRegra = this.ativas.some((p) => p.forca === 'obrigatoria' && MODELOS_DA_PRIMEIRA.has(p.modelo));
    if (!temRegra || (naData === 0 && !primeiraDoAno)) return { naData, sem: 0, com: 0 };
    const teste: Registro = { id: '__candidata__', tipo_id: tipoId, data: escolha.data, hora: null, titulo: '', descricao: null,
      status: 'pendente', origem: 'motor', chave_geracao: null, atualizado_em: '' };
    return {
      naData,
      sem: validarTudo(this.ctxAtual()).filter(daPrimeira).length,
      com: validarTudo({ ...this.ctx, registros: [...this.registros, teste] }).filter(daPrimeira).length,
    };
  }

  private sugestao(tipoId: string, escolha: { data: DataISO; ressalvas: Alerta[]; obrigatorios?: Alerta[] }, chave: string,
    driver: Premissa, anterior?: Registro): Sugestao {
    const nome = nomeTipo(this.ctx, tipoId);
    const partes = [NOMES_DIAS[diaDaSemana(escolha.data)]];
    if (anterior && anoDe(anterior.data) >= this.ctx.ano - 1) {
      partes.push(`${diferencaDias(anterior.data, escolha.data)} dias da anterior`);
    }
    const obrigatorios = escolha.obrigatorios ?? [];
    // a "menos ruim": nenhuma data escapava de alerta obrigatório; a sugestão sai mesmo assim, dizendo qual ficou
    if (obrigatorios.length > 0) {
      partes.push(`nenhuma data sem alerta obrigatório; esta fica com: ${obrigatorios.map((a) => a.mensagem).join('; ')}`);
    }
    if (escolha.ressalvas.length > 0) partes.push(`ressalvas: ${escolha.ressalvas.map((a) => a.mensagem).join('; ')}`);
    else if (obrigatorios.length === 0) partes.push('atende todas as preferências');
    return {
      tipoId, data: escolha.data, hora: null, titulo: nome, chaveGeracao: chave, premissaId: driver.id,
      motivo: `${nome} em ${formatarDataCurta(escolha.data)}: ${partes.join(', ')}.`, status: 'pendente',
    };
  }
}

/**
 * Ocorrência que o motor não conseguiu sugerir: o alerta tem a força da premissa que pedia a ocorrência, a menos que
 * quem chama diga outra (na cadeia de intervalos, faltar uma sessão do tipo é sempre obrigatório).
 */
function naoSugerida(p: Premissa, chave: string, mensagem: string, forca: Alerta['forca'] = p.forca): Alerta {
  return { chave: `nao:${chave}`, forca, premissaId: p.id, registrosIds: [], mensagem };
}

/** Um intervalo de `dias` entre duas ocorrências: dentro de `minimo`–`maximo`, curto demais ou longo demais. */
function penalidade(dias: number, minimo: number, maximo: number): Omit<Adiante, 'fds'> {
  if (dias < minimo) return { quebrados: 1, colados: 1, excesso: 0 };
  if (dias > maximo) return { quebrados: 1, colados: 0, excesso: dias - maximo };
  return { quebrados: 0, colados: 0, excesso: 0 };
}

/** Registro de mentira só para servir de "anterior" no cálculo do intervalo. */
function marcador(tipoId: string, data: DataISO, chave: string): Registro {
  return { id: `descartado:${chave}`, tipo_id: tipoId, data, hora: null, titulo: '', descricao: null,
    status: 'descartado', origem: 'motor', chave_geracao: chave, atualizado_em: '' };
}

function diasEntre(de: DataISO, ate: DataISO): DataISO[] {
  const out: DataISO[] = [];
  for (let d = de; d <= ate; d = somarDias(d, 1)) out.push(d);
  return out;
}
const diaDoMes = (d: DataISO) => Number(d.slice(8, 10));
const maiorData = (a: DataISO, b: DataISO) => (a > b ? a : b);
const menorData = (a: DataISO, b: DataISO) => (a < b ? a : b);
