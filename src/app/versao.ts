// O contrato de versão mora em `src/dados/versao.ts`: é lá que se mudam VERSAO_APP e VERSAO_BANCO_ESPERADA.
// Este arquivo só repassa, para as telas e os testes que já importavam daqui.
export * from '../dados/versao';
