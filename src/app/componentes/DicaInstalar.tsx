import { Smartphone } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useInstalacao } from '../instalacao';

const CHAVE = 'calmr:dica-instalar-fechada';

export default function DicaInstalar() {
  const { instalado, sistema, instalar } = useInstalacao();
  const [fechada, setFechada] = useState(() => localStorage.getItem(CHAVE) === '1');
  const ios = sistema === 'ios';

  if (instalado || fechada || (!ios && !instalar)) return null;
  const fechar = () => { localStorage.setItem(CHAVE, '1'); setFechada(true); };
  return (
    <div className="faixa instalar">
      <Smartphone aria-hidden />
      <span>
        {ios ? 'Para instalar: toque em Compartilhar e depois em "Adicionar à Tela de Início".' : 'Instale o Calendário Samaúma no seu celular.'}
        {' '}<Link to="/instalar">Ver o passo a passo</Link>
      </span>
      {instalar && <button type="button" className="pequeno" onClick={instalar}>Instalar</button>}
      <button type="button" className="secundario pequeno" onClick={fechar}>Fechar</button>
    </div>
  );
}
