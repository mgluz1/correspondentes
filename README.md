# GELIC Correspondentes

Controle interno da GoiásFomento em Next.js, TypeScript, Tailwind, Drizzle, PostgreSQL e ExcelJS. Identidade visual e marca provenientes de mgluz1/tiradordecertidoes.

## Desenvolvimento

Use Node 24 e npm ci. Configure no servidor as variáveis de .env.example, por exemplo em .env.local (ignorado pelo Git). Não use o prefixo NEXT_PUBLIC_.

- DATABASE_URL recebe a URL PostgreSQL da branch de desenvolvimento do Neon gelic-correspondentes com TLS. Use uma conexão de banco, não a chave de administração do Neon.
- FICHARIO_API_KEY recebe o token do Fichário e é opcional. Permita HTTPS para fichario.app. O servidor consulta GET /api/v1/cnpj/{cnpj} com Bearer e lê razao_social. Sem a chave, ou se o Fichário não responder, o servidor consulta a BrasilAPI (GET https://brasilapi.com.br/api/cnpj/v1/{cnpj}, sem chave, dado público da Receita Federal) e permita HTTPS para brasilapi.com.br. Se nenhuma fonte responder, digite o nome. Confirme com o órgão se o envio do CNPJ à BrasilAPI é aceitável.
- Acesso com login. Só funcionários cadastrados entram; veja a seção Acesso e perfis.
- GELIC_SETUP_CODE é o código de instalação do primeiro administrador. Defina um valor longo e próprio no servidor (nunca no Git) e remova-o depois da instalação.
- GELIC_IMPORT fica desabilitada. Somente com autorização do órgão defina o valor enabled no servidor responsável pela importação. Desative novamente após conferir o resultado.

Execute npm run db para criar as tabelas na base escolhida, depois npm run dev. Para validar a compilação use npm run build. A publicação requer autorização, HTTPS e configurações próprias. Não use variáveis GELIC_TEST_* ou GELIC_MOCK_URL em produção.

## Acesso e perfis

Todas as rotas da API exigem sessão, e o servidor confere o perfil em cada chamada. Esconder botões na tela é só conveniência.

- **Administrador**: tudo, incluindo importar planilhas (com GELIC_IMPORT=enabled), excluir registros e gerenciar usuários.
- **Analista**: consulta, cadastra, edita, conclui, exporta, vê o histórico e consulta CNPJ. Não importa, não exclui e não gerencia usuários.

**Instalação.** Com a tabela vazia e GELIC_SETUP_CODE definido, a tela de entrada mostra "Instalação do sistema": informe nome, e-mail, o código e uma senha para criar o primeiro administrador. Depois disso a instalação se fecha sozinha, e o código pode ser removido do servidor.

**Preview.** Nas implantações de Preview da Vercel (`VERCEL_ENV=preview`), que já ficam atrás do login da própria Vercel, o primeiro acesso é criado sem código: a tela "Crie seu acesso" pede só nome, e-mail e senha. Provisório. Em produção o código continua obrigatório. Ao abrir um Preview novo, crie a conta logo, porque a primeira pessoa que acessar fica como administradora.

**Novos usuários.** Em Usuários, o administrador convida por e-mail e perfil. O sistema gera um código de primeiro acesso, mostrado uma única vez e válido por 72 horas. Entregue-o por um canal seguro: a pessoa escolhe "Primeiro acesso", informa e-mail e código e cria a própria senha. "Redefinir acesso" gera um novo código, apaga a senha atual e encerra as sessões da pessoa. Desativar também encerra as sessões. Ninguém altera o próprio perfil nem se desativa, o que garante que sempre reste um administrador.

**Segurança.** Senhas de 10 a 128 caracteres, guardadas com scrypt. A sessão é um cookie HttpOnly, SameSite=Strict e Secure, válido por 12 horas; o banco guarda só o hash do token. Cinco erros de senha bloqueiam a conta por 15 minutos. Trocar a senha encerra as demais sessões. O histórico registra nome e e-mail de quem agiu. Os envios de e-mail (convite e recuperação automática) ainda não existem: a entrega do código é manual.

Antes de usar em uma base existente, aplique novamente o schema.sql e dê ao papel da aplicação permissão nas tabelas gelic_users e gelic_sessions.

## Portal público de correspondentes (Fase 2, em desenvolvimento)

Rotas abertas, sem login, em `/portal`: início, solicitação guiada em 5 passos, guia do cadastro no SEI e página
de acompanhamento ("em breve"). O painel interno continua em `/`.

- `POST /api/portal?op=submit` grava a solicitação em `gelic_requests` e devolve o protocolo (`GC-AAAA-XXXXXX`).
  Exige o cabeçalho `x-gelic: 1` e mesma origem. Não existe rota pública de consulta ou listagem: o protocolo,
  sozinho, não dá acesso a nada.
- Proteções: campo isca contra robôs, limite por acesso (`GELIC_PORTAL_LIMIT`, padrão 8 por hora; o IP é guardado só
  como hash) e um CNPJ não pode ter duas solicitações em andamento.
- O formulário guarda as respostas só na memória da página: nada em `localStorage`, `sessionStorage` ou cookies.
- As listas de documentos por tipo de entidade estão em `lib/portal.ts` e são **preliminares**: a GELIC precisa
  validar cada uma. A lista municipal não vale para todos os tipos.
- Páginas com `noindex` e faixa "portal em desenvolvimento, não envie dados reais" até a GoiásFomento autorizar.
- O guia do SEI resume `como_se_cadastrar-externo.php`; não há integração com o SEI e o portal nunca pede senha,
  selfie ou token.

## Solicitações (painel interno)

Área `#solicitacoes` do painel, só para quem tem sessão (administrador e analista). Mostra os pedidos recebidos pelo
portal público: resumo por situação, filtros, busca (entidade, CNPJ, protocolo, pessoa), detalhe com os dados da
entidade e do representante, mudança de status, responsável, número do processo SEI, observações internas e histórico.

- Fluxo: Recebida → Em análise ⇄ Com pendências → Documentação conferida → Encaminhada ao SEI → Concluída no SEI,
  com Cancelar/arquivar a qualquer momento. As regras ficam em `lib/portal.ts` (`moves`, `reasonNeeded`) e são
  aplicadas no servidor (`POST /api/requests`, ops `list`, `get`, `move` e `edit`).
- Pendência, cancelamento e qualquer volta no fluxo (reabertura) exigem motivo, que fica na trilha
  (`gelic_request_events`). A data de conclusão só existe enquanto o status for "Concluída no SEI" e não pode ser
  futura nem anterior à entrada.
- Edição com controle de versão: se outra pessoa alterou a solicitação, a mudança é recusada (409) e a tela recarrega.
- O texto das observações internas não vai para a trilha, e o hash do IP nunca sai do servidor.
- "Cadastro no SEI" é só o que o interessado declarou: não é confirmação.

**Concluída vira cadastro.** Ao concluir no SEI, o cadastro é criado na aba Correspondentes (CNPJ) ou em Termos de Adesão (prefeituras, com o processo SEI de 15 dígitos), com nome sugerido e editável. Se já houver registro pendente, ele recebe a conclusão; se já estiver concluído, nada é duplicado. Reabrir a solicitação não altera o cadastro.

## Rotina

A tela tem duas abas: Correspondentes (empresas, com CNPJ) e Termos de Adesão (municípios, com processo de 15 dígitos). Cada aba tem contadores, pesquisa e situação próprios, e Novo registro abre o formulário do tipo da aba ativa. A exportação continua em um único XLSX com os dois blocos.

Cole o CNPJ numérico com ou sem máscara. A entrada usa o dia de Brasília. Uma empresa pode retornar em datas diferentes. O mesmo CNPJ na mesma data é considerado duplicado. Processos municipais usam o número único de 15 dígitos. Concluir registra a data no controle local, sem transmitir ao SEI. Limpe a conclusão em Editar para reabrir. O histórico guarda os valores anteriores inclusive após exclusão.

A exportação inclui todos os registros, independentemente dos filtros. O XLSX tem uma aba Planilha1, com NOME DA EMPRESA, CNPJ, DATA DE ENTRADA e DATA DE CONCLUSÃO NO SEI. O segundo bloco MUNICÍPIO / PROCESSO começa na linha 43 ou depois da lista de empresas. Datas aceitam células Excel e texto dd/mm/aaaa ou dd-mm-aaaa. A prévia mostra inversões de datas legadas antes de confirmar. Duplicatas são ignoradas sem atualizar registros existentes. A importação é transacional, limitada a 2 MB e 5.000 linhas.

## Contratos

A área Contratos (link no cabeçalho, ou /#contratos) substitui o trabalho manual na "Planilha de Relação de Contratos, Termos Aditivos e Convênios" sem tirá-la do Excel: o sistema guarda os registros na tabela gelic_contracts e Exportar gera o XLSX com o mesmo layout (abas CONTRATOS, ADITIVOS e CONVÊNIOS - ano, títulos, colunas, larguras, cores e formatos de moeda e data da planilha original).

- Abas Contratos, Aditivos e Convênios, cada uma com contagem, pesquisa (contratada ou município, objeto, número, processo, CNPJ, gestor) e filtro por vigência: Vigentes, A vencer (até 90 dias) e Encerrados.
- O painel mostra o valor anual dos vigentes e os três próximos vencimentos; clicar em um abre a edição.
- O formulário sugere o próximo número (00X/ano), consulta o CNPJ pelo Fichário ou pela BrasilAPI, aceita valor em formato brasileiro (12.345,67) ou texto ("SEM VALOR DEFINIDO") e vigência sem data ("Até o término do evento"). Em contratos, a tramitação na GELIC calcula os dias automaticamente, como as colunas DATAS e Cálculo de Tempo.
- Importar lê a planilha original (até 4 MB), mostra uma prévia com as inconsistências encontradas (dias que não batem com as datas, datas invertidas, valores e vigências em texto, CNPJ fora do padrão) e só grava com GELIC_IMPORT=enabled. Registros repetidos (tipo, processo, número e parte) são ignorados.
- Cadastro, edição e exclusão entram no Histórico.

Antes de usar em uma base existente, aplique novamente o schema.sql (npm run db): ele só cria a tabela nova.

## Teste isolado

Com PostgreSQL local descartável e Chromium disponíveis, execute npm run build e depois GELIC_TEST_SOCKET=/caminho/do/socket/.s.PGSQL.5432 npm test. O teste usa o banco postgres com o usuário local, cria e remove um esquema aleatório, inicia o Next na porta 3579 e um Fichário simulado na 3580. Use CHROMIUM_PATH para mudar /usr/bin/chromium. Nenhuma chamada ao Neon, ao Fichário ou à BrasilAPI reais é necessária: tests/lookup.mjs cobre o fallback com servidores simulados nas portas 3591 a 3594, e tests/auth.mjs cobre instalação, login, bloqueio, perfis, convites, troca de senha e sessões (porta 3596), e tests/contracts.mjs monta uma planilha de contratos fictícia, importa, edita, exclui e confere o layout exportado (porta 3595). Não use GELIC_MOCK_BRASIL_URL em produção.
