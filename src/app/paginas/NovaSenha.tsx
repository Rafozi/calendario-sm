import { useState, type FormEvent } from 'react';
import { supabase } from '../../dados/supabase';
import TelaEntrada from '../componentes/TelaEntrada';

export default function NovaSenha() {
  const [senha, setSenha] = useState(''); const [erro, setErro] = useState('');
  async function enviar(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) { setErro('Não foi possível trocar a senha. Peça um novo link.'); return; }
    history.replaceState(null, '', `${import.meta.env.BASE_URL}`); // remove ?recuperar=1
    location.reload(); // recarrega a sessão sem o modo de recuperação
  }
  return (
    <TelaEntrada titulo="Nova senha">
      <form onSubmit={enviar}>
        <label>Nova senha (mínimo 8)<input type="password" required minLength={8} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" /></label>
        {erro && <p className="erro">{erro}</p>}
        <button>Salvar</button>
      </form>
    </TelaEntrada>
  );
}
