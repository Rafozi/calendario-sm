import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { entrarComBiometria, suportaBiometria } from '../../dados/biometria';
import { supabase } from '../../dados/supabase';
import { useSessao } from '../sessao';

export default function Entrar() {
  const { usuario } = useSessao();
  const navegar = useNavigate();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [biometria, setBiometria] = useState(false);
  useEffect(() => { suportaBiometria().then(setBiometria); }, []);
  if (usuario) return <Navigate to="/" replace />;

  async function comBiometria() {
    setEnviando(true); setErro('');
    try { await entrarComBiometria(); navegar('/'); }
    catch (e) { setErro((e as Error).message); }
    setEnviando(false);
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true); setErro('');
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    setEnviando(false);
    if (error) setErro('E-mail ou senha incorretos.');
    else navegar('/');
  }

  return (
    <main>
      <h1>Calendário Samaúma</h1>
      {biometria && (
        <div className="entrar-biometria">
          <button type="button" onClick={comBiometria} disabled={enviando}>Entrar com biometria</button>
          <p>ou use e-mail e senha</p>
        </div>
      )}
      <form onSubmit={enviar}>
        <label>E-mail<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Senha<input type="password" required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
        {erro && <p className="erro">{erro}</p>}
        <button disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
        <Link to="/recuperar">Esqueci minha senha</Link>
      </form>
    </main>
  );
}
