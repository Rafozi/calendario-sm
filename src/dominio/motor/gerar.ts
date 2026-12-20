import { dataAnual, diaDaSemana, diasNoMes, diferencaDias, formatarDataCurta, paraISO, somarDias } from '../datas';
import type { DataISO, Registro } from '../tipos';
import { NOMES_DIAS, NOMES_MESES_MIN, anoDe, conta, fmt, nEsimoDiaSemana, nomeTipo, sessoesNoDia } from './contexto';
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
export interface ResultadoGeracao {
  /** sugestões novas, para gravar (confirmadas ou pendentes, conforme `status`) */
  sugestoes: Sugestao[];
  /** conferência final: `validar` do ano com as sugestões */
  alertas: Alerta[];
  /** ocorrências que o motor não conseguiu sugerir */
  naoSugeridas: Alerta[];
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
const MODELOS_FIXOS = new Set(['recorrencia_mensal', 'data_fixa_anual', 'proximidade_alvo']);
const MODELOS_FLEXIVEIS = new Set(['intervalo', 'janela_primeira', 'frequencia_minima']);

/**
 * Chaves de geração já gravadas no banco, inclusive de registros descartados: nada com essas chaves é sugerido
 * de novo. Com a data de cada chave (Map), um descartado continua marcando o lugar da sua ocorrência: descartar
 * a última Direção do ano não faz o Gerar sugerir outra na mesma data com a chave seguinte.
 */
export type ChavesGeracao = ReadonlySet<string> | ReadonlyMap<string, DataISO>;

/** "Gerar ano" (spec §6.3). */
export function gerar(ctx: ContextoAno, chavesExistentes: ChavesGeracao = new Set()): ResultadoGeracao {
  const g = new Gerador(ctx, chavesExistentes);
  g.fixos();
  g.flexiveis();
  return {
    sugestoes: g.sugestoes,
    alertas: validar({ ...ctx, registros: g.registros }),
    naoSugeridas: g.naoSugeridas,
  };
}

class Gerador {
  registros: Registro[];
  sugestoes: Sugestao[] = [];
  naoSugeridas: Alerta[] = [];
  private ativas: Premissa[];
  private inicio: DataISO;
  private fim: DataISO;
  private ctx: ContextoAno;
  private chaves: ChavesGeracao;

  constructor(ctx: ContextoAno, chaves: ChavesGeracao) {
    this.ctx = ctx;
    this.chaves = chaves;
    this.registros = [...ctx.registros];
    const tipos = new Set(ctx.tipos.map((t) => t.id));
    const ativas = ctx.premissas.filter((p) => p.ativa).sort((a, b) => a.ordem - b.ordem);
    // premissa de um tipo que não existe mais: não gera nada (o banco recusaria o registro), só avisa
    this.ativas = ativas.filter((p) => p.tipo_alvo_id === null || tipos.has(p.tipo_alvo_id));
    for (const p of ativas) if (!this.ativas.includes(p)) this.comDefeito(p);
    this.inicio = paraISO(ctx.ano, 1, 1);
    this.fim = paraISO(ctx.ano, 12, 31);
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
    const ocupado = (d: DataISO) => exigeLivre && sessoesNoDia(this.ctxAtual(), d)
      .some((r) => r.tipo_id !== pr.tipoOrigemId && r.tipo_id !== p.tipo_alvo_id);
    const nomeOri = nomeTipo(this.ctx, pr.tipoOrigemId);
    const datasOrigem = new Set(origem.map((o) => o.data));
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
      naJanela.forEach((d) => conv.add(d));
      const chave = `${p.tipo_alvo_id}:${this.ctx.ano}-${String(mes).padStart(2, '0')}`;
      const jaTem = this.registros.some((r) => r.tipo_id === p.tipo_alvo_id && conta(r) && r.data >= inicioMes && r.data <= fimMes);
      if (this.existe(chave) || jaTem) continue;
      if (!data) continue;
      // Transmissão é obrigatória: nasce confirmada, convertida de uma Escala ou extra (decisão do núcleo, 20/12/2026)
      this.adicionar({ tipoId: p.tipo_alvo_id!, data, hora: null, titulo: nome, chaveGeracao: chave, premissaId: p.id, motivo,
        status: p.forca === 'obrigatoria' ? 'confirmado' : 'pendente' });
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
        .filter((x) => !sessoesNoDia(this.ctxAtual(), x.data).some((r) => r.tipo_id !== p.tipo_alvo_id));
      const doPeriodo = (r: Registro) => r.tipo_id === p.tipo_alvo_id && meses.includes(Number(r.data.slice(5, 7)))
        && r.data.startsWith(`${this.ctx.ano}-`);
      if (freq && this.registros.some((r) => doPeriodo(r) && r.status === 'confirmado')) continue;
      const unica = freq !== undefined && datas.length === 1;
      for (const { mes, n, data } of datas) {
        const chave = `${p.tipo_alvo_id}:${data}`;
        if (this.existe(chave) || this.temNoDia(data, new Set([p.tipo_alvo_id]))) continue;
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
    // que atendem as de preferência)
    const minimo = Math.min(...intervalos.map((i) => i.minimo ?? 1));
    const maximo = Math.max(...intervalos.map((i) => i.maximo ?? i.minimo ?? 90));
    // limite rígido para a primeira do ano: só os intervalos obrigatórios. Um intervalo de preferência ou desejável
    // nunca pode deixar o ano sem nenhuma ocorrência (ex.: Direção de 75 a 105 dias depois de uma em 29/12).
    const obrigatorios = premissasIntervalo.filter((p) => p.forca === 'obrigatoria')
      .map((p) => p.parametros as unknown as ParamsIntervalo);
    const minimoObrigatorio = Math.max(1, ...obrigatorios.map((i) => i.minimo ?? 1));
    // alcance de uma ocorrência: o maior intervalo obrigatório. Sem intervalo obrigatório (Quadro, Direção), o mais largo,
    // porque sem nenhum teto um registro manual no meio do ano viraria "a primeira" e o começo do ano ficaria vazio.
    const maximosObrigatorios = obrigatorios.filter((i) => i.maximo != null).map((i) => i.maximo!);
    const alcance = maximosObrigatorios.length > 0 ? Math.max(...maximosObrigatorios) : maximo;
    const falta = maximosObrigatorios.length > 0 ? this.faltaAteProxima(doTipo, minimoObrigatorio, alcance) : undefined;
    const janelaObrig = doTipo.find((p) => p.modelo === 'janela_primeira' && p.forca === 'obrigatoria');
    const driver = doTipo.find((p) => p.modelo === 'intervalo')!;
    const ativosDoTipo = () => this.registros.filter((r) => r.tipo_id === tipoId && conta(r))
      .sort((a, b) => a.data.localeCompare(b.data));

    let anterior: Registro | undefined = ativosDoTipo().filter((r) => r.data < this.inicio).pop();
    for (let k = 1; k <= MAX_OCORRENCIAS; k++) {
      const chave = `${tipoId}:${this.ctx.ano}:${k}`;
      let de: DataISO; let ate: DataISO; let cortadaNoFimDoAno = false;
      // sem ocorrência no ano ainda (k = 1, ou as anteriores foram descartadas): janela da primeira do ano
      const primeiraDoAno = !anterior || anterior.data < this.inicio;
      if (primeiraDoAno) {
        const jp = janelaObrig?.parametros as unknown as ParamsJanelaPrimeira | undefined;
        de = jp && k === 1 ? `${this.ctx.ano}-${jp.de}` : this.inicio;
        ate = jp && k === 1 ? `${this.ctx.ano}-${jp.ate}` : this.fim;
        if (anterior) de = maiorData(de, somarDias(anterior.data, minimoObrigatorio));
        // janela invertida: usa a janela obrigatória inteira e deixa a conferência apontar o que não foi atendido
        if (de > ate && jp && k === 1) de = `${this.ctx.ano}-${jp.de}`;
        // sem janela obrigatória, a primeira do ano fica ao alcance da anterior (intervalo máximo). Sem esse teto, um
        // registro manual no meio do ano (ex.: Instrutiva em 10/09) puxava a "primeira" para depois dele e o começo do
        // ano ficava vazio.
        if (!(jp && k === 1)) {
          const teto = somarDias(anterior ? anterior.data : this.inicio, alcance);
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
      const limite = primeiraDoAno && anterior && !(janelaObrig && k === 1)
        ? menorData(ate, somarDias(anterior.data, alcance)) : ate;
      const existente = ativosDoTipo().find((r) => r.data >= this.inicio && r.data <= this.fim
        && (!anterior || r.data > anterior.data) && r.data <= limite);
      if (existente) { anterior = existente; continue; }
      // a próxima já existente (manual ou confirmada) logo depois da janela: o melhor() a enxerga e prefere uma data
      // compatível com ela. Só o que está além do alcance obrigatório de qualquer candidata fica de fora da avaliação.
      // Sem intervalo obrigatório (Quadro, Direção), nada depois da janela entra: trocar o intervalo de preferência com
      // a manual por outra ressalva tirava o 1º Quadro de jan–fev e a Direção (que vem depois dele) ficava sem data.
      const visivelAte = somarDias(ate, maximosObrigatorios.length > 0 ? alcance : 0);
      const proxima = ativosDoTipo().find((r) => r.data > ate && r.data <= this.fim && r.data <= visivelAte);
      // a próxima existente mais adiante (fora da avaliação): entre as candidatas, as que ainda chegam a ela com
      // intervalos obrigatórios (ex.: Instrutiva manual em 25/06: 23/01 → 09/04 → 25/06, e não 16/01 → 26/03 → 91 dias)
      const adiante = ativosDoTipo().find((r) => r.data > visivelAte && r.data <= this.fim);
      const escolha = this.melhor(tipoId, diasEntre(de, ate), visivelAte, adiante && falta && ((d) => falta(d, adiante.data)));
      // a janela continua no ano seguinte: se aqui só sobra data com ressalva (ex.: Direção numa quarta em 30/12),
      // a próxima ocorrência fica para a geração daquele ano
      if (cortadaNoFimDoAno && (!escolha || escolha.ressalvas.length > 0)) return;
      // Entre "longe demais" e "perto demais", fica o longe (decisão do dono, 20/12/2026): se nenhuma data cabe sem
      // alerta obrigatório, ou se a melhor fica colada na próxima sem melhorar nada, não sugere esta e segue a partir
      // da próxima (ex.: Instrutiva de 14/11 e manual em 06/02: fica o intervalo de 84 dias, e não uma a 21 dias).
      if (proxima && (!escolha || (diferencaDias(escolha.data, proxima.data) < minimo && !escolha.melhora))) {
        if (!escolha) {
          this.naoSugeridas.push(naoSugerida(driver, chave, `Nenhuma data para ${nomeTipo(this.ctx, tipoId)} entre `
            + `${fmt(de)} e ${fmt(ate)} cabe antes da de ${fmt(proxima.data)}: fica o intervalo longo até ela`));
        }
        anterior = proxima;
        continue;
      }
      if (!escolha) {
        this.naoSugeridas.push(naoSugerida(driver, chave,
          `Não foi possível sugerir ${nomeTipo(this.ctx, tipoId)} entre ${fmt(de)} e ${fmt(ate)}`));
        return;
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
          if (!escolha) {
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
   * Melhor data: não cria alerta obrigatório novo; menos alertas de preferência novos; no empate, as ressalvas
   * mais leves (ver PESO_RESSALVA); depois menos premissas desejáveis contrariadas; por fim, a mais cedo.
   */
  /**
   * `ocultarDepoisDe`: registros do mesmo tipo, no ano, depois dessa data ficam de fora da avaliação. Na cadeia de
   * intervalos, uma ocorrência manual lá na frente (ex.: Instrutiva em 10/09) seria "longe demais" de qualquer data do
   * começo do ano, até as do meio serem sugeridas, e todas as candidatas seriam recusadas. Quem chama passa o fim da
   * janela mais o alcance obrigatório: a manual que pode ser a próxima continua na conta (auditoria 5).
   * `melhora`: a data escolhida deixa o ano com menos alertas (obrigatórios, depois de preferência) do que sem ela.
   */
  private melhor(tipoId: string, candidatas: DataISO[], ocultarDepoisDe?: DataISO, falta?: (data: DataISO) => number):
    { data: DataISO; ressalvas: Alerta[]; melhora: boolean } | null {
    const visiveis = ocultarDepoisDe
      ? this.registros.filter((r) => !(r.tipo_id === tipoId && r.data > ocultarDepoisDe && r.data <= this.fim))
      : this.registros;
    const base = { ...this.ctx, registros: visiveis };
    const antes = validarTudo(base);
    const modelo = new Map(this.ctx.premissas.map((p) => [p.id, p.modelo]));
    const peso = (as: Alerta[]) => as.reduce((t, a) => t + (PESO_RESSALVA[modelo.get(a.premissaId) ?? ''] ?? 2), 0);
    let melhor: { data: DataISO; ressalvas: Alerta[]; peso: number; desejaveis: number; melhora: boolean; falta: number } | null = null;
    const saldo = (as: Alerta[], forca: Alerta['forca']) => as.filter((a) => a.forca === forca).length;
    for (const data of candidatas) {
      const teste: Registro = {
        id: '__candidata__', tipo_id: tipoId, data, hora: null, titulo: '', descricao: null,
        status: 'pendente', origem: 'motor', chave_geracao: null, atualizado_em: '',
      };
      const depois = validarTudo({ ...base, registros: [...visiveis, teste] });
      const { novos, resolvidos } = compararAlertas(antes, depois, teste.id);
      if (novos.some((a) => a.forca === 'obrigatoria')) continue;
      const ressalvas = novos.filter((a) => a.forca === 'preferencia');
      const desejaveis = novos.length - ressalvas.length;
      const p = peso(ressalvas);
      const n = ressalvas.length; const m = melhor?.ressalvas.length ?? 0;
      // antes de tudo, a que deixa a próxima existente ao alcance (o que falta viraria alerta obrigatório adiante)
      const f = falta?.(data) ?? 0;
      if (!melhor || f < melhor.falta || (f === melhor.falta
        && (n < m || (n === m && (p < melhor.peso || (p === melhor.peso && desejaveis < melhor.desejaveis)))))) {
        const obrig = -saldo(resolvidos, 'obrigatoria');
        const pref = saldo(novos, 'preferencia') - saldo(resolvidos, 'preferencia');
        melhor = { data, ressalvas, peso: p, desejaveis, melhora: obrig < 0 || (obrig === 0 && pref < 0), falta: f };
      }
      if (melhor.falta === 0 && melhor.ressalvas.length === 0 && melhor.desejaveis === 0) break;
    }
    return melhor && { data: melhor.data, ressalvas: melhor.ressalvas, melhora: melhor.melhora };
  }

  /**
   * Quanto falta para chegar de uma data a um registro existente lá na frente só com intervalos obrigatórios
   * (`minimo` a `maximo` dias, só em múltiplos de 7 se o tipo tem um único dia da semana obrigatório): 0 se dá para
   * chegar; senão, os dias que o intervalo longo inevitável passa do máximo (o dono prefere o longo ao colado).
   */
  private faltaAteProxima(doTipo: Premissa[], minimo: number, maximo: number) {
    const dias = doTipo.filter((p) => p.modelo === 'dia_semana' && p.forca === 'obrigatoria')
      .map((p) => (p.parametros as unknown as ParamsDiaSemana).dias);
    const semanal = dias.some((d) => d.length === 1);
    const passos: number[] = [];
    for (let d = minimo; d <= maximo; d++) if (!semanal || d % 7 === 0) passos.push(d);
    const alcancavel: boolean[] = [true]; // alcancavel[g]: dá para andar g dias com intervalos obrigatórios
    const fim = 2 * 366;
    for (let g = 1; g <= fim; g++) alcancavel[g] = passos.some((p) => p <= g && alcancavel[g - p]);
    return (de: DataISO, ate: DataISO): number => {
      const g = diferencaDias(de, ate);
      if (g > fim || alcancavel[g]) return 0;
      // a melhor cadeia termina num intervalo longo: quanto ele passa do máximo
      for (let r = g - maximo - 1; r >= 0; r--) if (alcancavel[r]) return g - r - maximo;
      return Number.MAX_SAFE_INTEGER; // perto demais: pior que qualquer intervalo longo
    };
  }

  private sugestao(tipoId: string, escolha: { data: DataISO; ressalvas: Alerta[] }, chave: string,
    driver: Premissa, anterior?: Registro): Sugestao {
    const nome = nomeTipo(this.ctx, tipoId);
    const partes = [NOMES_DIAS[diaDaSemana(escolha.data)]];
    if (anterior && anoDe(anterior.data) >= this.ctx.ano - 1) {
      partes.push(`${diferencaDias(anterior.data, escolha.data)} dias da anterior`);
    }
    partes.push(escolha.ressalvas.length === 0
      ? 'atende todas as preferências'
      : `ressalvas: ${escolha.ressalvas.map((a) => a.mensagem).join('; ')}`);
    return {
      tipoId, data: escolha.data, hora: null, titulo: nome, chaveGeracao: chave, premissaId: driver.id,
      motivo: `${nome} em ${formatarDataCurta(escolha.data)}: ${partes.join(', ')}.`, status: 'pendente',
    };
  }
}

/** Ocorrência que o motor não conseguiu sugerir: o alerta tem a força da premissa que pedia a ocorrência. */
function naoSugerida(p: Premissa, chave: string, mensagem: string): Alerta {
  return { chave: `nao:${chave}`, forca: p.forca, premissaId: p.id, registrosIds: [], mensagem };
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
