export type DataISO = string; // 'YYYY-MM-DD'
export type Categoria = 'evento' | 'informacao';
export type Status = 'pendente' | 'confirmado' | 'descartado';
export type Origem = 'manual' | 'motor' | 'calculado' | 'regional';
export type CodigoInformacao = 'lua' | 'feriado' | 'comemorativa' | 'aniversario';

export interface TipoRegistro {
  id: string; codigo: string | null; nome: string;
  categoria: Categoria; cor: string; e_sessao: boolean;
}
export interface Registro {
  id: string; tipo_id: string; data: DataISO; hora: string | null;
  titulo: string; descricao: string | null; status: Status | null;
  origem: Origem; chave_geracao: string | null; atualizado_em: string;
  /**
   * A data que o Gerar calculou ao criar a sugestão (coluna `data_gerada`, migração 29). Mover o registro não a muda:
   * é por ela que se sabe se a sugestão foi mudada de dia. Null nos registros que não vieram do Gerar e nos antigos em
   * que não deu para descobrir. Não vem nas listas comuns: só quem precisa pede (`comDataGerada`).
   */
  data_gerada?: DataISO | null;
}
/** O grau que a pessoa informa no cadastro. É ele que define o perfil de acesso (`perfilDoGrau`, em src/dominio/acesso.ts). */
export type Grau = 'mestre_representante' | 'quadro_de_mestre' | 'corpo_do_conselho' | 'corpo_instrutivo' | 'quadro_de_socios';
/**
 * Perfil de acesso (tabela `niveis`): 1 Mestre Representante (administra), 2 Quadro de Mestre, 3 Corpo do Conselho e
 * 4 Irmandade (os três de visualização, com parâmetros).
 */
export interface Nivel {
  id: number; nome: string; tipo: 'edicao' | 'visualizacao';
  horizonte_meses: number | null; ve_nao_confirmados: boolean;
  /** Tipos de registro que o perfil NÃO vê (migração 30). Falta num banco anterior a ela: vale como lista vazia. */
  tipos_ocultos?: string[];
}
export interface Usuario {
  id: string; nome: string; email: string; nivel_id: number;
  ativo: boolean; convite_id: string | null; criado_em: string;
  /** Null em quem se cadastrou antes de o grau existir ("Grau não informado"). */
  grau?: Grau | null;
  /** Acesso de administrador sem mudar de grau: pode tudo, igual ao Mestre Representante. */
  admin?: boolean;
}
export interface Convite {
  id: string; token: string; nivel_id: number | null; expira_em: string;
  max_usos: number | null; usos: number; revogado: boolean; criado_em: string;
  /** Vazio = link geral (a pessoa escolhe o grau); preenchido = link do Mestre Representante. */
  grau_fixo?: Grau | null;
}
export interface Aniversario { id: string; nome: string; dia: number; mes: number; }
export interface InformacaoCalculada {
  codigoTipo: CodigoInformacao; data: DataISO; titulo: string; chave_geracao: string;
}
