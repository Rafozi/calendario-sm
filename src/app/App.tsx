import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { useEffect, type ReactNode } from 'react';
import { SessaoProvider, useSessao } from './sessao';
import Navegacao from './componentes/Navegacao';
import DicaInstalar from './componentes/DicaInstalar';
import AvisoNovaVersao from './componentes/AvisoNovaVersao';
import Retorno from './componentes/Retorno';
import Entrar from './paginas/Entrar';
import Convite from './paginas/Convite';
import Recuperar from './paginas/Recuperar';
import NovaSenha from './paginas/NovaSenha';
import Conta from './paginas/Conta';
import Calendario from './paginas/Calendario';
import Lista from './paginas/Lista';
import Registrar from './paginas/Registrar';
import Pendentes from './paginas/Pendentes';
import Premissas from './paginas/Premissas';
import PremissaForm from './paginas/PremissaForm';
import Mais from './paginas/mais/Mais';
import Usuarios from './paginas/mais/Usuarios';
import Convites from './paginas/mais/Convites';
import Niveis from './paginas/mais/Niveis';
import Tipos from './paginas/mais/Tipos';
import Aniversarios from './paginas/mais/Aniversarios';
import Exportar from './paginas/mais/Exportar';
import Informacoes from './paginas/mais/Informacoes';

function RequerLogin({ children }: { children: ReactNode }) {
  const { carregando, usuario } = useSessao();
  if (carregando) return <p className="carregando">Carregando…</p>;
  if (!usuario) return <Navigate to="/entrar" replace />;
  if (!usuario.ativo) return <p className="aviso">Seu acesso foi desativado. Fale com a coordenação.</p>;
  return <><DicaInstalar /><main>{children}</main><Navegacao /></>;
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
  );
}
