# Continuação do GELIC Correspondentes

Atue como desenvolvedor responsável pelo projeto mgluz1/correspondentes. Responda em português. Continue a implementação existente e priorize entregar uma prévia privada funcional na Vercel, com dados fictícios. Leia README.md, .env.example, package.json, app/api/route.ts, database.mjs, schema.sql e tests/flow.mjs. Confira a branch e o estado do Git antes de mudar arquivos.

## Estado e decisões

A aplicação da GoiásFomento usa Next.js, TypeScript, Tailwind, PostgreSQL, Drizzle e ExcelJS. Preserve a identidade visual de mgluz1/tiradordecertidoes. Já existem painel, busca, filtros, ordenação, cadastro, edição, exclusão, conclusão local no SEI, histórico e importação e exportação XLSX. A conclusão não envia dados ao SEI.

O usuário dispensou login e senha na aplicação. Não exija GELIC_USERS. O histórico não identifica pessoas. Proteja o painel e a API na infraestrutura. Qualquer pessoa que alcance a aplicação pode alterar os registros.

Mantenha os dois blocos do Excel, empresa com CNPJ e município com processo de 15 dígitos. Empresas podem ter entradas em datas diferentes. O mesmo CNPJ na mesma data é tratado como duplicado. O processo municipal é único. A prévia alerta sobre datas legadas invertidas e permite preservá-las. Use apenas arquivos sintéticos.

## Próximas ações

1. Verifique a compilação com Node 24, npm ci e npm run build. Para repetir o teste de navegador, siga a seção de teste isolado do README. Use um PostgreSQL local descartável, GELIC_TEST_SOCKET apontando para o arquivo de socket e Chromium. O teste usa um esquema temporário e simula o Fichário.
2. Verifique as integrações no ambiente atual. O ambiente anterior bloqueou a Vercel com HTTP 403. Não houve deploy confirmado nem validação ao vivo do Neon ou do Fichário. Não presuma que credenciais estejam disponíveis. Nunca exiba segredos, grave valores no Git ou peça tokens pelo chat.
3. No Neon, confirme o projeto gelic-correspondentes e uma branch isolada de desenvolvimento sem dados reais. Configure DATABASE_URL no servidor com TLS. Confira o destino antes de executar npm run db. Valide leitura e gravação com dados fictícios e confira o histórico.
4. Configure FICHARIO_API_KEY somente no servidor. Valide GET https://fichario.app/api/v1/cnpj/{cnpj} com Bearer e o campo razao_social usando um CNPJ de exemplo da documentação. Verifique também o preenchimento manual quando o serviço falhar.
5. Confira a conta e o projeto na Vercel. Antes de enviar o código, confirme que a prévia terá proteção de acesso e que a operação não promoverá produção automaticamente. Configure as variáveis no escopo Preview. Não envie GELIC_TEST_SOCKET, GELIC_TEST_SCHEMA, GELIC_MOCK_URL ou tokens administrativos ao runtime. Mantenha GELIC_IMPORT=disabled. Se a proteção não estiver disponível, informe o bloqueio antes de expor qualquer rota.
6. Valide que visitantes sem autorização não acessam o painel nem /api. Teste o fluxo autorizado, a persistência após recarregar e a exportação. Entregue a URL privada verificada, os testes executados e as pendências. Se houver bloqueio, descreva a ação mínima necessária.

A publicação em produção e a importação de dados reais continuam condicionadas à autorização expressa do órgão. Não execute nenhuma delas nesta etapa.

## Estado verificado em 17/12/2026 (sessão de continuação)

- Build com `npm ci` e `npm run build` OK (verificado em Node 22; o projeto Vercel usa 24.x). `npm test` passou com PostgreSQL 16 local descartável, Chromium e Fichário simulado. Para rodar, o papel do usuário do sistema precisa existir no PostgreSQL de teste.
- Neon: projeto `gelic-correspondentes` (`wandering-shape-38513509`). A branch `production` está vazia e não deve receber dados nesta etapa. A branch `desenvolvimento` (`br-fancy-hall-b68ql611`) tem o `schema.sql` aplicado e um registro fictício de teste (EMPRESA FICTÍCIA, CNPJ de exemplo), que pode ser removido pelo painel. Leitura, gravação e a unicidade de CNPJ + data foram conferidas por SQL. O `DATABASE_URL` usa o papel dono da branch; troque por um papel restrito antes de abrir o uso.
- Vercel: projeto `gelic-correspondentes` (`prj_ayDRnFs6sMpyJajQRkKcHCTXHAaa`), Vercel Authentication em todos os deployments, Node 24.x, ignored build step que cancela qualquer build com `VERCEL_ENV=production`. Variáveis no escopo Preview: `DATABASE_URL` (sensível) e `GELIC_IMPORT=disabled`. O primeiro deploy do projeto foi marcado como produção e cancelado pelo bloqueio, sem build nem publicação. O deploy Preview da branch `claude/laughing-cori-vwpxb6` está READY e a página inicial responde 200 com acesso autorizado.
- Consulta de CNPJ: o servidor tenta o Fichário (se houver `FICHARIO_API_KEY`) e cai para a BrasilAPI, sem chave. Se nenhuma responder, o nome é digitado. `tests/lookup.mjs` cobre os cenários. A `FICHARIO_API_KEY` foi salva só no escopo Production; para o Fichário valer no Preview, ela precisa ser movida para Preview no painel da Vercel.
- Pendente: validação ao vivo do fluxo (cadastro, recarga, exportação) e do bloqueio de visitantes anônimos em `/` e `/api`, porque o ambiente da sessão não alcançou `vercel.app` nem `neon.tech`. Faça-a com a conta autorizada.
- Produção e importação de dados reais seguem não autorizadas.

## Importação autorizada (17/12/2026)

- Com autorização informada pelo responsável, a planilha de correspondentes foi importada para a branch `desenvolvimento` do Neon, pelo mesmo leitor `lib/excel.ts` (47 linhas: 35 empresas e 12 municípios; 12 concluídos). A branch `production` do Neon continua sem tabelas e sem dados.
- Uma conclusão legada anterior à entrada (TERMO DE ADESÃO ABADIÂNIA) foi preservada, conforme as regras do sistema. Datas de outras linhas podem ter dia e mês trocados na origem e merecem conferência humana.
- A planilha original não faz parte do repositório (`*.xlsx` está no `.gitignore`). `GELIC_IMPORT` continua `disabled`.
- Restam na branch dois registros que não vêm da planilha: um teste fictício feito pelo agente (id 1) e um cadastro feito pela aplicação em 17/12 (id 3). Ambos podem ser removidos pela tela.

## Publicação em produção (17/12/2026)

- Os dois registros de teste da branch `desenvolvimento` foram excluídos pela rotina do sistema. A branch ficou com os 47 registros da planilha.
- Com autorização expressa do órgão, a branch `production` do Neon recebeu o `schema.sql`, os mesmos 47 registros (35 empresas e 12 municípios; 12 concluídos) e o papel restrito `gelic_app` (leitura e escrita nas duas tabelas, sem criar objetos). O `DATABASE_URL` de produção usa esse papel.
- Variáveis no escopo Production da Vercel: `DATABASE_URL` (sensível), `GELIC_IMPORT=disabled` e `FICHARIO_API_KEY`. O Preview segue com a branch `desenvolvimento`.
- O bloqueio de build de produção foi removido. A `main` recebeu o commit `7b213d2` e a Vercel publicou o deployment de produção, que ficou READY e recebeu os domínios do projeto. A Vercel Authentication continua ativa em todos os deployments (confirmada após a publicação).
- Acesso: no plano Hobby só a conta dona do projeto passa pela Vercel Authentication. Para liberar colegas, é preciso convidá-los em um plano pago ou colocar a aplicação atrás de um proxy do órgão. O app não tem login: quem alcança a aplicação vê e altera os registros reais.
- Reversão: promova um deployment anterior pela Vercel (rollback). Dados: a branch `production` do Neon permite restaurar a um instante anterior.
- Pendente: validar ao vivo, com a conta autorizada, o cadastro, a recarga, a exportação e o bloqueio de visitantes anônimos em `/` e `/api`; revisar datas possivelmente invertidas (dia e mês) vindas da planilha; manter `GELIC_IMPORT=disabled`.

## Link público (18/12/2026)

- A pedido do responsável, a Vercel Authentication passou de "todos os deployments" para a proteção padrão (`prod_deployment_urls_and_all_previews`). O domínio de produção `https://gelic-correspondentes.vercel.app` ficou público. Os Previews e as URLs individuais de cada deployment continuam exigindo login na Vercel.
- O app não tem login: qualquer pessoa com o link vê, altera, exclui e exporta os registros reais. O histórico registra tudo como "Acesso sem login".
- Para voltar a fechar, defina a proteção de novo como "todos os deployments" nas configurações de Deployment Protection do projeto.

## Módulo de contratos (18/12/2026)

- A pedido do responsável, a "Planilha de Relação de Contratos, Termos Aditivos e Convênios - 2026" foi adaptada ao sistema: área Contratos com abas Contratos, Aditivos e Convênios, filtro por vigência, alertas de vencimento (90 dias), formulário com CNPJ automático e cálculo dos dias de tramitação. A planilha continua no Excel: Exportar gera o XLSX no layout original.
- Arquivos: lib/contracts.ts (modelo, sem ExcelJS, usado no cliente), lib/contracts-sheet.ts (leitura e escrita do XLSX, só servidor), app/api/contracts/route.ts, app/contracts.tsx, tabela gelic_contracts em schema.sql, teste tests/contracts.mjs com dados fictícios.
- A planilha real foi lida apenas em prévia local, sem gravar em banco: 80 linhas (43 contratos, 35 aditivos, 2 convênios), com 12 valores em texto, 6 vigências em texto, 7 tramitações com data final anterior à inicial, várias contagens de dias divergentes das datas e 2 CNPJs fora do padrão. O arquivo não está no repositório.
- Pendente, com autorização: aplicar schema.sql nas branches desenvolvimento e production do Neon (cria só gelic_contracts; o papel gelic_app precisa de grant na tabela e na sequência), importar a planilha real e publicar na main. Lembrar que o domínio de produção é público e sem login: os contratos ficariam visíveis para quem tiver o link.

## Importação e publicação dos contratos (18/12/2026)

- Com autorização expressa do responsável, a branch `production` do Neon recebeu a tabela `gelic_contracts`, os grants do papel `gelic_app` (tabela e sequência) e os 80 registros da planilha real (43 contratos, 35 aditivos, 2 convênios), cada um com entrada "Importação" no histórico. A branch `desenvolvimento` tem a tabela vazia.
- O módulo foi publicado na `main`. As inconsistências da planilha de origem continuam como estavam e devem ser revisadas pela tela.

## Fase 1: acesso com login (18/12/2026)

- Contexto de produto: `GELIC-Correspondentes-contexto.md` (v1.1), com portal público, painel privado, documentos e acompanhamento em quatro fases. O `DOCUMENTOS.pdf` de exemplo tem documentos pessoais: não entra no repositório nem em testes.
- Implementado: login por e-mail e senha, sessão em cookie, perfis `admin` e `analista`, convites com código de primeiro acesso, redefinição, desativação, troca de senha, bloqueio por tentativas e histórico com o nome de quem agiu. Arquivos: `lib/auth.ts`, `app/api/auth`, `app/api/users`, `app/account.tsx`; tabelas `gelic_users` e `gelic_sessions` no `schema.sql`; teste `tests/auth.mjs`. Os demais testes entram com um administrador fictício (`tests/support/session.mjs`).
- Instalação: o primeiro administrador é criado na tela de entrada com `GELIC_SETUP_CODE`, que o responsável define no servidor.
- Login simplificado (provisório, pedido pelo usuário): no Preview (`VERCEL_ENV=preview`) o primeiro administrador é criado sem código. Produção continua exigindo `GELIC_SETUP_CODE`. Ver `openInstall()` em `lib/auth.ts` e `tests/preview-login.mjs`.
- Para ativar na produção é preciso, nesta ordem: aplicar as duas tabelas novas no Neon (`production` e `desenvolvimento`) com permissão para `gelic_app`, definir `GELIC_SETUP_CODE` na Vercel (Production e Preview) e publicar a `main`. Até o administrador ser criado o sistema não abre a ninguém.
- Fora desta fase: envio de e-mail (a entrega do código é manual), autenticação em dois fatores e registro de entradas e saídas no histórico.

## Portal público de correspondentes (18/12/2026)

Pedido do usuário: deixar o login para depois e focar nas telas, principalmente o portal público.

- Feito na branch de trabalho (Preview), **fora do `main`**: `app/portal/` (início, `solicitar`, `sei`, `acompanhar`),
  `lib/portal.ts` (validação e listas preliminares), `app/api/portal/route.ts` (somente `op=submit`),
  tabela `gelic_requests` em `schema.sql` e `tests/portal.mjs` (porta 3597).
- A tabela `gelic_requests` foi aplicada na branch Neon `desenvolvimento`. **Não** foi aplicada em produção.
- O login (Fase 1) segue pronto e também fora do `main`. Produção continua pública e sem login. Para ativá-lo:
  o usuário define `GELIC_SETUP_CODE` (Sensível) na Vercel, publica `main` e cria o primeiro administrador.
- Pendente: tela interna "Solicitações" no painel, upload de documentos com armazenamento privado, envio de e-mail
  (verificação e avisos) e acompanhamento por link seguro ou código temporário (Fases 3 e 4).
- Antes de abrir ao público: GELIC valida as listas de documentos, a GoiásFomento autoriza o texto e a abertura,
  e produção recebe a tabela `gelic_requests` com permissões para `gelic_app`.
- Cuidado com nomes de classe CSS: `.bar` e `.progress` já existem no painel (por isso o portal usa `.pbar` e
  `.pstages`, sempre dentro de `.portal`).

## Tela de Solicitações no painel (18/12/2026)

- Feito na branch de trabalho (Preview), **fora do `main`**: `app/requests.tsx`, `app/api/requests/route.ts`,
  `lib/requests-db.ts` (tabelas Drizzle compartilhadas com a rota pública), regras de fluxo em `lib/portal.ts`,
  colunas novas em `gelic_requests` e a tabela `gelic_request_events` em `schema.sql`, e `tests/requests.mjs`
  (porta 3598). A rota pública do portal continua só com `op=submit`.
- Decisões: a trilha das solicitações fica em `gelic_request_events` (não em `gelic_history`, para não misturar com
  o renderizador do histórico geral); o texto das observações não entra na trilha; quem inicia a análise assume a
  solicitação se ela estiver sem responsável.
- O histórico geral (botão "Histórico") ainda **não** mostra os eventos das solicitações.
- Aplicado na branch Neon `desenvolvimento`; **não** aplicado em produção (a tabela `gelic_requests` também ainda não
  existe lá).
- Pendente: cadastro manual de solicitação recebida por outro canal, ligação com a aba Correspondentes ao concluir,
  upload e conferência de documentos (Fase 3), e-mails e acompanhamento do interessado (Fase 4).

## Publicação em produção de login, portal e Solicitações (22/12/2026)

Autorizada pelo usuário ("pode publicar tudo"). As seções acima que dizem "fora do `main`" ficaram para trás.

- Publicado no `main`: login no painel, portal público (`/portal`), tela de Solicitações e os botões para ver o portal
  (cabeçalho do painel e tela de entrada).
- Neon `production`: criadas `gelic_requests` e `gelic_request_events`, com o mínimo de permissão para `gelic_app`
  (solicitações: ler, incluir e alterar; trilha: ler e incluir).
- Administrador de produção: a conta criada pelo usuário no Preview foi copiada para `production` (mesmo e-mail e senha).
  `GELIC_SETUP_CODE` não está definido e não é necessário enquanto houver usuário.
- O portal está aberto na internet e grava o que for enviado. O aviso "não envie dados reais" continua: faltam a
  autorização da GoiásFomento e a validação das listas de documentos pela GELIC.

## Solicitação concluída vira cadastro (22/12/2026)

- Publicado no `main` em 22/12/2026, com autorização do usuário. Sem mudança de banco.
- Regra em `lib/records-db.ts` (`registerConcluded`), usada por `app/api/requests` (`move` para concluída e `op=register`
  para concluídas sem cadastro). Nome sugerido em `lib/portal.ts` (`recordName`). Testes em `tests/requests.mjs`.

## Visual do portal e do acesso (22/12/2026)

- `app/tiles.tsx`: símbolo da GoiásFomento em SVG, traçado de `public/goias.png`, nas cores da marca. Aparece no início do portal e na tela de entrada; é decorativo (`aria-hidden`).
- Início do portal: título maior, símbolo ampliado no lugar do gradiente, passos em lista numerada no lugar dos quatro cartões. Textos mantidos.
- "Acompanhar" alinhado à esquerda; barra de etapas do formulário enche ao avançar; botões respondem ao clique.
- Só CSS: nenhuma biblioteca de animação foi instalada, e `prefers-reduced-motion` desliga tudo.

## Acesso único `gelic` (22/12/2026)

Pedido do usuário: um login só, usuário `gelic`, mantendo a senha dele. Substitui as seções acima sobre convites e e-mail.

- Removidos: código de primeiro acesso, tela Usuários e `/api/users`. Só `gelic` entra (`LOGIN` em `lib/auth.ts`).
- Em cada banco: `update gelic_users set email = 'gelic', name = 'GELIC'` na conta existente; a senha não muda.
- O código e essa troca vão juntos: com o código novo e o banco antigo, ninguém entra.

## Portal sem prefeitura e tela Correspondentes (22/12/2026)

- `portalKinds` em `lib/portal.ts`: o portal oferece só Empresa e Associação ou outra entidade, e o servidor recusa `municipio`. O tipo continua existindo para pedidos já recebidos; termos de adesão entram pelo painel.
- Correspondentes: filtro ao lado da pesquisa, situação e data de conclusão na mesma coluna, 25 linhas por página, copiar CNPJ ou processo.
- Pesquisa ignora acentos e avisa quando há resultado na outra aba.
- Concluir pede a data (hoje já preenchida); a API usa `done` se vier, senão hoje.

## Navegação em duas barras (22/12/2026)

Referência visual: Tirador de Certidões.

- Barra principal (`.topbar`): Correspondentes e Contratos em pílula centralizada; Ver portal, Histórico e Conta à direita.
- Sub-barra (`app/subnav.tsx`): Correspondentes, Termos de Adesão e Solicitações na mesma área; em Contratos, os três tipos de instrumento. Substitui os títulos grandes; as ações ficam à direita.
- Endereços: `#correspondentes`, `#termos`, `#solicitacoes`, `#contratos`.
- `/api/requests?op=count` devolve só o total em aberto, para o contador da sub-barra.
- Filtros ficam ao lado da pesquisa nas três telas; a pendência mais antiga voltou a ser texto.
