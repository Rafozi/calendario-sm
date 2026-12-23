import type { Registro, TipoRegistro } from '../tipos';

/** desejavel: só desempata no Gerar; nunca vira alerta nem limita uma data. */
export type Forca = 'obrigatoria' | 'preferencia' | 'desejavel';
export const NOMES_FORCA: Record<Forca, string> = { obrigatoria: 'Obrigatória', preferencia: 'Preferência', desejavel: 'Desejável' };
export const MODELOS = [
  'recorrencia_mensal', 'data_fixa_anual', 'intervalo', 'dia_semana', 'condicao_livre',
  'frequencia_minima', 'janela_primeira', 'ordem_primeiras', 'proximidade_alvo', 'excecao_limitada',
  'uma_sessao_por_dia', 'suspensao_perto', 'evento_regional',
] as const;
export type Modelo = (typeof MODELOS)[number];

export interface Premissa {
  id: string; modelo: Modelo; tipo_alvo_id: string | null;
  parametros: Record<string, unknown>; forca: Forca; ativa: boolean;
  descricao: string; ordem: number;
}

/** `chave` identifica o mesmo alerta antes e depois de uma mudança simulada. */
export interface Alerta {
  chave: string; forca: Forca; premissaId: string;
  registrosIds: string[]; mensagem: string; correcaoSugerida?: string;
  /** Ação de um toque que a tela pode oferecer junto do alerta (ex.: suspender uma Escala perto da Escala Anual). */
  acao?: {
    tipo: 'suspender'; registroId: string;
    /** O porquê, para o diálogo de confirmação (ex.: "privilegiar a Sessão de Escala Anual de 06/01"). */
    motivo?: string;
  };
}

/** `registros` pode trazer o ano anterior e o seguinte como margem; os alertas são só do `ano`. */
export interface ContextoAno {
  ano: number; premissas: Premissa[]; tipos: TipoRegistro[]; registros: Registro[];
}

export type Validador = (p: Premissa, ctx: ContextoAno) => Alerta[];

export interface ParamsRecorrenciaMensal {
  diaSemana: number; ocorrencias: number[]; meses?: number[];
  /** outros tipos que também cumprem a data (ex.: Transmissão no lugar da Escala) */
  tiposAceitos?: string[];
  /** só reserva datas na geração (fase 3); não gera alertas */
  apenasReservar?: boolean;
}
export interface ParamsDataFixaAnual { datas: { dia: number; mes: number; nome: string }[] }
export interface ParamsIntervalo { minimo?: number; maximo?: number }
export interface ParamsDiaSemana { dias: number[]; ocorrencias?: number[] }
export interface ParamsCondicaoLivre { exige: 'proprio_dia' | 'dia_anterior' | 'fim_de_semana' }
export interface ParamsFrequenciaMinima {
  quantidade: number; periodo: 'mes' | 'bimestre' | 'semestre' | 'ano';
  alvo?: 'tipo' | 'fim_de_semana_livre';
  /** pula o período se houver registro deste tipo fora dos sábados listados (ex.: Transmissão extra) */
  excetoSe?: { tipoId: string; naoNoSabado?: number[] };
}
export interface ParamsJanelaPrimeira { de: string; ate: string } // 'MM-DD'
export interface ParamsOrdemPrimeiras { sequencia: string[]; intervaloMin?: number; intervaloMax?: number }
export interface ParamsProximidadeAlvo { tipoOrigemId: string; dia: number; tolerancia: number; meses: number[] }
/** O tipo-alvo (ex.: Escala) pode ser suspenso quando cai a até `dias` dias de uma ocorrência de `tipoReferenciaId`. */
export interface ParamsSuspensaoPerto { tipoReferenciaId: string; dias: number }
export interface ParamsExcecaoLimitada { tiposSituacao: string[]; maximoPorAno: number }
