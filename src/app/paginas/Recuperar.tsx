import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../dados/supabase';

export default function Recuperar() {
  const [email, setEmail] = useState(''); const [enviado, setEnviado] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${import.meta.env.BASE_URL}?recuperar=1` });
    setEnviado(true); // mesma resposta exista ou não o e-mail
  }
  return (
    <main>
      <h1>Recuperar senha</h1>
      {enviado ? <p>Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha.</p> : (
        <form onSubmit={enviar}>
          <label>E-mail<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <button>Enviar link</button>
        </form>
      )}
      <Link to="/entrar">Voltar</Link>
    </main>
  );
}
