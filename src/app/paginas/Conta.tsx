import { useCallback, useEffect, useState } from 'react';
import {
  ativarBiometria, listarBiometrias, removerBiometria, suportaBiometria, type AparelhoBiometria,
} from '../../dados/biometria';
import { useSessao } from '../sessao';
import { useConfirmacao } from '../componentes/Confirmacao';

const dataBR = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

export default function Conta() {
  const { usuario, nivel, sair } = useSessao();
  const [suporta, setSuporta] = useState<boolean | null>(null);
  const [aparelhos, setAparelhos] = useState<AparelhoBiometria[]>([]);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [dialogo, confirmar] = useConfirmacao();
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try { setAparelhos(await listarBiometrias()); }
    catch (e) { setErro((e as Error).message); }
  }, []);

  useEffect(() => {
    suportaBiometria().then((s) => { setSuporta(s); if (s) carregar(); });
  }, [carregar]);

  async function ativar() {
    setOcupado(true); setErro(''); setOk('');
    try {
      await ativarBiometria();
      await carregar();
      setOk('Biometria ativada. Da próxima vez toque em "Entrar com biometria".');
    } catch (e) { setErro((e as Error).message); }
    setOcupado(false);
  }

  async function remover(id: string) {
    const sim = await confirmar({ titulo: 'Remover a biometria deste aparelho?', texto: 'Para entrar de novo por aqui, use o e-mail e a senha.', acao: 'Remover biometria' });
    if (!sim) return;
    setErro(''); setOk('');
    try { await removerBiometria(id); await carregar(); }
    catch (e) { setErro((e as Error).message); }
  }

  return (
    <section className="conta">
      {dialogo}
      <h1>Minha conta</h1>
      <dl className="cartao">
        <dt>Nome</dt><dd>{usuario?.nome}</dd>
        <dt>Nível</dt><dd>{nivel?.nome}</dd>
      </dl>

      <h2>Biometria</h2>
      {suporta === false && <p>Este aparelho ou navegador não oferece biometria. Use e-mail e senha.</p>}
      {suporta && (
        <>
          {aparelhos.length > 0 && <ul className="aparelhos lista-linhas">
            {aparelhos.map((a) => (
              <li key={a.id}>
                <span>
                  <strong>{a.nome || 'Aparelho sem nome'}</strong>
                  <small> · ativada em {dataBR(a.criadaEm)}{a.usadaEm && ` · último uso ${dataBR(a.usadaEm)}`}</small>
                </span>
                <button type="button" className="secundario" onClick={() => remover(a.id)}>Remover</button>
              </li>
            ))}
          </ul>}
          <button type="button" onClick={ativar} disabled={ocupado}>Ativar biometria neste aparelho</button>
        </>
      )}
      {ok && <p className="ok">{ok}</p>}
      {erro && <p className="erro">{erro}</p>}

      <p><button type="button" className="secundario" onClick={sair}>Sair</button></p>
    </section>
  );
}
