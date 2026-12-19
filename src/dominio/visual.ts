import type { DataISO, Registro, TipoRegistro } from './tipos';

export const COR_REGIONAL = '#7c3aed';
const COR_PADRAO = '#6b7280';

export function corDoRegistro(r: Registro, tipo: TipoRegistro | undefined): string {
  if (r.origem === 'regional') return COR_REGIONAL;
  return tipo?.cor ?? COR_PADRAO;
}

export const ehPendente = (r: Registro) => r.status === 'pendente';

export interface Filtro { tiposOcultos: Set<string>; origem: 'todos' | 'local' | 'regional' }
export const FILTRO_PADRAO: Filtro = { tiposOcultos: new Set(), origem: 'todos' };

export function filtrar(regs: Registro[], f: Filtro): Registro[] {
  return regs.filter((r) =>
    !f.tiposOcultos.has(r.tipo_id)
    && (f.origem === 'todos' || (f.origem === 'regional') === (r.origem === 'regional')));
}

export function registrosPorDia(regs: Registro[]): Map<DataISO, Registro[]> {
  const m = new Map<DataISO, Registro[]>();
  for (const r of regs) {
    const lista = m.get(r.data) ?? [];
    lista.push(r);
    m.set(r.data, lista);
  }
  for (const lista of m.values()) {
    lista.sort((a, b) => (a.hora ?? '').localeCompare(b.hora ?? '') || a.titulo.localeCompare(b.titulo, 'pt-BR'));
  }
  return m;
}
