import { Fingerprint } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { entrarComBiometria, suportaBiometria } from '../../dados/biometria';
import { supabase } from '../../dados/supabase';
import { useSessao } from '../sessao';
import TelaEntrada from '../componentes/TelaEntrada';
import { ehErroDeRede } from '../erroDeRede';

const SEM_INTERNET = 'Sem conexão. Confira a internet e tente de novo.';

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
    // sem internet nem tenta: o que falhou foi a conexão, não a senha
    if (!navigator.onLine) { setEnviando(false); setErro(SEM_INTERNET); return; }
    let falha: unknown = null;
    try { falha = (await supabase.auth.signInWithPassword({ email, password: senha })).error; }
    catch (e2) { falha = e2; }
    setEnviando(false);
    if (!falha) { navegar('/'); return; }
    // status 400 é a resposta do servidor para credenciais erradas; rede fora ou servidor com problema não é "senha incorreta"
    const status = typeof falha === 'object' && 'status' in falha ? Number((falha as { status: unknown }).status) : 0;
    if (ehErroDeRede(falha) || (falha as { name?: string }).name === 'AuthRetryableFetchError' || !status) setErro(SEM_INTERNET);
    else if (status >= 500 || status === 429) setErro('Não foi possível entrar agora. Tente de novo em instantes.');
    else setErro('E-mail ou senha incorretos.');
  }

  return (
    <TelaEntrada titulo="Calendário Samaúma" subtitulo="Entre para ver as sessões e eventos do núcleo.">
      {biometria && (
        <>
          <button type="button" onClick={comBiometria} disabled={enviando}><Fingerprint aria-hidden /> Entrar com biometria</button>
          <p className="separador">ou use e-mail e senha</p>
        </>
      )}
      <form onSubmit={enviar}>
        <label>E-mail<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Senha<input type="password" required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      </form>
      <p className="rodape"><Link to="/recuperar">Esqueci minha senha</Link></p>
    </TelaEntrada>
  );
}
