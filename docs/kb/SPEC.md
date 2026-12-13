# KB · especificações v1

Três formatos, cada um com JSON Schema em `agent/kb/spec/` e conferido por `sisflow-agent kb validate`.
Em todos, campos que começam com `x-` são livres: é onde entra o que é próprio de cada empresa ou fonte.

## 1. Schema canônico do banco (`sisflow.kb.schema/1`)

O que **todo** adaptador entrega, seja de migration, ORM, DDL, banco vivo ou formato próprio. Daqui para
frente (documentos de tabela, diagramas ER, busca, "quem usa") ninguém precisa saber de onde veio.

```json
{
  "specVersion": "sisflow.kb.schema/1",
  "source": { "adapter": "acme/dicdados@1", "generatedAt": "2026-12-13T00:00:00Z", "commit": "9f2c…",
              "inputs": [{ "path": "estrutura/faturamento.xml", "sha256": "…" }] },
  "databases": [{
    "name": "principal", "engine": "postgres",
    "modules": [{ "id": "FAT", "name": "Faturamento" }],
    "tables": [{
      "name": "TB_NOTA", "module": "FAT", "label": "Nota fiscal",
      "description": "Uma linha por NF-e emitida…",
      "columns": [
        { "name": "ID_NOTA", "type": "bigint", "nullable": false, "default": "nextval('SQ_NOTA')", "label": "Identificador da nota" },
        { "name": "ST_NOTA", "type": "varchar(1)", "nullable": false, "default": "'E'", "domain": "ST_NOTA" },
        { "name": "NR_CPF_DEST", "type": "varchar(14)", "nullable": true, "sensitive": true,
          "origin": { "file": "estrutura/faturamento.xml", "line": 50 }, "x-dicdados": { "t": "C", "tam": "14" } }
      ],
      "primaryKey": ["ID_NOTA"],
      "foreignKeys": [{ "name": "FK_TB_NOTA_CD_PED", "columns": ["CD_PED"], "references": { "table": "TB_PED", "columns": ["CD_PED"] } }],
      "indexes": [], "x-dicdados": { "id": "NF", "herda": "AUD" }
    }],
    "views": [{ "name": "VW_PED_ABERTO", "definition": "SELECT …" }],
    "routines": [{ "name": "TRG_NOTA_AUDIT", "kind": "trigger", "table": "TB_NOTA", "events": ["update"] }],
    "sequences": [{ "name": "SQ_NOTA" }],
    "domains": [{ "id": "ST_NOTA", "label": "Situação da nota",
                  "values": [{ "code": "E", "label": "Emitida" }, { "code": "A", "label": "Autorizada" }] }]
  }]
}
```

Regras para adaptadores:

- **Descreva o banco como ele é**, não a fonte: tipo físico (`varchar(120)`), nome físico, default como o banco
  o vê. O que só existe na fonte (campos calculados de tela, ids internos do formato) vai em `x-…`.
- **`origin` sempre que possível.** É o link de volta do documento para a declaração (`arquivo:linha`).
- **Determinístico**: mesma entrada, mesma saída, na mesma ordem. O SisFlow compara versões para saber o que mudou.
- Relação que existe só na aplicação, sem constraint no banco: `foreignKeys[].enforced: false`.
- `sensitive: true` para dado pessoal ou sigiloso; somado aos padrões da receita, controla o mascaramento.

## 2. Receita de fonte (`sisflow.kb.recipe/1`)

Escrita pelo cliente, na tela ou em YAML, para um formato que o SisFlow não conhece. A receita não descreve o
formato por inteiro: diz onde estão as entradas, onde está o que as explica e contra o que conferir.

```yaml
specVersion: sisflow.kb.recipe/1
id: acme/dicdados                 # vira o adaptador acme/dicdados@1
name: Dicionário DicDados (Acme)
kind: schema
description: >
  O banco é definido em estrutura/dicionario.xml e nos arquivos que ele inclui. O projeto "gerador"
  converte o dicionário em DDL PostgreSQL; ele é a referência de como cada elemento vira SQL.
inputs: [estrutura/**/*.xml]
context:
  - { repo: acme/gerador-estrutura, why: "como Ent, Cpo, Ref… viram DDL" }
truth:                            # opcional, mas é o que torna o adaptador confiável
  type: command                   # ddl (arquivo) · command (gera o DDL real) · live (conexão do runner)
  command: node gerador/gerar-ddl.js estrutura
database: { name: principal, engine: postgres }
rules:
  - Campos com calc="S" existem só na tela e não vão para o banco.
sensitive: ["*CPF*", "*SENHA*"]
```

Credenciais nunca vão na receita: `truth.connection` é o *nome* de uma conexão configurada no runner.

### Como a esteira usa a receita (próxima etapa)

1. `kb profile` nas `inputs`: algumas centenas de linhas que descrevem o formato todo.
2. Lê o `context`, guiada pelo perfil (as `possíveis referências` dizem por onde começar).
3. Escreve o extrator (streaming), que gera `schema.json`.
4. Confere contra `truth` e mostra o relatório (tabelas, colunas, tipos e FKs que batem / divergem); itera.
5. Uma pessoa aprova; o adaptador é versionado na biblioteca da empresa e reutilizado sem LLM.

## 3. Modelo de documentação (`sisflow.kb.template/1`)

Define o padrão de escrita: tipos de documento, onde ficam, metadados, seções e regras. A IA segue o modelo
ao gerar e atualizar; o editor do SisFlow monta o formulário a partir dele.

```yaml
specVersion: sisflow.kb.template/1
id: sisflow/padrao
version: 1
name: SisFlow padrão
rules:
  - Comece pelo negócio. A primeira frase diz o que a coisa faz para quem usa o sistema.
docTypes:
  - type: flow
    name: Fluxo
    path: flows/{id}.md
    example: examples/flow.md
    frontmatter:
      entrypoints: { type: "string[]", required: true }
      confidence: { type: enum, values: [alta, media, baixa], required: true }
    sections:
      - { id: resumo, heading: Em uma frase, audience: business, required: true }
      - { id: linha-do-tempo, heading: Linha do tempo, audience: both, required: true, guidance: "Passos numerados…" }
      - { id: efeitos, heading: Efeitos colaterais, audience: technical, required: true }
  - type: table
    name: Tabela
    path: database/{module}/{id}.md
    from: schema.table          # um documento por tabela do schema canônico
    sections: […]
```

- `audience` de cada seção (`business`, `technical`, `both`) é o que permite publicar "só a parte de negócio".
- `from` liga um tipo de documento ao schema canônico: a estrutura sai sem IA, a IA escreve o significado.
- `example` é o que mais ajuda a IA a acertar o tom: um documento bom vale mais que dez regras.
- Uma empresa pode clonar um modelo pronto, escrever o seu ou derivar um de documentos que já considera bons.

O modelo pronto completo está em [`agent/kb/templates/sisflow-padrao/`](../../agent/kb/templates/sisflow-padrao/template.yml).

## Lendo um perfil (`kb profile`)

```
Cpo ×30 · ~6.0 por pai  [estrutura/cadastros.xml:10]
  @t ×30 · char · 4 distintos · valores: "N"×18 "C"×9 "M"×2 "D"×1
  @calc ×2 (7%) · char · 1 distintos · parece flag · valores: "S"×2
  Ref ×4 em 13% dos pais  [estrutura/faturamento.xml:20]
    @ent ×4 · id · 3 distintos · valores: "PED"×2 "CLI"×1 "PRD"×1
── possíveis referências (valores de A ⊂ chave B) ──
Ref@ent → Ent@id  (100% de 3 valores)
```

- `×N` ocorrências; `(N%)` em quantos elementos-pai o atributo aparece (opcional quando < 100%).
- Tipos de valor: `int`, `decimal`, `bool`, `char` (uma letra: código ou flag), `date`, `id`, `list`, `text`.
- Até 12 valores distintos e repetidos: lista completa com frequência (é um domínio/código). Mais que isso: exemplos.
- Valores distintos são contados até 2000 (`≥2000`): o perfil nunca guarda o arquivo.
- Estruturas recursivas (grupo dentro de grupo) aparecem uma vez, marcadas `recursivo` / `↺`.
