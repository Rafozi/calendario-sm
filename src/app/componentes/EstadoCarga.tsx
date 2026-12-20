import type { ReactNode } from 'react';

interface Props {
  carregando: boolean;
  erro: boolean;
  vazio: boolean;
  /** O que falhou ao carregar, ex.: "os usuários". */
  oQue: string;
  textoVazio: ReactNode;
  aoTentarDeNovo: () => void;
  children: ReactNode;
}

/** Carregando… / erro com "Tentar de novo" / lista vazia / conteúdo. */
export default function EstadoCarga({ carregando, erro, vazio, oQue, textoVazio, aoTentarDeNovo, children }: Props) {
  if (carregando) return <p className="carregando" role="status">Carregando…</p>;
  if (erro) {
    return (
      <p className="erro" role="alert">
        Não foi possível carregar {oQue}. Confira a internet.{' '}
        <button type="button" className="link" onClick={aoTentarDeNovo}>Tentar de novo</button>
      </p>
    );
  }
  if (vazio) return <p className="vazio">{textoVazio}</p>;
  return <>{children}</>;
}
