import { paraISO, somarMeses } from './datas';
import type { DataISO, Grau, Nivel, Usuario } from './tipos';

/** Os graus, na ordem em que aparecem nas telas, com o perfil de acesso (id em `niveis`) que cada um usa. */
export const GRAUS: readonly { codigo: Grau; nome: string; perfil: number }[] = [
  { codigo: 'mestre_representante', nome: 'Mestre Representante', perfil: 1 },
  { codigo: 'quadro_de_mestre', nome: 'Quadro de Mestre', perfil: 2 },
  { codigo: 'corpo_do_conselho', nome: 'Corpo do Conselho', perfil: 3 },
  { codigo: 'corpo_instrutivo', nome: 'Corpo Instrutivo', perfil: 4 },
  { codigo: 'quadro_de_socios', nome: 'Quadro de Sócios', perfil: 4 },
];
export const GRAU_DO_MESTRE: Grau = 'mestre_representante';
/** Os graus que a pessoa pode escolher num link geral: todos, menos Mestre Representante. */
export const GRAUS_DO_LINK_GERAL = GRAUS.filter((g) => g.codigo !== GRAU_DO_MESTRE);

export const nomeDoGrau = (grau: Grau | null | undefined): string =>
  GRAUS.find((g) => g.codigo === grau)?.nome ?? 'Grau não informado';
export const perfilDoGrau = (grau: Grau): number => GRAUS.find((g) => g.codigo === grau)!.perfil;

/** Administra (cria, edita, vê tudo, gerencia usuários): o perfil Mestre Representante ou quem recebeu o acesso de administrador. */
export const administra = (usuario: Pick<Usuario, 'admin'>, nivel: Pick<Nivel, 'tipo'>): boolean =>
  nivel.tipo === 'edicao' || usuario.admin === true;

/**
 * O que a pessoa enxerga de fato. Quem administra vê tudo, seja qual for o perfil do grau: sem horizonte, com os não
 * confirmados e sem tipos ocultos. Para os outros vale o perfil como está gravado.
 */
export function acessoEfetivo(usuario: Pick<Usuario, 'admin'>, nivel: Nivel): Nivel {
  if (!administra(usuario, nivel)) return { ...nivel, tipos_ocultos: nivel.tipos_ocultos ?? [] };
  return { ...nivel, tipo: 'edicao', horizonte_meses: null, ve_nao_confirmados: true, tipos_ocultos: [] };
}

/** Tira da lista os tipos que o perfil não vê (para os filtros não oferecerem o que nunca vai aparecer). */
export function tiposVisiveis<T extends { id: string }>(tipos: readonly T[], nivel: Pick<Nivel, 'tipos_ocultos'> | null): T[] {
  const ocultos = new Set(nivel?.tipos_ocultos ?? []);
  return ocultos.size === 0 ? [...tipos] : tipos.filter((t) => !ocultos.has(t.id));
}

export function limiteVisivel(nivel: Nivel, hoje: DataISO): DataISO | null {
  if (nivel.tipo === 'edicao' || nivel.horizonte_meses === null) return null;
  return somarMeses(hoje, nivel.horizonte_meses);
}

export const mesBloqueado = (ano: number, mes: number, limite: DataISO | null) =>
  limite !== null && paraISO(ano, mes, 1) > limite;

export const disponivelEm = (ano: number, mes: number, horizonte: number): DataISO =>
  somarMeses(paraISO(ano, mes, 1), -horizonte);
