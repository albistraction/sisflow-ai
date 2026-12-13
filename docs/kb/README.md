# Base de conhecimento (KB) dos projetos

Documentação de produto, de negócio e técnica, gerada e mantida pela IA e editável por pessoas, que serve
a três leitores: quem desenvolve (humano), a esteira de IA (contexto barato e confiável) e, quando o
projeto quiser, o público (páginas sem login).

## Princípios

- **O repositório do projeto é a fonte da verdade.** A documentação vive em `docs/kb/` do projeto e muda no
  mesmo PR que o código. O SisFlow guarda um espelho da `main` para busca, editor e páginas públicas; o
  editor grava de volta no Git (commit ou PR).
- **Nada específico de cliente no SisFlow.** Cada empresa descreve o *formato* das suas fontes (receitas) e
  o *padrão* da sua documentação (modelos). O SisFlow só conhece contratos genéricos.
- **A IA escreve extratores, não lê tudo.** Um XML de 1 milhão de linhas não vai para o LLM: um perfil de
  poucas centenas de linhas vai, a IA escreve o adaptador, e o adaptador (código comum) extrai sempre.
- **Estrutura sem IA, significado com IA.** Colunas, tipos e chaves saem do schema canônico de forma
  determinística; o LLM escreve só o que precisa de interpretação, e só do que mudou.
- **Roda na máquina do cliente.** Adaptadores e introspecção de banco rodam no runner ou na Action, nunca no
  servidor do SisFlow. Ao SisFlow chegam só os resultados (schema canônico, documentos).

## As três camadas

```
 FONTES (de onde vem)                CONTRATO FIXO                 PADRÃO (como fica escrito)
 ─────────────────────               ─────────────                 ──────────────────────────
 migrations, ORM, DDL, banco vivo ─┐                               modelo pronto (sisflow/padrao)
 formato próprio do cliente        ├─► schema.json (schema.v1) ──► modelo do cliente (template.v1)
   └ receita (recipe.v1) → IA      │                               modelo derivado de exemplos
     escreve o adaptador ──────────┘
```

| Peça | Especificação | Onde fica |
|---|---|---|
| Schema canônico do banco | [`agent/kb/spec/schema.v1.json`](../../agent/kb/spec/schema.v1.json) | saída de todo adaptador |
| Receita de fonte | [`agent/kb/spec/recipe.v1.json`](../../agent/kb/spec/recipe.v1.json) | biblioteca da empresa no SisFlow |
| Modelo de documentação | [`agent/kb/spec/template.v1.json`](../../agent/kb/spec/template.v1.json) | prontos em [`agent/kb/templates/`](../../agent/kb/templates/); os da empresa, no SisFlow |

Detalhes e exemplos de cada formato: [SPEC.md](SPEC.md).

## Como funciona

```
repositório (docs/kb, .sisflow/kb.yml)  ──push na main / kb sync──▶  SisFlow (busca, editor, página pública, MCP)
                ▲                                                         │
                └──────────── kb pull (esteiras, runner) ◀────────────────┘  edições do app e docs gerados do banco
```

- **Git é a fonte da verdade.** O SisFlow espelha a branch principal (`POST /agent/v1/kb/projects/{id}/sync`,
  usado pela Action e por `kb sync`). Arquivos que saem do Git saem do SisFlow.
- **Edições no app** ficam `pendingExport` até chegarem ao Git (`kb pull` nas esteiras). Um sync da main com
  o mesmo conteúdo limpa a pendência; com conteúdo diferente vira **conflito** e a edição do app é mantida.
- **Schema do banco**: `kb schema push` envia o schema canônico; o SisFlow guarda a versão (o que entrou,
  saiu e mudou) e gera `database/<banco>/README.md`, `database/<banco>/<módulo>/README.md` (ER em Mermaid)
  e `database/<banco>/<módulo>/<TABELA>.md`. A parte gerada fica entre `<!-- kb:gen:begin -->` e
  `<!-- kb:gen:end -->`; texto humano fora dos marcadores sobrevive à regeneração.
- **Página pública** `/p/<endereço>` (sem login, por projeto): só com a opção ligada, só documentos com
  `visibility: public`, sem frontmatter nem comentários, sem linhas 🔒, e opcionalmente sem as seções técnicas
  (`<!-- kb:audience technical -->` ou títulos técnicos conhecidos). `database/` só com "publicar o mapa do banco".
  Mesma resposta 404 para "não existe" e "não é público"; limite de 120 requisições/min por IP.
- **Acesso**: no app, desenvolvedor lê e edita, moderador configura publicação e instala as esteiras. Token
  `sfa_` (runner, Action) só em `/agent/v1/kb`; token restrito a um cliente só alcança projetos dele.

## O que já existe

- **Especificações v1** (JSON Schema) e um validador sem dependências: `sisflow-agent kb validate <arquivo>`.
- **Modelo pronto `sisflow/padrao@1`**: visão geral, módulo, fluxo (de ponta a ponta, com linha do tempo),
  tabela, objeto do banco, decisão e glossário, com exemplos de fluxo e de tabela. Um repositório pode ter o
  seu (`kb init --copy-template` → `.sisflow/kb/template/`).
- **Perfilador genérico** (`kb profile`, MCP `sisflow_kb_profile`): XML/JSON/YAML em streaming, com contagens,
  tipos, exemplos, `[arquivo:linha]` e possíveis referências. ~240 mil linhas em ~2 s.
- **Comparador com DDL** (`kb compare <schema.json> <ddl.sql>`): tabelas, colunas, tipos (normalizados entre
  dialetos), nulos, PK e FK. É o critério de "pronto" de um adaptador.
- **CLI do runner**: `kb init [--action] [--copy-template]`, `kb check`, `kb index`, `kb sync`, `kb pull [--ack]`,
  `kb schema push`, `kb search`, `kb template`.
- **MCP**: `sisflow_kb_template`, `sisflow_kb_profile`, `sisflow_kb_search`, `sisflow_kb_read`, `sisflow_kb_write`,
  `sisflow_kb_upload_schema`, `sisflow_kb_pull`, `sisflow_kb_check`, `sisflow_kb_index` e (fora de esteira) `sisflow_kb_sync`.
- **Esteiras prontas** (botão "Esteiras da KB"): *Documentar projeto do zero* (assimila a doc existente, mapa
  do banco, inventário de fluxos com aprovação, um fluxo por vez, PR em rascunho), *Criar adaptador de schema*
  (perfil → extrator em `.sisflow/kb/adapters/` → `kb compare` até bater) e *Atualizar documentação* (por card/PR).
  A pasta especial `REPO` no acesso a pastas libera ao agente outro repositório mapeado no runner (ex.: o
  projeto que gera o XML do banco).
- **GitHub Action** (`kb init --action`): push na main espelha a KB; em PR, opcionalmente, a IA atualiza a doc
  afetada (só PRs do próprio repositório, nunca de fork).
- **App**: Base de conhecimento → Projetos (árvore, busca, leitura com Mermaid e links entre documentos,
  editor, histórico de versões, publicação) e a página pública.
- **Fixture de formato proprietário fictício** (`agent/test/fixtures/kb/dicdados/`) com gerador de DDL,
  receita e `schema.json` esperado, usada nos testes de ponta a ponta do perfil, da comparação e da geração.

## Próximas etapas

1. **Adaptadores prontos** sem IA: Flyway, Liquibase, EF Core, JPA/Hibernate, Prisma e introspecção
   (SQL Server, Oracle, Postgres, MySQL) pelo runner, só metadados. Hoje a esteira gera o schema dessas fontes.
2. **Biblioteca de adaptadores da empresa** versionada (`acme/dicdados@1`) para reaproveitar entre projetos.
3. **Ligação PR ↔ documentos** pelo `covers` dos módulos, para avisar no PR quando a doc ficou para trás.
