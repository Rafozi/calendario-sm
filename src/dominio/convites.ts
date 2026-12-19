import type { Convite } from './tipos';

export type StatusConvite = 'ativo' | 'expirado' | 'revogado' | 'esgotado';

export function statusConvite(c: Convite, agora: Date): StatusConvite {
  if (c.revogado) return 'revogado';
  if (c.max_usos !== null && c.usos >= c.max_usos) return 'esgotado';
  if (new Date(c.expira_em) <= agora) return 'expirado';
  return 'ativo';
}

export const linkConvite = (token: string, origem: string, base: string) =>
  `${origem}${base}#/convite/${token}`;

export const mensagemWhatsApp = (link: string, nomeNivel: string) =>
  `Convite para o Calendário MR (${nomeNivel}). Toque no link, informe nome, e-mail e senha:\n${link}`;

export const urlWhatsApp = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
