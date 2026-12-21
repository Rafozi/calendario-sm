import { useState } from 'react';
import { listarAniversarios, listarTipos } from '../../../dados/cadastros';
import { gravarInformacoes } from '../../../dados/registros';
import { informacoesDoAno } from '../../../dominio/calculadoras/informacoesDoAno';
import { deISO, hojeBrasil } from '../../../dominio/datas';
import { Voltar } from '../../componentes/Voltar';
import { comRede, mensagemDeFalha } from '../../erroDeRede';

const ANO_MIN = 2024;
const ANO_MAX = 2100;

export default function Informacoes() {
  // texto, não número: o campo vazio é vazio (antes virava 0, e o botão dizia "Gerar informações de 0")
  const [texto, setTexto] = useState(String(deISO(hojeBrasil()).ano + 1));
  const ano = /^\d{4}$/.test(texto.trim()) ? Number(texto) : null;
  const anoValido = ano !== null && ano >= ANO_MIN && ano <= ANO_MAX;
  const [resultado, setResultado] = useState('');
  const [erro, setErro] = useState('');
  const [gerando, setGerando] = useState(false);
  async function gerar() {
    // o min/max do campo é só uma dica do navegador (o campo não está num formulário): a faixa é conferida aqui
    if (!anoValido) return;
    setGerando(true); setResultado(''); setErro('');
    try {
      const [tipos, anivs] = await comRede(() => Promise.all([listarTipos(), listarAniversarios()]));
      const infos = informacoesDoAno(ano, anivs);
      const novas = await gravarInformacoes(infos, tipos);
      setResultado(`${novas} informações adicionadas (${infos.length - novas} já existiam).`);
    } catch (e) {
      setErro(mensagemDeFalha(e, 'Não foi possível gerar as informações. Tente de novo.'));
    } finally { setGerando(false); }
  }
  return (
    <section>
      <Voltar para="/mais" />
      <h1>Gerar informações do ano</h1>
      <p>Cria fases da lua, feriados nacionais, datas comemorativas e aniversários. Pode rodar de novo: nada é duplicado.</p>
      <label>Ano
        <input type="number" inputMode="numeric" min={ANO_MIN} max={ANO_MAX} value={texto} aria-invalid={!anoValido}
          aria-describedby="ano-faixa" onChange={(e) => { setTexto(e.target.value); setResultado(''); setErro(''); }} />
      </label>
      <p id="ano-faixa" className={anoValido ? 'sutil' : 'erro'} role={anoValido ? undefined : 'alert'}>
        {anoValido ? `De ${ANO_MIN} a ${ANO_MAX}.` : `Informe um ano de ${ANO_MIN} a ${ANO_MAX}.`}
      </p>
      <button type="button" className="mt-1" onClick={gerar} disabled={gerando || !anoValido}>
        {gerando ? 'Gerando…' : anoValido ? `Gerar informações de ${ano}` : 'Gerar informações'}
      </button>
      {resultado && <p className="retorno" role="status">{resultado}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </section>
  );
}
