import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { verificarConvite } from '../../dados/convites';
import { supabase } from '../../dados/supabase';
import { useSessao } from '../sessao';
import TelaEntrada from '../componentes/TelaEntrada';

const MOTIVOS: Record<string, string> = {
  inexistente: 'Este link de convite não existe.',
  revogado: 'Este convite foi cancelado.',
  esgotado: 'Este convite já atingiu o limite de cadastros.',
  expirado: 'Este convite expirou.',
};
const FALHA = 'falha';

export default function Convite() {
  const { token = '' } = useParams();
  const { recarregar } = useSessao();
  const navegar = useNavigate();
  const [estado, setEstado] = useState<{ valido: boolean; motivo: string; nivel_nome: string | null } | null>(null);
  const [nome, setNome] = useState(''); const [email, setEmail] = useState(''); const [senha, setSenha] = useState('');
  const [erro, setErro] = useState(''); const [enviando, setEnviando] = useState(false);

  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    setEstado(null);
    verificarConvite(token).then(setEstado).catch(() => setEstado({ valido: false, motivo: FALHA, nivel_nome: null }));
  }, [token, tentativa]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true); setErro('');
    const { error } = await supabase.auth.signUp({
      email, password: senha, options: { data: { convite_token: token, nome: nome.trim() } },
    });
    setEnviando(false);
    if (error) {
      // 429: o servidor limita cadastros seguidos; dizer que o convite expirou mandava a pessoa pedir outro link à toa
      setErro(error.message.includes('already registered')
        ? 'Este e-mail já tem cadastro. Use "Entrar".'
        : error.status === 429
        ? 'Muitos cadastros ao mesmo tempo. Espere um minuto e tente de novo.'
        : 'Não foi possível concluir o cadastro. O convite pode ter expirado. Peça um novo link.');
      return;
    }
    await recarregar();
    navegar('/');
  }

  if (!estado) return <TelaEntrada titulo="Convite"><p className="carregando">Verificando convite…</p></TelaEntrada>;
  if (!estado.valido && estado.motivo === FALHA) return (
    <TelaEntrada titulo="Convite">
      <p className="aviso">Não foi possível verificar o convite agora. Confira a internet e tente de novo.</p>
      <button type="button" onClick={() => setTentativa((t) => t + 1)}>Tentar de novo</button>
    </TelaEntrada>
  );
  if (!estado.valido) return <TelaEntrada titulo="Convite"><p className="aviso">{MOTIVOS[estado.motivo]} Peça um novo link a quem te convidou.</p></TelaEntrada>;

  return (
    <TelaEntrada titulo="Calendário Samaúma" subtitulo={<>Crie seu acesso · <strong>{estado.nivel_nome}</strong></>}>
      <form onSubmit={enviar}>
        <label>Nome<input required value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></label>
        <label>E-mail<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        <label>Senha (mínimo 8)<input type="password" required minLength={8} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" /></label>
        {erro && <p className="erro">{erro}</p>}
        <button disabled={enviando}>{enviando ? 'Cadastrando…' : 'Criar acesso'}</button>
      </form>
    </TelaEntrada>
  );
}
