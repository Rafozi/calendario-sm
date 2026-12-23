import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { verificarConvite, type ConviteVerificado } from '../../dados/convites';
import { GRAUS_DO_LINK_GERAL, nomeDoGrau } from '../../dominio/acesso';
import type { Grau } from '../../dominio/tipos';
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
  const [estado, setEstado] = useState<ConviteVerificado | null>(null);
  // link geral: a pessoa escolhe, e nada vem marcado (escolher errado sem perceber daria o perfil errado)
  const [grau, setGrau] = useState<Grau | ''>('');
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
    const grauFixo = estado?.grau_fixo ?? null;
    if (estado?.geral && !grau) { setEnviando(false); setErro('Escolha o grau em que você está.'); return; }
    // no link do Mestre Representante o banco usa o grau do link; no link geral ele recusa Mestre Representante
    const { error } = await supabase.auth.signUp({
      email, password: senha,
      options: { data: { convite_token: token, nome: nome.trim(), ...(grauFixo || grau ? { grau: grauFixo ?? grau } : {}) } },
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
    <TelaEntrada titulo="Calendário Samaúma"
      subtitulo={estado.geral !== undefined || !estado.nivel_nome ? 'Crie seu acesso' : <>Crie seu acesso · <strong>{estado.nivel_nome}</strong></>}>
      <form onSubmit={enviar}>
        <label>Nome<input required value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></label>
        {/* o grau define o que a pessoa vê. Num banco anterior à migração 30 (`geral` não vem) o campo não aparece. */}
        {estado.grau_fixo ? (
          <label>Grau que está:
            <select value={estado.grau_fixo} disabled aria-describedby="grau-fixo">
              <option value={estado.grau_fixo}>{nomeDoGrau(estado.grau_fixo)}</option>
            </select>
            <small id="grau-fixo" className="sutil">Este link é só para o Mestre Representante.</small>
          </label>
        ) : estado.geral ? (
          <label>Grau que está:
            <select required value={grau} onChange={(e) => setGrau(e.target.value as Grau | '')}>
              <option value="" disabled>Escolha…</option>
              {GRAUS_DO_LINK_GERAL.map((g) => <option key={g.codigo} value={g.codigo}>{g.nome}</option>)}
            </select>
          </label>
        ) : null}
        <label>E-mail<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        <label>Senha (mínimo 8)<input type="password" required minLength={8} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" /></label>
        {erro && <p className="erro">{erro}</p>}
        <button disabled={enviando}>{enviando ? 'Cadastrando…' : 'Criar acesso'}</button>
      </form>
      {/* abre em outra aba: quem já começou a preencher não perde o que digitou */}
      <p className="rodape"><a href="#/instalar" target="_blank" rel="noreferrer">Como instalar no celular</a></p>
    </TelaEntrada>
  );
}
