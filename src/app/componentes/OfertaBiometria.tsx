import { Fingerprint } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ativarBiometria, listarBiometrias, suportaBiometria } from '../../dados/biometria';
import { chaveOfertaDispensada } from '../../dominio/biometria';
import { useSessao } from '../sessao';

/** Convite discreto para ativar a biometria, enquanto a pessoa não tem nenhuma. */
export default function OfertaBiometria() {
  const { usuario } = useSessao();
  const [mostrar, setMostrar] = useState(false);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const id = usuario?.id;

  useEffect(() => {
    if (!id || localStorage.getItem(chaveOfertaDispensada(id))) return;
    let vivo = true;
    (async () => {
      if (!(await suportaBiometria())) return;
      const lista = await listarBiometrias().catch(() => null);
      if (vivo && lista && lista.length === 0) setMostrar(true);
    })();
    return () => { vivo = false; };
  }, [id]);

  if (!mostrar || !id) return null;

  async function ativar() {
    setOcupado(true); setErro('');
    try { await ativarBiometria(); setMostrar(false); }
    catch (e) { setErro((e as Error).message); }
    setOcupado(false);
  }
  const dispensar = () => { localStorage.setItem(chaveOfertaDispensada(id!), '1'); setMostrar(false); };

  return (
    <div className="faixa" role="region" aria-label="Biometria">
      <Fingerprint aria-hidden />
      <span>Entrar mais rápido? Ative o Face ID ou a digital neste aparelho.</span>
      <button type="button" className="pequeno" onClick={ativar} disabled={ocupado}>Ativar</button>
      <button type="button" className="secundario pequeno" onClick={dispensar}>Agora não</button>
      {erro && <p className="erro">{erro}</p>}
    </div>
  );
}
