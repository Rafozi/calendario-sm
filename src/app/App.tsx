import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { SessaoProvider, useSessao } from './sessao';
import { ouvirErrosGlobais } from '../dados/erros';
import Navegacao from './componentes/Navegacao';
import DicaInstalar from './componentes/DicaInstalar';
import AvisoNovaVersao from './componentes/AvisoNovaVersao';
import AvisoVersao from './componentes/AvisoVersao';
import Retorno from './componentes/Retorno';
import FronteiraDeErro from './componentes/FronteiraDeErro';
import TelaEntrada from './componentes/TelaEntrada';
import Entrar from './paginas/Entrar';
import Convite from './paginas/Convite';
import Recuperar from './paginas/Recuperar';
import NovaSenha from './paginas/NovaSenha';
import Conta from './paginas/Conta';
import Instalar from './paginas/Instalar';
import Calendario from './paginas/Calendario';
import Lista from './paginas/Lista';

// Telas de editor em partes separadas: quem só visualiza não baixa o motor, as fases da lua nem as telas de Mais.
const Registrar = lazy(() => import('./paginas/Registrar'));
const Pendentes = lazy(() => import('./paginas/Pendentes'));
const Premissas = lazy(() => import('./paginas/Premissas'));
const PremissaForm = lazy(() => import('./paginas/PremissaForm'));
const Mais = lazy(() => import('./paginas/mais/Mais'));
const Usuarios = lazy(() => import('./paginas/mais/Usuarios'));
const Convites = lazy(() => import('./paginas/mais/Convites'));
const Niveis = lazy(() => import('./paginas/mais/Niveis'));
const Tipos = lazy(() => import('./paginas/mais/Tipos'));
const Aniversarios = lazy(() => import('./paginas/mais/Aniversarios'));
const Exportar = lazy(() => import('./paginas/mais/Exportar'));
const Informacoes = lazy(() => import('./paginas/mais/Informacoes'));
const Erros = lazy(() => import('./paginas/mais/Erros'));
const ImportarRegional = lazy(() => import('./paginas/mais/ImportarRegional'));

function RequerLogin({ children }: { children: ReactNode }) {
  const { carregando, usuario, falhou, recarregar } = useSessao();
  // o react-router reaproveita este componente entre as rotas: a chave reinicia a fronteira de erro
  // ao trocar de tela, senão "Algo deu errado" ficaria preso mesmo depois de sair da tela que quebrou
  const { pathname } = useLocation();
  if (carregando) return <p className="carregando">Carregando…</p>;
  if (!usuario && falhou) return <ContaNaoConferida recarregar={recarregar} />;
  if (!usuario) return <Navigate to="/entrar" replace />;
  if (!usuario.ativo) return <AcessoDesativado />;
  return (
    <>
      <DicaInstalar />
      <main>
        <AvisoVersao />
        {falhou && (
          <p className="faixa-conta" role="status">
            Não foi possível conferir sua conta.{' '}
            <button type="button" className="link" onClick={() => { recarregar(); }}>Tentar de novo</button>
          </p>
        )}
        <FronteiraDeErro key={pathname}><Suspense fallback={<p className="carregando">Carregando…</p>}>{children}</Suspense></FronteiraDeErro>
      </main>
      <Navegacao />
    </>
  );
}

/** Conta desativada pela coordenação: explica, e deixa sair (para entrar com outra conta). */
function AcessoDesativado() {
  const { usuario, sair } = useSessao();
  return (
    <TelaEntrada titulo="Calendário Samaúma" subtitulo="Seu acesso foi desativado.">
      <p>
        {usuario?.nome ? `${usuario.nome}, a` : 'A'} coordenação desativou esta conta, e por isso o calendário não aparece.
        Se foi engano, fale com a coordenação do núcleo para reativar.
      </p>
      <button type="button" onClick={() => { sair(); }}>Sair</button>
      <p className="sutil">Saindo, você pode entrar com outra conta neste aparelho.</p>
    </TelaEntrada>
  );
}

/** Há sessão, mas o servidor não respondeu direito e não há cópia no aparelho: entrar de novo não resolveria. */
function ContaNaoConferida({ recarregar }: { recarregar(): Promise<void> }) {
  return (
    <section className="erro-tela" role="alert">
      <h1>Não foi possível conferir sua conta</h1>
      <p>Verifique a conexão e tente de novo. Se continuar, fale com a coordenação.</p>
      <button type="button" className="botao" onClick={() => { recarregar(); }}>Tentar de novo</button>
    </section>
  );
}

function RequerEditor({ children }: { children: ReactNode }) {
  const { editor } = useSessao();
  return editor ? <>{children}</> : <Navigate to="/" replace />;
}

function DesvioRecuperacao() {
  const { recuperandoSenha } = useSessao();
  const navegar = useNavigate();
  useEffect(() => { if (recuperandoSenha) navegar('/nova-senha'); }, [recuperandoSenha, navegar]);
  return null;
}

const ed = (el: ReactNode) => <RequerLogin><RequerEditor>{el}</RequerEditor></RequerLogin>;

export default function App() {
  // erros fora do desenho das telas (promessa sem tratamento, manipulador de evento) também vão para o registro
  useEffect(() => ouvirErrosGlobais(), []);
  return (
    <FronteiraDeErro>
    <SessaoProvider>
      <HashRouter>
        <AvisoNovaVersao />
        <Retorno />
        <DesvioRecuperacao />
        <Routes>
          <Route path="/entrar" element={<Entrar />} />
          <Route path="/convite/:token" element={<Convite />} />
          <Route path="/recuperar" element={<Recuperar />} />
          <Route path="/nova-senha" element={<NovaSenha />} />
          <Route path="/instalar" element={<Instalar />} />
          <Route path="/" element={<RequerLogin><Calendario /></RequerLogin>} />
          <Route path="/lista" element={<RequerLogin><Lista /></RequerLogin>} />
          <Route path="/conta" element={<RequerLogin><Conta /></RequerLogin>} />
          <Route path="/registrar" element={ed(<Pendentes />)} />
          <Route path="/registrar/novo" element={ed(<Registrar />)} />
          <Route path="/registrar/:id" element={ed(<Registrar />)} />
          <Route path="/premissas" element={ed(<Premissas />)} />
          <Route path="/premissas/nova" element={ed(<PremissaForm />)} />
          <Route path="/premissas/:id" element={ed(<PremissaForm />)} />
          <Route path="/mais" element={ed(<Mais />)} />
          <Route path="/mais/usuarios" element={ed(<Usuarios />)} />
          <Route path="/mais/convites" element={ed(<Convites />)} />
          <Route path="/mais/niveis" element={ed(<Niveis />)} />
          <Route path="/mais/tipos" element={ed(<Tipos />)} />
          <Route path="/mais/aniversarios" element={ed(<Aniversarios />)} />
          <Route path="/mais/informacoes" element={ed(<Informacoes />)} />
          <Route path="/mais/importar-regional" element={ed(<ImportarRegional />)} />
          <Route path="/mais/exportar" element={ed(<Exportar />)} />
          <Route path="/mais/erros" element={ed(<Erros />)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </SessaoProvider>
    </FronteiraDeErro>
  );
}
