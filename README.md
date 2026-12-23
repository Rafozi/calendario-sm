# Calendário Samaúma

Calendário compartilhado do Núcleo Samaúma. App instalável (PWA) publicado no GitHub Pages, com banco no Supabase.

- App: https://nucleo-samauma.github.io/calendario-sm/
- Quatro níveis de acesso (Edição, Visualização Total, Parcial 1 e Parcial 2), com entrada por convite.
- As regras do calendário ("premissas") ficam no banco e o **Gerar** sugere as sessões do ano no próprio navegador.

## Rodar no computador
```bash
npm ci
```
```bash
npm run dev
```
Copie o `.env.example` para `.env.local` e preencha com as chaves do projeto de testes (ver `docs/operacao/supabase.md`).

## Testes
```bash
npm test
```
```bash
npm run test:integracao
```
```bash
npm run test:e2e -- --workers=1
```
Os dois últimos usam o banco de testes (`.env.test`).

## Onde está cada coisa
- `src/dominio`: regras e cálculos, sem rede nem tela (motor do Gerar, validador, calculadoras de datas).
- `src/dados`: leitura e gravação no Supabase.
- `src/app`: telas.
- `supabase/migrations`: estrutura e regras de acesso do banco.
- `docs/operacao`: publicação (`ci.md`), banco (`supabase.md`), versão (`versao.md`) e backup (`backup.md`).
- `docs/auditoria`: relatórios das auditorias.
