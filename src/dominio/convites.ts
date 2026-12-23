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

/** Link geral ou link do Mestre Representante (convite antigo, sem a coluna, conta como geral). */
export const ehLinkDoMestre = (c: Pick<Convite, 'grau_fixo'>): boolean => c.grau_fixo === 'mestre_representante';
export const nomeDoLink = (c: Pick<Convite, 'grau_fixo'>): string =>
  ehLinkDoMestre(c) ? 'Link do Mestre Representante' : 'Link geral';

export const mensagemWhatsApp = (link: string, doMestre: boolean) => (doMestre
  ? `Convite para o Calendário Samaúma, para o Mestre Representante. Toque no link e informe nome, e-mail e senha. O link vale para uma pessoa só, por 24 horas:\n${link}`
  : `Convite para o Calendário Samaúma. Toque no link, informe nome, e-mail, senha e o grau em que está:\n${link}`);

export const urlWhatsApp = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
