import { CircleCheck, Download, EllipsisVertical, Share, SquarePlus } from 'lucide-react';
import type { ReactNode } from 'react';
import TelaEntrada from '../componentes/TelaEntrada';
import { Voltar } from '../componentes/Voltar';
import { useInstalacao, type Sistema } from '../instalacao';

/**
 * "Como instalar no celular": passo a passo para iPhone e Android. Aberta sem login (quem chega pelo convite ainda não
 * tem conta). O sistema do aparelho de quem está lendo aparece primeiro; o outro fica logo abaixo, para quem está
 * ajudando outra pessoa.
 */
function Passos({ id, titulo, navegador, aqui, children }: { id: string; titulo: string; navegador: string; aqui: boolean; children: ReactNode }) {
  return (
    <section className="cartao instalar-passos" aria-labelledby={id}>
      <h2 id={id}>{titulo}{aqui && <span className="etiqueta st-ativo">este aparelho</span>}</h2>
      <p className="sutil">{navegador}</p>
      <ol>{children}</ol>
    </section>
  );
}

export default function Instalar() {
  const { instalado, sistema, instalar } = useInstalacao();

  const iphone = (
    <Passos key="ios" id="instalar-ios" titulo="iPhone e iPad" navegador="Use o Safari." aqui={sistema === 'ios'}>
      <li>Abra o endereço do calendário no <strong>Safari</strong>.</li>
      <li>Toque em <strong>Compartilhar</strong> <Share aria-hidden />, o quadrado com a seta para cima, na barra do navegador.</li>
      <li>Role a lista e toque em <strong>Adicionar à Tela de Início</strong> <SquarePlus aria-hidden />.</li>
      <li>Toque em <strong>Adicionar</strong>. O ícone do Calendário Samaúma aparece na tela do celular.</li>
    </Passos>
  );
  const android = (
    <Passos key="android" id="instalar-android" titulo="Android" navegador="Use o Chrome." aqui={sistema === 'android'}>
      <li>Abra o endereço do calendário no <strong>Chrome</strong>.</li>
      <li>Toque no menu <EllipsisVertical aria-hidden />, os três pontinhos no canto de cima.</li>
      <li>Toque em <strong>Instalar app</strong> <Download aria-hidden /> ou em <strong>Adicionar à tela inicial</strong>.</li>
      <li>Confirme em <strong>Instalar</strong>. O ícone do Calendário Samaúma aparece na tela do celular.</li>
    </Passos>
  );
  const ordem: Record<Sistema, ReactNode[]> = { ios: [iphone, android], android: [android, iphone], outro: [iphone, android] };

  return (
    <TelaEntrada titulo="Instalar no celular" subtitulo="O calendário vira um aplicativo, com ícone na tela do celular.">
      <Voltar para="/" historico />
      {instalado && (
        <p className="faixa" role="status"><CircleCheck aria-hidden /><span>O aplicativo já está instalado neste aparelho.</span></p>
      )}
      {!instalado && instalar && (
        <p><button type="button" onClick={instalar}><Download aria-hidden /> Instalar agora</button></p>
      )}
      {ordem[sistema]}
      <p className="sutil instalar-depois">
        Depois de instalar, abra pelo ícone e entre com seu e-mail e senha. Não precisa de loja de aplicativos e não ocupa
        espaço como um aplicativo comum.
      </p>
    </TelaEntrada>
  );
}
