import { WifiOff } from 'lucide-react';

export default function AvisoOffline({ desde }: { desde: string | null }) {
  if (!desde) return null;
  const quando = new Date(desde).getTime() === 0 ? 'sem dados salvos' : `atualizado em ${new Date(desde).toLocaleString('pt-BR')}`;
  return <p className="aviso"><WifiOff aria-hidden /><span>Sem conexão. Mostrando a última versão ({quando}).</span></p>;
}
