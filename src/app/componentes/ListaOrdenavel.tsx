import { GripVertical } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { mover } from '../../dominio/ordem';
import type { Registro, TipoRegistro } from '../../dominio/tipos';
import RegistroItem from './RegistroItem';

interface Arrasto { de: number; alvo: number; y0: number; dy: number; tops: number[]; alturas: number[] }

/**
 * A lista do dia aberto. Para o nível Edição, com internet e dois ou mais registros, cada linha ganha uma alça (⋮⋮) para
 * mudar a ordem: arrastar a alça (mouse ou dedo; o dedo só arrasta pela alça, para não brigar com a rolagem) ou, com a
 * alça em foco, usar as setas para cima e para baixo. O leitor de tela ouve a nova posição. `aoMudar` recebe os ids na
 * ordem nova; quem grava é a tela.
 */
export default function ListaOrdenavel({ registros, porTipo, podeOrdenar, semInternet, aoMudar, aoClicar }: {
  registros: Registro[];
  porTipo: ReadonlyMap<string, TipoRegistro>;
  /** nível Edição */
  podeOrdenar: boolean;
  semInternet: boolean;
  aoMudar(ids: string[]): void;
  aoClicar(r: Registro): (() => void) | undefined;
}) {
  const ordenavel = podeOrdenar && !semInternet && registros.length >= 2;
  const linhas = useRef(new Map<string, HTMLDivElement>());
  const alcas = useRef(new Map<string, HTMLButtonElement>());
  const [arrasto, setArrastoNaTela] = useState<Arrasto | null>(null);
  // o mesmo arrasto num ref: soltar dispara pointerup e lostpointercapture, e o segundo não pode gravar de novo
  const arrastoAgora = useRef<Arrasto | null>(null);
  const setArrasto = (a: Arrasto | null) => { arrastoAgora.current = a; setArrastoNaTela(a); };
  const [anuncio, setAnuncio] = useState('');
  const focar = useRef<string | null>(null);
  const dica = useId();
  const ids = registros.map((r) => r.id);

  // depois de mover pelo teclado, o foco continua na alça do mesmo registro
  useEffect(() => {
    if (!focar.current) return;
    alcas.current.get(focar.current)?.focus();
    focar.current = null;
  }, [registros]);

  const anunciar = (r: Registro, posicao: number) => setAnuncio(`${r.titulo}: agora é o ${posicao}º de ${registros.length}.`);

  const comecar = (e: PointerEvent<HTMLButtonElement>, i: number) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const caixas = ids.map((id) => linhas.current.get(id)?.getBoundingClientRect());
    setArrasto({ de: i, alvo: i, y0: e.clientY, dy: 0, tops: caixas.map((c) => c?.top ?? 0), alturas: caixas.map((c) => c?.height ?? 0) });
  };
  const arrastar = (e: PointerEvent<HTMLButtonElement>) => {
    const arrasto = arrastoAgora.current;
    if (!arrasto) return;
    const dy = e.clientY - arrasto.y0;
    const centro = arrasto.tops[arrasto.de] + arrasto.alturas[arrasto.de] / 2 + dy;
    // a nova posição é quantas das outras linhas ficaram com o centro acima do centro da linha arrastada
    let alvo = 0;
    arrasto.tops.forEach((t, k) => { if (k !== arrasto.de && t + arrasto.alturas[k] / 2 < centro) alvo++; });
    setArrasto({ ...arrasto, dy, alvo });
  };
  const soltar = () => {
    const arrasto = arrastoAgora.current;
    if (!arrasto) return;
    const { de, alvo } = arrasto;
    setArrasto(null);
    if (alvo === de) return;
    aoMudar(mover(ids, de, alvo));
    anunciar(registros[de], alvo + 1);
  };
  const teclar = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const passo = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!passo) return;
    e.preventDefault();
    const para = i + passo;
    if (para < 0 || para >= registros.length) { anunciar(registros[i], i + 1); return; }
    aoMudar(mover(ids, i, para));
    anunciar(registros[i], para + 1);
    focar.current = registros[i].id;
  };

  /** Quanto cada linha se desloca enquanto outra é arrastada (abre a vaga onde ela vai cair). */
  const deslocamento = (k: number): number => {
    if (!arrasto) return 0;
    const { de, alvo, dy, tops, alturas } = arrasto;
    if (k === de) return dy;
    const passo = (tops[de + 1] ?? tops[de] + alturas[de]) - tops[de] || alturas[de];
    if (de < alvo && k > de && k <= alvo) return -passo;
    if (alvo < de && k >= alvo && k < de) return passo;
    return 0;
  };

  return (
    <>
      {podeOrdenar && registros.length >= 2 && (
        <p className="sutil dica-ordem" id={dica}>
          {semInternet ? 'Sem internet: a ordem não pode ser mudada agora.' : (
            <>Para mudar a ordem, arraste pela alça ⋮⋮.<span className="so-leitor"> No teclado, com a alça em foco, use as setas para cima e para baixo.</span></>
          )}
        </p>
      )}
      <div className={`lista-linhas${ordenavel ? ' ordenavel' : ''}${arrasto ? ' arrastando' : ''}`}>
        {registros.map((r, i) => {
          if (!ordenavel) return <RegistroItem key={r.id} registro={r} tipo={porTipo.get(r.tipo_id)} semData aoClicar={aoClicar(r)} />;
          const dy = deslocamento(i);
          return (
            <div key={r.id} ref={(el) => { if (el) linhas.current.set(r.id, el); else linhas.current.delete(r.id); }}
              className={`linha-dia${arrasto?.de === i ? ' em-arrasto' : ''}`}
              style={dy ? ({ transform: `translateY(${dy}px)` } as CSSProperties) : undefined}>
              <button type="button" className="alca fantasma" aria-describedby={dica}
                ref={(el) => { if (el) alcas.current.set(r.id, el); else alcas.current.delete(r.id); }}
                aria-label={`Mudar a ordem de ${r.titulo}, ${i + 1}º de ${registros.length}`}
                onPointerDown={(e) => comecar(e, i)} onPointerMove={arrastar} onPointerUp={soltar}
                onPointerCancel={() => setArrasto(null)} onLostPointerCapture={soltar}
                onKeyDown={(e) => teclar(e, i)}>
                <GripVertical aria-hidden />
              </button>
              <RegistroItem registro={r} tipo={porTipo.get(r.tipo_id)} semData aoClicar={aoClicar(r)} />
            </div>
          );
        })}
      </div>
      <p className="so-leitor" aria-live="polite">{anuncio}</p>
    </>
  );
}
