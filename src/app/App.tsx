import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { SessaoProvider, useSessao } from './sessao';
import Navegacao from './componentes/Navegacao';
import DicaInstalar from './componentes/DicaInstalar';
import AvisoNovaVersao from './componentes/AvisoNovaVersao';
import Retorno from './componentes/Retorno';
import FronteiraDeErro from './componentes/FronteiraDeErro';
import Entrar from './paginas/Entrar';
import Convite from './paginas/Convite';
import Recuperar from './paginas/Recuperar';
import NovaSenha from './paginas/NovaSenha';
import Conta from './paginas/Conta';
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

function RequerLogin({ children }: { children: ReactNode }) {
  const { carregando, usuario } = useSessao();
  if (carregando) return <p className="carregando">Carregando…</p>;
  if (!usuario) return <Navigate to="/entrar" replace />;
  if (!usuario.ativo) return <p className="aviso">Seu acesso foi desativado. Fale com a coordenação.</p>;
  return <><DicaInstalar /><main><FronteiraDeErro><Suspense fallback={<p className="carregando">Carregando…</p>}>{children}</Suspense></FronteiraDeErro></main><Navegacao /></>;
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
          <Route path="/mais/exportar" element={ed(<Exportar />)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </SessaoProvider>
    </FronteiraDeErro>
  );
}
