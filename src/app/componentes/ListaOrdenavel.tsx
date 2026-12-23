import { CalendarArrowRight, GripVertical } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { mover } from '../../dominio/ordem';
import type { Registro, TipoRegistro } from '../../dominio/tipos';
import RegistroItem from './RegistroItem';

interface Arrasto {
  de: number; alvo: number; y0: number; dy: number; tops: number[]; alturas: number[];
  /** a caixa da lista, ao começar: fora dela o arrasto vira "mudar de dia" */
  lista: DOMRect | null;
  /** o ponteiro está fora da lista (sobre a grade do mês, talvez) */
  fora: boolean;
}

/** Mudar de dia arrastando para a grade do mês (ou pelo botão "Mudar de dia"). Quem decide e grava é a tela. */
export interface MoverDiaNaLista {
  /** O registro pode mudar de dia (quem edita, com internet, registro que não tem data fixa pela regra). */
  pode(r: Registro): boolean;
  /** O ponteiro está fora da lista, no ponto (x, y) da tela. */
  passar(r: Registro, x: number, y: number): void;
  /** O ponteiro voltou para dentro da lista. */
  voltar(): void;
  /** Soltou fora da lista. */
  soltar(r: Registro): void;
  cancelar(): void;
  /** O botão "Mudar de dia" (teclado e leitor de tela). */
  pedir(r: Registro): void;
}

/**
 * A lista do dia aberto. Para quem edita, com internet e dois ou mais registros, cada linha ganha uma alça (⋮⋮) para
 * mudar a ordem: arrastar a alça (mouse ou dedo; o dedo só arrasta pela alça, para não brigar com a rolagem) ou, com a
 * alça em foco, usar as setas para cima e para baixo. O leitor de tela ouve a nova posição. `aoMudar` recebe os ids na
 * ordem nova; quem grava é a tela.
 */
export default function ListaOrdenavel({ registros, porTipo, podeOrdenar, semInternet, aoMudar, aoClicar, moverDia }: {
  registros: Registro[];
  porTipo: ReadonlyMap<string, TipoRegistro>;
  /** a pessoa pode editar (Mestre Representante ou administrador) */
  podeOrdenar: boolean;
  semInternet: boolean;
  aoMudar(ids: string[]): void;
  aoClicar(r: Registro): (() => void) | undefined;
  /** Só para quem pode mudar de dia agora (quem edita, com internet): arrastar para fora da lista, sobre a grade. */
  moverDia?: MoverDiaNaLista;
}) {
  const ordenavel = podeOrdenar && !semInternet && registros.length >= 2;
  // com um registro só não há ordem para mudar, mas a alça ainda serve para levá-lo a outro dia
  const soMover = !ordenavel && !!moverDia && registros.length === 1 && moverDia.pode(registros[0]);
  const comAlca = ordenavel || soMover;
  const lista = useRef<HTMLDivElement>(null);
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
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* ponteiro que já não está ativo: segue sem a captura */ }
    const caixas = ids.map((id) => linhas.current.get(id)?.getBoundingClientRect());
    setArrasto({
      de: i, alvo: i, y0: e.clientY, dy: 0, tops: caixas.map((c) => c?.top ?? 0), alturas: caixas.map((c) => c?.height ?? 0),
      lista: lista.current?.getBoundingClientRect() ?? null, fora: false,
    });
  };
  const arrastar = (e: PointerEvent<HTMLButtonElement>) => {
    const arrasto = arrastoAgora.current;
    if (!arrasto) return;
    const l = arrasto.lista;
    // fora da lista (com margem de meia linha para cima e para baixo): o arrasto vira "mudar de dia"
    const margem = (arrasto.alturas[arrasto.de] ?? 0) / 2;
    const fora = !!moverDia && !!l && (e.clientX < l.left || e.clientX > l.right || e.clientY < l.top - margem || e.clientY > l.bottom + margem);
    if (fora) {
      moverDia.passar(registros[arrasto.de], e.clientX, e.clientY);
      setArrasto({ ...arrasto, fora: true, alvo: arrasto.de, dy: 0 });
      return;
    }
    if (arrasto.fora) moverDia?.voltar();
    if (!ordenavel) { if (arrasto.fora) setArrasto({ ...arrasto, fora: false }); return; }
    const dy = e.clientY - arrasto.y0;
    const centro = arrasto.tops[arrasto.de] + arrasto.alturas[arrasto.de] / 2 + dy;
    // a nova posição é quantas das outras linhas ficaram com o centro acima do centro da linha arrastada
    let alvo = 0;
    arrasto.tops.forEach((t, k) => { if (k !== arrasto.de && t + arrasto.alturas[k] / 2 < centro) alvo++; });
    setArrasto({ ...arrasto, dy, alvo, fora: false });
  };
  const soltar = () => {
    const arrasto = arrastoAgora.current;
    if (!arrasto) return;
    const { de, alvo, fora } = arrasto;
    setArrasto(null);
    if (fora) { moverDia?.soltar(registros[de]); return; }
    if (alvo === de) return;
    aoMudar(mover(ids, de, alvo));
    anunciar(registros[de], alvo + 1);
  };
  const cancelar = () => {
    if (arrastoAgora.current?.fora) moverDia?.cancelar();
    setArrasto(null);
  };
  // Esc cancela o arrasto em andamento (a ordem não muda, o registro não muda de dia)
  const emArrasto = arrasto !== null;
  useEffect(() => {
    if (!emArrasto) return;
    const tecla = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); cancelar(); } };
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  });
  const teclar = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (!ordenavel) return;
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
    if (arrasto.fora) return 0;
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
            <>
              {moverDia ? 'Arraste pela alça ⋮⋮ para mudar a ordem, ou solte num dia do mês para mudar de dia.' : 'Para mudar a ordem, arraste pela alça ⋮⋮.'}
              <span className="so-leitor"> No teclado, com a alça em foco, use as setas para cima e para baixo.{moverDia && ' Para mudar de dia, use o botão Mudar de dia.'}</span>
            </>
          )}
        </p>
      )}
      {soMover && (
        <p className="sutil dica-ordem" id={dica}>
          Para mudar de dia, arraste pela alça ⋮⋮ até um dia do mês.<span className="so-leitor"> Ou use o botão Mudar de dia.</span>
        </p>
      )}
      <div ref={lista} className={`lista-linhas${comAlca ? ' ordenavel' : ''}${arrasto ? ' arrastando' : ''}`}>
        {registros.map((r, i) => {
          const mudarDia = moverDia?.pode(r) && (
            <button type="button" className="mudar-dia fantasma" aria-label={`Mudar de dia: ${r.titulo}`} title="Mudar de dia"
              onClick={() => moverDia.pedir(r)}>
              <CalendarArrowRight aria-hidden />
            </button>
          );
          if (!comAlca) {
            if (!mudarDia) return <RegistroItem key={r.id} registro={r} tipo={porTipo.get(r.tipo_id)} semData aoClicar={aoClicar(r)} />;
            return (
              <div key={r.id} className="linha-dia sem-alca">
                <RegistroItem registro={r} tipo={porTipo.get(r.tipo_id)} semData aoClicar={aoClicar(r)} />
                {mudarDia}
              </div>
            );
          }
          const dy = deslocamento(i);
          const esta = arrasto?.de === i;
          return (
            <div key={r.id} ref={(el) => { if (el) linhas.current.set(r.id, el); else linhas.current.delete(r.id); }}
              className={`linha-dia${esta ? ' em-arrasto' : ''}${esta && arrasto?.fora ? ' saindo' : ''}${mudarDia ? ' com-mudar' : ''}`}
              style={dy ? ({ transform: `translateY(${dy}px)` } as CSSProperties) : undefined}>
              <button type="button" className="alca fantasma" aria-describedby={dica}
                ref={(el) => { if (el) alcas.current.set(r.id, el); else alcas.current.delete(r.id); }}
                aria-label={ordenavel ? `Mudar a ordem de ${r.titulo}, ${i + 1}º de ${registros.length}` : `Arrastar ${r.titulo} para outro dia`}
                onPointerDown={(e) => comecar(e, i)} onPointerMove={arrastar} onPointerUp={soltar}
                onPointerCancel={cancelar} onLostPointerCapture={soltar}
                onKeyDown={(e) => teclar(e, i)}>
                <GripVertical aria-hidden />
              </button>
              <RegistroItem registro={r} tipo={porTipo.get(r.tipo_id)} semData aoClicar={aoClicar(r)} />
              {mudarDia}
            </div>
          );
        })}
      </div>
      <p className="so-leitor" aria-live="polite">{anuncio}</p>
    </>
  );
}
