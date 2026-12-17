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
