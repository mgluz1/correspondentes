# GELIC Correspondentes

Controle interno da GoiásFomento em Next.js, TypeScript, Tailwind, Drizzle, PostgreSQL e ExcelJS. Identidade visual e marca provenientes de mgluz1/tiradordecertidoes.

## Desenvolvimento

Use Node 24 e npm ci. Configure no servidor as variáveis de .env.example, por exemplo em .env.local (ignorado pelo Git). Não use o prefixo NEXT_PUBLIC_.

- DATABASE_URL recebe a URL PostgreSQL da branch de desenvolvimento do Neon gelic-correspondentes com TLS. Use uma conexão de banco, não a chave de administração do Neon.
- FICHARIO_API_KEY recebe o token do Fichário e é opcional. Permita HTTPS para fichario.app. O servidor consulta GET /api/v1/cnpj/{cnpj} com Bearer e lê razao_social. Sem a chave, ou se o Fichário não responder, o servidor consulta a BrasilAPI (GET https://brasilapi.com.br/api/cnpj/v1/{cnpj}, sem chave, dado público da Receita Federal) e permita HTTPS para brasilapi.com.br. Se nenhuma fonte responder, digite o nome. Confirme com o órgão se o envio do CNPJ à BrasilAPI é aceitável.
- Acesso direto sem login. Restrinja o serviço à rede interna ou a um proxy de acesso autorizado. Qualquer pessoa com acesso pode consultar, exportar, alterar e excluir registros. O histórico não identifica usuários.
- GELIC_IMPORT fica desabilitada. Somente com autorização do órgão defina o valor enabled no servidor responsável pela importação. Desative novamente após conferir o resultado.

Execute npm run db para criar as tabelas na base escolhida, depois npm run dev. Para validar a compilação use npm run build. A publicação requer autorização, HTTPS e configurações próprias. Não use variáveis GELIC_TEST_* ou GELIC_MOCK_URL em produção.

## Rotina

A tela tem duas abas: Correspondentes (empresas, com CNPJ) e Termos de Adesão (municípios, com processo de 15 dígitos). Cada aba tem contadores, pesquisa e situação próprios, e Novo registro abre o formulário do tipo da aba ativa. A exportação continua em um único XLSX com os dois blocos.

Cole o CNPJ numérico com ou sem máscara. A entrada usa o dia de Brasília. Uma empresa pode retornar em datas diferentes. O mesmo CNPJ na mesma data é considerado duplicado. Processos municipais usam o número único de 15 dígitos. Concluir registra a data no controle local, sem transmitir ao SEI. Limpe a conclusão em Editar para reabrir. O histórico guarda os valores anteriores inclusive após exclusão.

A exportação inclui todos os registros, independentemente dos filtros. O XLSX tem uma aba Planilha1, com NOME DA EMPRESA, CNPJ, DATA DE ENTRADA e DATA DE CONCLUSÃO NO SEI. O segundo bloco MUNICÍPIO / PROCESSO começa na linha 43 ou depois da lista de empresas. Datas aceitam células Excel e texto dd/mm/aaaa ou dd-mm-aaaa. A prévia mostra inversões de datas legadas antes de confirmar. Duplicatas são ignoradas sem atualizar registros existentes. A importação é transacional, limitada a 2 MB e 5.000 linhas.

## Teste isolado

Com PostgreSQL local descartável e Chromium disponíveis, execute npm run build e depois GELIC_TEST_SOCKET=/caminho/do/socket/.s.PGSQL.5432 npm test. O teste usa o banco postgres com o usuário local, cria e remove um esquema aleatório, inicia o Next na porta 3579 e um Fichário simulado na 3580. Use CHROMIUM_PATH para mudar /usr/bin/chromium. Nenhuma chamada ao Neon, ao Fichário ou à BrasilAPI reais é necessária: tests/lookup.mjs cobre o fallback com servidores simulados nas portas 3591 a 3594. Não use GELIC_MOCK_BRASIL_URL em produção.
