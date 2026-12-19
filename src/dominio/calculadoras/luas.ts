import { NextMoonQuarter, SearchMoonQuarter } from 'astronomy-engine';
import { hojeBrasil } from '../datas';
import type { DataISO } from '../tipos';

export type FaseLua = 'nova' | 'crescente' | 'cheia' | 'minguante';
const FASES: FaseLua[] = ['nova', 'crescente', 'cheia', 'minguante'];
const NOMES: Record<FaseLua, string> = {
  nova: 'Lua Nova', crescente: 'Lua Crescente', cheia: 'Lua Cheia', minguante: 'Lua Minguante',
};

export function fasesDaLua(ano: number): { data: DataISO; fase: FaseLua; nome: string }[] {
  const resultado: { data: DataISO; fase: FaseLua; nome: string }[] = [];
  let mq = SearchMoonQuarter(new Date(Date.UTC(ano - 1, 11, 25)));
  for (;;) {
    const data = hojeBrasil(mq.time.date);
    if (data > `${ano}-12-31`) break;
    if (data >= `${ano}-01-01`) {
      const fase = FASES[mq.quarter];
      resultado.push({ data, fase, nome: NOMES[fase] });
    }
    mq = NextMoonQuarter(mq);
  }
  return resultado;
}
