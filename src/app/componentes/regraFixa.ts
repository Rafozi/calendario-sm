import type { Premissa } from '../../dominio/motor/tipos';

/** Regras que o núcleo decidiu que valem sempre: não se desligam nem se excluem pela tela. */
export const regraFixa = (p: Pick<Premissa, 'modelo'>): boolean => (p.modelo as string) === 'uma_sessao_por_dia';
