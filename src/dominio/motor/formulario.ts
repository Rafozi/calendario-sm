import { diasNoMes } from '../datas';
import type { Forca, Modelo, Premissa } from './tipos';

/** Modelos que só existem uma vez no cadastro (o banco recusa a segunda): não aparecem em "Nova premissa". */
export const MODELOS_UNICOS: ReadonlySet<Modelo> = new Set<Modelo>(['evento_regional']);
/** Regras gerais que podem ser desligadas, mas não excluídas (o banco também recusa). */
export const MODELOS_SEM_EXCLUIR: ReadonlySet<string> = new Set(['uma_sessao_por_dia', 'evento_regional']);

/** O que a tela precisa saber de cada modelo para montar o formulário (spec §6.2 e §8 Premissas). */
export type TipoCampo =
  | 'tipo' // um tipo de registro (id)
  | 'tipos' // vários tipos (ids), sem ordem
  | 'sequencia' // vários tipos (ids), em ordem
  | 'diaSemana' // 0 (domingo) a 6 (sábado)
  | 'dias' // vários dias da semana
  | 'ordinais' // 1º a 5º (do mês)
  | 'meses' // 1 a 12
  | 'numero' // inteiro
  | 'mmdd' // dia e mês, gravado como 'MM-DD'
  | 'datas' // lista de { dia, mes, nome }
  | 'opcao' // uma das opcoes
  | 'booleano';

export interface Campo {
  /** caminho no objeto `parametros`; pode ter um ponto (ex.: 'excetoSe.tipoId') */
  chave: string;
  rotulo: string;
  tipo: TipoCampo;
  opcional?: boolean;
  ajuda?: string;
  min?: number;
  max?: number;
  opcoes?: { valor: string; rotulo: string }[];
}

export interface InfoModelo {
  nome: string;
  ajuda: string;
  /** 'obrigatorio': a premissa vale para um tipo; 'nenhum': vale para vários (definidos nos parâmetros) */
  alvo: 'obrigatorio' | 'nenhum' | 'depende';
  campos: Campo[];
  padrao: () => Record<string, unknown>;
}

const PERIODOS = [
  { valor: 'mes', rotulo: 'mês' }, { valor: 'bimestre', rotulo: 'bimestre' },
  { valor: 'semestre', rotulo: 'semestre' }, { valor: 'ano', rotulo: 'ano' },
];

export const MODELO_INFO: Record<Modelo, InfoModelo> = {
  recorrencia_mensal: {
    nome: 'Recorrência mensal',
    ajuda: 'O tipo acontece em dias fixos do mês (ex.: 1º e 3º sábado). O motor cria essas datas ao gerar o ano.',
    alvo: 'obrigatorio',
    campos: [
      { chave: 'diaSemana', rotulo: 'Dia da semana', tipo: 'diaSemana' },
      { chave: 'ocorrencias', rotulo: 'Quais no mês', tipo: 'ordinais' },
      { chave: 'meses', rotulo: 'Meses', tipo: 'meses', opcional: true, ajuda: 'Nenhum marcado = todos os meses.' },
      { chave: 'tiposAceitos', rotulo: 'Também vale se no dia houver', tipo: 'tipos', opcional: true },
      { chave: 'apenasReservar', rotulo: 'Só reservar a data (não gera alerta se faltar)', tipo: 'booleano', opcional: true },
    ],
    padrao: () => ({ diaSemana: 6, ocorrencias: [1] }),
  },
  data_fixa_anual: {
    nome: 'Data fixa anual',
    ajuda: 'O tipo acontece todo ano nas mesmas datas, cada uma com seu nome.',
    alvo: 'obrigatorio',
    campos: [{ chave: 'datas', rotulo: 'Datas', tipo: 'datas' }],
    padrao: () => ({ datas: [{ dia: 1, mes: 1, nome: '' }] }),
  },
  intervalo: {
    nome: 'Intervalo entre ocorrências',
    ajuda: 'Dias entre uma ocorrência do tipo e a seguinte. Também guia o motor ao sugerir as datas.',
    alvo: 'obrigatorio',
    campos: [
      { chave: 'minimo', rotulo: 'Mínimo de dias', tipo: 'numero', opcional: true, min: 1, max: 366 },
      { chave: 'maximo', rotulo: 'Máximo de dias', tipo: 'numero', opcional: true, min: 1, max: 366 },
    ],
    padrao: () => ({ minimo: 60 }),
  },
  dia_semana: {
    nome: 'Dia da semana',
    ajuda: 'O tipo só pode cair nos dias da semana marcados.',
    alvo: 'obrigatorio',
    campos: [
      { chave: 'dias', rotulo: 'Dias permitidos', tipo: 'dias' },
      { chave: 'ocorrencias', rotulo: 'Só nestes do mês', tipo: 'ordinais', opcional: true, ajuda: 'Nenhum marcado = qualquer um.' },
    ],
    padrao: () => ({ dias: [6] }),
  },
  condicao_livre: {
    nome: 'Dia livre',
    ajuda: 'Exige que não haja outra sessão do núcleo no dia, na véspera ou no fim de semana.',
    alvo: 'obrigatorio',
    campos: [{
      chave: 'exige', rotulo: 'Precisa estar livre', tipo: 'opcao', opcoes: [
        { valor: 'proprio_dia', rotulo: 'o próprio dia' },
        { valor: 'dia_anterior', rotulo: 'o dia anterior' },
        { valor: 'fim_de_semana', rotulo: 'o fim de semana' },
      ],
    }],
    padrao: () => ({ exige: 'proprio_dia' }),
  },
  frequencia_minima: {
    nome: 'Frequência mínima',
    ajuda: 'Pelo menos N ocorrências por período. O motor completa os períodos que faltarem.',
    alvo: 'depende',
    campos: [
      { chave: 'alvo', rotulo: 'Contar', tipo: 'opcao', opcional: true, opcoes: [
        { valor: 'tipo', rotulo: 'ocorrências do tipo' },
        { valor: 'fim_de_semana_livre', rotulo: 'fins de semana livres' },
      ] },
      { chave: 'quantidade', rotulo: 'Quantidade', tipo: 'numero', min: 1, max: 52 },
      { chave: 'periodo', rotulo: 'Por', tipo: 'opcao', opcoes: PERIODOS },
      { chave: 'excetoSe.tipoId', rotulo: 'Exceto se no período houver', tipo: 'tipo', opcional: true },
      { chave: 'excetoSe.naoNoSabado', rotulo: '…que não caia nestes sábados', tipo: 'ordinais', opcional: true },
    ],
    padrao: () => ({ quantidade: 1, periodo: 'ano' }),
  },
  janela_primeira: {
    nome: 'Janela da primeira do ano',
    ajuda: 'A primeira ocorrência do ano tem de cair entre as duas datas.',
    alvo: 'obrigatorio',
    campos: [
      { chave: 'de', rotulo: 'De', tipo: 'mmdd' },
      { chave: 'ate', rotulo: 'Até', tipo: 'mmdd' },
    ],
    padrao: () => ({ de: '01-01', ate: '01-31' }),
  },
  ordem_primeiras: {
    nome: 'Ordem das primeiras do ano',
    ajuda: 'As primeiras ocorrências do ano seguem esta ordem.',
    alvo: 'nenhum',
    campos: [
      { chave: 'sequencia', rotulo: 'Sequência', tipo: 'sequencia' },
      { chave: 'intervaloMin', rotulo: 'Mínimo de dias entre elas', tipo: 'numero', opcional: true, min: 0, max: 366 },
      { chave: 'intervaloMax', rotulo: 'Máximo de dias entre elas', tipo: 'numero', opcional: true, min: 0, max: 366 },
    ],
    padrao: () => ({ sequencia: [] }),
  },
  proximidade_alvo: {
    nome: 'Perto de um dia do mês',
    ajuda: 'Nos meses marcados, a sessão de origem mais perto do dia-alvo vira este tipo; se nenhuma estiver perto, o motor cria uma extra.',
    alvo: 'obrigatorio',
    campos: [
      { chave: 'tipoOrigemId', rotulo: 'Tipo de origem', tipo: 'tipo' },
      { chave: 'dia', rotulo: 'Dia-alvo', tipo: 'numero', min: 1, max: 31 },
      { chave: 'tolerancia', rotulo: 'Tolerância (± dias)', tipo: 'numero', min: 0, max: 15 },
      { chave: 'meses', rotulo: 'Meses', tipo: 'meses' },
    ],
    padrao: () => ({ dia: 15, tolerancia: 3, meses: [] }),
  },
  excecao_limitada: {
    nome: 'Exceção limitada',
    ajuda: 'Logo depois dos tipos marcados, o tipo só pode acontecer até N vezes por ano.',
    alvo: 'obrigatorio',
    campos: [
      { chave: 'tiposSituacao', rotulo: 'Logo depois de', tipo: 'tipos' },
      { chave: 'maximoPorAno', rotulo: 'Máximo por ano', tipo: 'numero', min: 0, max: 52 },
    ],
    padrao: () => ({ tiposSituacao: [], maximoPorAno: 1 }),
  },
  uma_sessao_por_dia: {
    nome: 'Uma sessão por dia',
    ajuda: 'Vale para todas as sessões: duas no mesmo dia viram alerta. Os tipos com "Dia livre: o próprio dia" já avisam por conta própria.',
    alvo: 'nenhum',
    campos: [],
    padrao: () => ({}),
  },
  suspensao_perto: {
    nome: 'Pode ser suspensa perto de outra',
    ajuda: 'Quando o tipo cai a poucos dias de uma sessão do outro tipo, o app sugere suspendê-lo. No mesmo dia, suspender vira obrigatório.',
    alvo: 'obrigatorio',
    campos: [
      { chave: 'tipoReferenciaId', rotulo: 'Perto de', tipo: 'tipo' },
      { chave: 'dias', rotulo: 'Até quantos dias', tipo: 'numero', min: 1, max: 15 },
    ],
    padrao: () => ({ dias: 2 }),
  },
  evento_regional: {
    nome: 'Evento regional no mesmo dia',
    ajuda: 'Sessão do núcleo no mesmo dia de um evento ou de uma sessão regional vira alerta, e o Gerar evita sugerir sessão nesses dias. Informação regional (aniversário de núcleo, aviso) não conta.',
    alvo: 'nenhum',
    campos: [],
    padrao: () => ({}),
  },
};

/**
 * O banco pode ter regras de um modelo que esta versão do app ainda não conhece
 * (migração aplicada antes de o aparelho atualizar o app). Nada pode quebrar por isso.
 */
export const ehModeloConhecido = (m: string): m is Modelo => Object.prototype.hasOwnProperty.call(MODELO_INFO, m);
export const nomeDoModelo = (m: string): string =>
  ehModeloConhecido(m) ? MODELO_INFO[m].nome : 'Regra de uma versão mais nova do app';

/** O que o formulário edita; `id` ausente = premissa nova. */
export type RascunhoPremissa = Omit<Premissa, 'id' | 'ordem'> & { id?: string; ordem?: number };

export function rascunhoNovo(modelo: Modelo, forca: Forca = 'obrigatoria'): RascunhoPremissa {
  return { modelo, tipo_alvo_id: null, parametros: MODELO_INFO[modelo].padrao(), forca, ativa: true, descricao: '' };
}

/** Precisa de tipo-alvo? `frequencia_minima` de fim de semana livre não tem. */
export function exigeTipoAlvo(modelo: Modelo, parametros: Record<string, unknown>): boolean {
  if (!ehModeloConhecido(modelo)) return false;
  const a = MODELO_INFO[modelo].alvo;
  if (a === 'depende') return parametros.alvo !== 'fim_de_semana_livre';
  return a === 'obrigatorio';
}

export function lerCampo(parametros: Record<string, unknown>, chave: string): unknown {
  return chave.split('.').reduce<unknown>(
    (obj, k) => (obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[k] : undefined), parametros);
}

const vazio = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
  || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);

/** Devolve novos parâmetros com o campo trocado. Valor vazio remove a chave (e o objeto pai, se ficar vazio). */
export function gravarCampo(parametros: Record<string, unknown>, chave: string, valor: unknown): Record<string, unknown> {
  const [k, ...resto] = chave.split('.');
  const out = { ...parametros };
  const novo = resto.length
    ? gravarCampo((out[k] as Record<string, unknown> | undefined) ?? {}, resto.join('.'), valor)
    : valor;
  if (vazio(novo)) delete out[k]; else out[k] = novo;
  return out;
}

const mmddValido = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{2}-\d{2}$/.test(s)) return false;
  const [m, d] = s.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= diasNoMes(2028, m); // 2028 é bissexto: aceita 29/02
};

/** Lista de problemas do rascunho, em português, para mostrar no formulário. Vazia = pode salvar. */
export function validarRascunho(r: RascunhoPremissa, tiposExistentes: string[]): string[] {
  const erros: string[] = [];
  const info = MODELO_INFO[r.modelo];
  const p = r.parametros;
  const tipoOk = (id: unknown) => typeof id === 'string' && tiposExistentes.includes(id);

  if (!r.descricao.trim()) erros.push('Escreva uma descrição.');
  if (exigeTipoAlvo(r.modelo, p)) {
    if (!tipoOk(r.tipo_alvo_id)) erros.push('Escolha o tipo de registro.');
  } else if (r.tipo_alvo_id !== null) {
    erros.push('Esta premissa não usa tipo de registro.');
  }

  for (const c of info.campos) {
    const v = lerCampo(p, c.chave);
    if (vazio(v)) {
      if (!c.opcional) erros.push(`Preencha "${c.rotulo}".`);
      continue;
    }
    const lista = (ok: (x: unknown) => boolean) => Array.isArray(v) && v.every(ok);
    const inteiro = (x: unknown, a: number, b: number) => Number.isInteger(x) && (x as number) >= a && (x as number) <= b;
    let ok = true;
    switch (c.tipo) {
      case 'tipo': ok = tipoOk(v); break;
      case 'tipos': ok = lista(tipoOk); break;
      case 'sequencia': ok = lista(tipoOk) && new Set(v as string[]).size === (v as string[]).length; break;
      case 'diaSemana': ok = inteiro(v, 0, 6); break;
      case 'dias': ok = lista((x) => inteiro(x, 0, 6)); break;
      case 'ordinais': ok = lista((x) => inteiro(x, 1, 5)); break;
      case 'meses': ok = lista((x) => inteiro(x, 1, 12)); break;
      case 'numero': ok = inteiro(v, c.min ?? -Infinity, c.max ?? Infinity); break;
      case 'mmdd': ok = mmddValido(v); break;
      case 'opcao': ok = (c.opcoes ?? []).some((o) => o.valor === v); break;
      case 'booleano': ok = typeof v === 'boolean'; break;
      case 'datas':
        ok = lista((x) => {
          const d = x as { dia?: unknown; mes?: unknown; nome?: unknown };
          return inteiro(d.mes, 1, 12) && inteiro(d.dia, 1, diasNoMes(2028, d.mes as number))
            && typeof d.nome === 'string' && d.nome.trim() !== '';
        });
        break;
    }
    if (!ok) {
      const faixa = c.tipo === 'numero' && c.min !== undefined && c.max !== undefined ? ` (de ${c.min} a ${c.max})` : '';
      erros.push(c.tipo === 'datas' ? 'Cada data precisa de dia, mês e nome válidos.' : `"${c.rotulo}" está inválido${faixa}.`);
    }
  }

  // regras entre campos
  const num = (k: string) => lerCampo(p, k) as number | undefined;
  if (r.modelo === 'intervalo') {
    if (num('minimo') === undefined && num('maximo') === undefined) erros.push('Informe o mínimo, o máximo ou os dois.');
    if ((num('minimo') ?? 0) > (num('maximo') ?? Infinity)) erros.push('O mínimo não pode passar do máximo.');
  }
  if (r.modelo === 'ordem_primeiras') {
    if (((p.sequencia as unknown[] | undefined) ?? []).length < 2) erros.push('A sequência precisa de pelo menos dois tipos.');
    if ((num('intervaloMin') ?? 0) > (num('intervaloMax') ?? Infinity)) erros.push('O mínimo não pode passar do máximo.');
  }
  if (r.modelo === 'janela_primeira' && mmddValido(p.de) && mmddValido(p.ate) && p.de > p.ate) {
    erros.push('A data inicial tem de vir antes da final.');
  }
  if (r.modelo === 'frequencia_minima' && lerCampo(p, 'excetoSe.naoNoSabado') !== undefined
    && lerCampo(p, 'excetoSe.tipoId') === undefined) {
    erros.push('Escolha o tipo da exceção.');
  }
  if (r.modelo === 'proximidade_alvo' && r.tipo_alvo_id && p.tipoOrigemId === r.tipo_alvo_id) {
    erros.push('O tipo de origem tem de ser diferente do tipo da premissa.');
  }
  return [...new Set(erros)];
}

/** Próxima `ordem` livre: depois da maior existente, em passos de 10. */
export const proximaOrdem = (premissas: Pick<Premissa, 'ordem'>[]): number =>
  Math.floor(Math.max(0, ...premissas.map((p) => p.ordem)) / 10) * 10 + 10;

/**
 * A premissa depende do tipo? Procura o id no tipo-alvo e em qualquer lugar dos parâmetros
 * (sequencia, tiposAceitos, tipoOrigemId, excetoSe.tipoId, tiposSituacao...).
 */
export function premissaUsaTipo(p: Pick<Premissa, 'tipo_alvo_id' | 'parametros'>, tipoId: string): boolean {
  if (p.tipo_alvo_id === tipoId) return true;
  const procurar = (v: unknown): boolean => {
    if (v === tipoId) return true;
    if (Array.isArray(v)) return v.some(procurar);
    if (v && typeof v === 'object') return Object.values(v).some(procurar);
    return false;
  };
  return procurar(p.parametros);
}
