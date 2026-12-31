# Garage

PWA em português brasileiro para cuidar da manutenção do carro particular. Da mesma família de Workout, Groceries e Financial.

## Desenvolver
Node 22.19+, npm. Execute `npm ci`, `npm run dev`. O modo local usa SQLite isolado em `.local/` e identidade fictícia; não acessa dados de produção. `npm run typecheck`, `npm test`, `npm run build`.

## Publicar na Cloudflare
A infraestrutura é independente dos demais apps: Worker garage, D1 garage-db, domínio garage.marcelobiondo.com.br.
1. Configure um aplicativo Cloudflare Access self-hosted para este domínio, reutilizando somente as políticas de usuários autorizados pretendidas.
2. Configure no Worker `ACCESS_TEAM_DOMAIN` (URL HTTPS do time Cloudflare Access), `ACCESS_AUD` (audience deste aplicativo), e opcionalmente `PROFILE_NAMES` (JSON email -> nome). Não publique valores pessoais ou credenciais no Git.
3. Aplique as migrações no D1: `npm run db:remote`. Build e publicação: `npm run build && npm run deploy`. No Workers Builds, use o mesmo build e o deploy command `npm run db:remote && npm run deploy`. A API recusa acesso sem JWT válido específico do app. Sem configuração, falha de forma fechada.
4. Verifique a política Access e a proteção de /api/bootstrap, teste o login e habilite push no aparelho. Cron diário 12:00 UTC (09:00 São Paulo). Sem notificações por padrão. A ativação e o teste são iniciados pelo usuário no menu de preferências.

## Decisões
Manutenção por tempo (dias) e/ou km, o limite que chegar primeiro. A partir da última execução registrada no plano, os prazos são recalculados. O usuário define os intervalos segundo o manual; não há valores padrão universais. A quilometragem estimada tem indicação explícita e não dispara vencimento; alertas por km usam apenas leitura real. Lembretes próximos: até 7 dias ou 500 km. Lembrete diário deduplicado por plano, ciclo, estado e dispositivo. O PWA requer conexão para acessar dados; o service worker não armazena dados privados offline.
