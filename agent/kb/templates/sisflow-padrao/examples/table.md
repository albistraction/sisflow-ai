---
type: table
id: TB_NOTA
database: principal
module: fat
---
# TB_NOTA — Nota fiscal

## Em uma frase

Uma linha por NF-e emitida, da emissão até a autorização ou o cancelamento. Nasce no passo 3 da [emissão de nota](../../../flows/emissao-nota-fiscal.md) e nunca é apagada.

**Chave:** `ID_NOTA` (sequence `SQ_NOTA`) · **Volume aproximado:** não informado

## Colunas

| Coluna | Tipo | Significado | Regras |
|---|---|---|---|
| ID_NOTA | bigint, obrigatório | Identificador da nota | Gerado pela sequence SQ_NOTA |
| CD_PED | bigint, obrigatório | Pedido de origem | → [TB_PED](TB_PED.md) |
| NR_NOTA | integer, obrigatório | Número da nota | |
| ST_NOTA | varchar(1), obrigatório | Situação | `E` Emitida · `A` Autorizada · `C` Cancelada · `X` Contingência. Começa em `E` |
| NR_CPF_DEST | varchar(14) | CPF do destinatário | 🔒 dado pessoal |
| VL_TOT | numeric(15,2), obrigatório | Valor total com impostos | Calculado no passo 2 da emissão |
| DT_INC | timestamp, obrigatório | Data de inclusão | Preenchido pelo banco (CURRENT_TIMESTAMP) |
| US_INC | varchar(30), obrigatório | Usuário que incluiu | |

## Relacionamentos

- [TB_PED](TB_PED.md): muitas notas para um pedido (refaturamento após rejeição)

## Quem usa

| Fluxo | Operação |
|---|---|
| [Emissão de nota fiscal](../../../flows/emissao-nota-fiscal.md) | grava (passo 3), atualiza ST_NOTA |

## Histórico

| Quando | O quê | Origem |
|---|---|---|
| — | Estrutura inicial | dicionário DicDados |
