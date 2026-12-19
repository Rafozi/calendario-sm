import { NOMES_MESES, deISO, diferencaDias } from './datas';
import type { DataISO, Registro } from './tipos';

export interface GrupoMes { chave: string; titulo: string; itens: Registro[] }

const comparar = (a: Registro, b: Registro) =>
  a.data.localeCompare(b.data)
  || (a.hora ?? '').localeCompare(b.hora ?? '')
  || a.titulo.localeCompare(b.titulo, 'pt-BR');

function agrupar(regs: Registro[]): GrupoMes[] {
  const grupos: GrupoMes[] = [];
  for (const r of regs) {
    const chave = r.data.slice(0, 7);
    let g = grupos.at(-1);
    if (!g || g.chave !== chave) {
      const { ano, mes } = deISO(r.data);
      g = { chave, titulo: `${NOMES_MESES[mes - 1]} de ${ano}`, itens: [] };
      grupos.push(g);
    }
    g.itens.push(r);
  }
  return grupos;
}

export const proximos = (regs: Registro[], hoje: DataISO) =>
  agrupar(regs.filter((r) => r.data >= hoje).sort(comparar));

export const anteriores = (regs: Registro[], hoje: DataISO) =>
  agrupar(regs.filter((r) => r.data < hoje).sort((a, b) => comparar(b, a)));

export function rotuloDistancia(hoje: DataISO, data: DataISO): string {
  const n = diferencaDias(hoje, data);
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'ontem';
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`;
}
