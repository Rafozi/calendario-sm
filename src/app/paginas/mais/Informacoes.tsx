import { useState } from 'react';
import { listarAniversarios, listarTipos } from '../../../dados/cadastros';
import { gravarInformacoes } from '../../../dados/registros';
import { informacoesDoAno } from '../../../dominio/calculadoras/informacoesDoAno';
import { deISO, hojeBrasil } from '../../../dominio/datas';
import { Voltar } from '../../componentes/Voltar';

export default function Informacoes() {
  const [ano, setAno] = useState(deISO(hojeBrasil()).ano + 1);
  const [resultado, setResultado] = useState('');
  const [erro, setErro] = useState('');
  const [gerando, setGerando] = useState(false);
  async function gerar() {
    setGerando(true); setResultado(''); setErro('');
    try {
      const [tipos, anivs] = await Promise.all([listarTipos(), listarAniversarios()]);
      const infos = informacoesDoAno(ano, anivs);
      const novas = await gravarInformacoes(infos, tipos);
      setResultado(`${novas} informações adicionadas (${infos.length - novas} já existiam).`);
    } catch {
      setErro(navigator.onLine ? 'Não foi possível gerar as informações. Tente de novo.' : 'Sem conexão. Tente de novo quando a internet voltar.');
    } finally { setGerando(false); }
  }
  return (
    <section>
      <Voltar para="/mais" />
      <h1>Gerar informações do ano</h1>
      <p>Cria fases da lua, feriados nacionais, datas comemorativas e aniversários. Pode rodar de novo: nada é duplicado.</p>
      <label>Ano<input type="number" min={2024} max={2100} value={ano} onChange={(e) => setAno(Number(e.target.value))} /></label>
      <button type="button" className="mt-1" onClick={gerar} disabled={gerando}>{gerando ? 'Gerando…' : `Gerar informações de ${ano}`}</button>
      {resultado && <p className="retorno" role="status">{resultado}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </section>
  );
}
