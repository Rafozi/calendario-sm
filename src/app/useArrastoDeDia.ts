import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { ResultadoDoDia } from '../dominio/motor/moverDia';
import type { DataISO, Registro } from '../dominio/tipos';

/** Um arrasto de "mudar de dia" em andamento: o registro, o resultado de cada dia do mês e o dia sob o ponteiro. */
export interface ArrastoDeDia {
  registro: Registro;
  resultados: ReadonlyMap<DataISO, ResultadoDoDia>;
  sobre: DataISO | null;
  x: number; y: number;
}

/**
 * Acompanha o arrasto de um registro sobre a grade do mês. As caixas das células são lidas uma vez, ao começar (não
 * depende do que está por baixo do dedo: a linha arrastada pode cobrir a célula). Esc cancela.
 */
export function useArrastoDeDia(grade: RefObject<HTMLElement | null>,
  calcular: (r: Registro) => ReadonlyMap<DataISO, ResultadoDoDia>) {
  const [arrasto, setNaTela] = useState<ArrastoDeDia | null>(null);
  const agora = useRef<ArrastoDeDia | null>(null);
  const caixas = useRef<{ data: DataISO; c: DOMRect }[]>([]);
  const definir = (a: ArrastoDeDia | null) => { agora.current = a; setNaTela(a); };

  const diaEm = (x: number, y: number): DataISO | null => {
    const achada = caixas.current.find(({ c }) => x >= c.left && x < c.right && y >= c.top && y < c.bottom);
    return achada && agora.current?.resultados.has(achada.data) ? achada.data : null;
  };
  const comecar = useCallback((registro: Registro, x: number, y: number) => {
    caixas.current = [...(grade.current?.querySelectorAll<HTMLElement>('[data-dia]') ?? [])]
      .map((el) => ({ data: el.dataset.dia as DataISO, c: el.getBoundingClientRect() }));
    definir({ registro, resultados: calcular(registro), sobre: null, x, y });
  }, [grade, calcular]);
  const passar = useCallback((x: number, y: number) => {
    const a = agora.current;
    if (!a) return;
    const sobre = diaEm(x, y);
    definir({ ...a, sobre, x, y });
  }, []);
  /** Termina o arrasto e devolve onde soltou (null se foi cancelado). */
  const terminar = useCallback((): ArrastoDeDia | null => {
    const a = agora.current;
    definir(null);
    return a;
  }, []);
  const cancelar = useCallback(() => definir(null), []);

  const ativo = arrasto !== null;
  useEffect(() => {
    if (!ativo) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); definir(null); } };
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, [ativo]);

  const emAndamento = useCallback(() => agora.current !== null, []);
  return { arrasto, emAndamento, comecar, passar, terminar, cancelar };
}
