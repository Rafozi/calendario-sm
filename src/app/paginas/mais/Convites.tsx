import { useEffect, useState, type FormEvent } from 'react';
import { listarNiveis } from '../../../dados/cadastros';
import { criarConvite, listarConvites, revogarConvite } from '../../../dados/convites';
import { linkConvite, mensagemWhatsApp, statusConvite, urlWhatsApp } from '../../../dominio/convites';
import type { Convite, Nivel } from '../../../dominio/tipos';

export default function Convites() {
  const [niveis, setNiveis] = useState<Nivel[]>([]);
  const [convites, setConvites] = useState<Convite[]>([]);
  const [nivelId, setNivelId] = useState(3);
  const [validade, setValidade] = useState(7);
  const [maxUsos, setMaxUsos] = useState('');
  const recarregar = () => listarConvites().then(setConvites);
  useEffect(() => { listarNiveis().then(setNiveis); recarregar(); }, []);

  const nomeNivel = (id: number) => niveis.find((n) => n.id === id)?.nome ?? '';
  const link = (c: Convite) => linkConvite(c.token, location.origin, import.meta.env.BASE_URL);
  const ehEdicao = niveis.find((n) => n.id === nivelId)?.tipo === 'edicao';

  async function gerar(e: FormEvent) {
    e.preventDefault();
    await criarConvite({ nivel_id: nivelId, validade_dias: validade, max_usos: maxUsos ? Number(maxUsos) : null });
    setMaxUsos(''); recarregar();
  }

  return (
    <section>
      <h1 style={{ fontSize: '1.3rem' }}>Convites</h1>
      <form onSubmit={gerar}>
        <label>Perfil
          <select value={nivelId} onChange={(e) => setNivelId(Number(e.target.value))}>
            {niveis.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
          </select>
        </label>
        {ehEdicao ? <p className="aviso">Convite de Edição vale para 1 pessoa e expira em 24h.</p> : <>
          <label>Validade (dias)<input type="number" min={1} max={90} value={validade} onChange={(e) => setValidade(Number(e.target.value))} /></label>
          <label>Limite de cadastros (vazio = sem limite)<input type="number" min={1} value={maxUsos} onChange={(e) => setMaxUsos(e.target.value)} /></label>
        </>}
        <button>Gerar convite</button>
      </form>
      {convites.map((c) => {
        const st = statusConvite(c, new Date());
        return (
          <div key={c.id} className="item" style={{ background: '#fff', padding: '.6rem', borderRadius: 6, margin: '.5rem 0' }}>
            <strong>{nomeNivel(c.nivel_id)}</strong> · {st} · {c.usos}{c.max_usos ? `/${c.max_usos}` : ''} cadastros ·
            expira {new Date(c.expira_em).toLocaleString('pt-BR')}
            {st === 'ativo' && (
              <div style={{ display: 'flex', gap: '.4rem', marginTop: '.4rem', flexWrap: 'wrap' }}>
                <button className="secundario" onClick={() => navigator.clipboard.writeText(link(c))}>Copiar link</button>
                <a href={urlWhatsApp(mensagemWhatsApp(link(c), nomeNivel(c.nivel_id)))} target="_blank" rel="noreferrer">
                  <button className="secundario" type="button">Enviar no WhatsApp</button>
                </a>
                <button className="secundario" onClick={async () => { await revogarConvite(c.id); recarregar(); }}>Revogar</button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
