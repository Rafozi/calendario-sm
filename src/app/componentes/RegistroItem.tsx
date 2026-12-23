import type { CSSProperties } from 'react';
import { DIAS_SEMANA_CURTOS, deISO, diaDaSemana } from '../../dominio/datas';
import { rotuloDistancia } from '../../dominio/lista';
import { corDoRegistro, ehPendente } from '../../dominio/visual';
import type { DataISO, Registro, TipoRegistro } from '../../dominio/tipos';

/** Uma linha de registro: bloco de data à esquerda, título e tipo à direita. */
export default function RegistroItem({ registro: r, tipo, hoje, aoClicar, semData = false }: {
  registro: Registro; tipo?: TipoRegistro; hoje?: DataISO; aoClicar?(): void; semData?: boolean;
}) {
  const info = tipo?.categoria === 'informacao';
  const pendente = ehPendente(r);
  // o motivo do motor aparece na caixa de Pendentes; aqui só a descrição escrita por alguém
  const descricao = r.origem === 'motor' ? null : r.descricao;
  // o que veio da agenda regional é "Regional"; a sessão regional diz que é sessão
  const nomeTipo = r.origem === 'regional' && tipo?.codigo !== 'regional_sessao' ? 'Regional' : tipo?.nome;
  // título igual ao tipo ("Sessão de Escala / Sessão de Escala"): a cor da linha já diz o tipo
  const mesmoNome = nomeTipo === r.titulo;
  const conteudo = (
    <>
      {!semData && (
        <span className="data" aria-hidden>
          <strong>{deISO(r.data).dia}</strong>
          <span>{DIAS_SEMANA_CURTOS[diaDaSemana(r.data)]}</span>
        </span>
      )}
      <span>
        <span className="titulo">{r.titulo}</span>
        <span className="meta">
          {r.hora && <span className="num">{r.hora.slice(0, 5).replace(':', 'h')}</span>}
          {!mesmoNome && <span className="tipo">{nomeTipo}</span>}
          {pendente && <span className="etiqueta confirmar">a confirmar</span>}
          {hoje && <span>{rotuloDistancia(hoje, r.data)}</span>}
        </span>
        {descricao && !info && <span className="descricao">{descricao}</span>}
      </span>
    </>
  );
  const classe = `registro${info ? ' info' : ''}${pendente ? ' pendente' : ''}${semData ? ' sem-data' : ''}${mesmoNome ? ' mesmo-tipo' : ''}`;
  const estilo = { '--c': corDoRegistro(r, tipo) } as CSSProperties;
  return aoClicar
    ? <button type="button" className={classe} style={estilo} onClick={aoClicar}>{conteudo}</button>
    : <div className={classe} style={estilo}>{conteudo}</div>;
}
