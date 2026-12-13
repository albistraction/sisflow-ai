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

## O que já existe

- **Especificações v1** (JSON Schema) e um validador sem dependências: `sisflow-agent kb validate <arquivo>`.
- **Modelo pronto `sisflow/padrao@1`**: visão geral, módulo, fluxo (de ponta a ponta, com linha do tempo),
  tabela, objeto do banco, decisão e glossário, com exemplos de fluxo e de tabela.
- **Perfilador genérico** (`sisflow-agent kb profile`, MCP `sisflow_kb_profile`): qualquer XML, JSON ou YAML
  vira uma árvore com contagens, presença, tipos de valor, exemplos, `[arquivo:linha]` e **possíveis
  referências** (`Ref@ent → Ent@id`). XML lido em streaming, com o encoding declarado (ISO-8859-1 em legado).
  ~240 mil linhas em ~2 s.
- **Fixture de formato proprietário fictício** (`agent/test/fixtures/kb/dicdados/`): um "dicionário de dados"
  em XML com herança, tipos de uma letra, domínios, campos calculados que não existem no banco e `include`
  entre arquivos, mais o gerador de DDL que o explica, a receita e o `schema.json` esperado. É o teste de
  ponta a ponta da futura esteira "Criar adaptador": ela precisa sair só da receita e chegar no esperado.

## Próximas etapas

1. **Esteira "Criar adaptador de schema"**: receita → perfil → leitura do contexto → extrator → comparação com
   a verdade (`truth`) → iteração → aprovação. Adaptador versionado na biblioteca da empresa (`acme/dicdados@1`).
   Precisa liberar ao agente os repositórios de `context` além do worktree.
2. **Adaptadores prontos**: Flyway, Liquibase, EF Core, JPA/Hibernate, Prisma, DDL puro e introspecção
   (SQL Server, Oracle, Postgres, MySQL) pelo runner, só metadados.
3. **`kb.yml` do projeto e geração dos documentos de banco** a partir do schema canônico e do modelo.
4. **KB no SisFlow**: upload do schema (CLI, MCP, Action), espelho da `main`, busca, editor com gravação no Git.
5. **Bootstrap de projeto**: assimilar a doc existente, inventário de pontos de entrada, um run por fluxo.
6. **Action/etapa "Atualizar KB"** por PR, e **páginas públicas** `/p/<empresa>/<projeto>`.
