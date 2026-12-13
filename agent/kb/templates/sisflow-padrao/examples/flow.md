---
type: flow
id: emissao-nota-fiscal
title: Emissão de nota fiscal
module: faturamento
entrypoints: ["POST /pedidos/{id}/faturar", "job FaturamentoNoturno (02:00)"]
tables: [TB_PED, TB_NOTA, TB_CLI]
confidence: alta
---
# Emissão de nota fiscal

## Em uma frase

Quando um pedido aprovado é faturado, o sistema calcula os impostos, gera a NF-e, envia à SEFAZ e avisa o cliente por e-mail.

**Entrada:** pedido na situação Aprovado (`P`) · **Saída:** nota autorizada, XML guardado e e-mail ao cliente
**Dispara por:** botão "Faturar" na tela de pedidos, ou o job noturno, que fatura os aprovados do dia

## Visão geral

```mermaid
sequenceDiagram
  actor Usuário
  Usuário->>Tela de pedidos: Faturar
  Tela de pedidos->>API: POST /pedidos/42/faturar
  API->>Banco: lê pedido, itens e cliente
  API->>API: calcula impostos
  API->>SEFAZ: envia NF-e
  SEFAZ-->>API: autorização
  API->>Banco: grava nota (Autorizada)
  API->>Fila: evento NotaEmitida
  Fila->>E-mail: envia DANFE ao cliente
```

## Linha do tempo

### 1. Validação do pedido

Só pedido aprovado pode ser faturado, e o cliente precisa estar ativo com CPF/CNPJ válido. Pedido de exportação pula o cálculo de ICMS (pedido do fiscal, card #1234).

- **Entra:** número do pedido · **Lê:** [TB_PED](../database/principal/fat/TB_PED.md), [TB_CLI](../database/principal/cad/TB_CLI.md)
- **Dá errado quando:** situação diferente de `P` → resposta 409 "Pedido não aprovado"; cliente inativo → 422
- <details><summary>Código</summary>

  `FaturamentoService.validar()` · `src/main/java/.../FaturamentoService.java:88`
  </details>

### 2. Cálculo de impostos

ICMS, PIS e COFINS por item, com a alíquota da UF de destino. O total da nota é a soma dos itens mais o frete.

- **Entra:** itens do pedido · **Sai:** valores por item e total
- **Dá errado quando:** produto sem NCM → a nota não é gerada e o pedido volta para Aberto com o aviso na tela
- <details><summary>Código</summary>

  `CalculoImpostos.calcular()` · `src/main/java/.../CalculoImpostos.java:40`
  </details>

### 3. Envio à SEFAZ e gravação

A nota é gravada como Emitida (`E`) antes do envio, para não se perder se a SEFAZ não responder. Na resposta, passa para Autorizada (`A`).

- **Grava:** [TB_NOTA](../database/principal/fat/TB_NOTA.md) (situação `E`, depois `A`) · **Atualiza:** TB_PED.ST_PED → `F`
- **Sai:** evento `NotaEmitida` na fila `faturamento`

## Caminhos alternativos e erros

| Situação | O que acontece |
|---|---|
| SEFAZ fora do ar | A nota fica em Contingência (`X`); o job `ReenvioSefaz` tenta de novo a cada 15 min |
| SEFAZ rejeita | A nota volta para Emitida com o motivo; o pedido continua Aprovado para corrigir e refaturar |

## Efeitos colaterais

Grava TB_NOTA; atualiza TB_PED.ST_PED; publica `NotaEmitida`; envia o e-mail `nf-cliente` com o DANFE.

## Perguntas em aberto

- Onde o frete é definido quando o pedido não tem transportadora? Procurei em `FreteService` e nas procedures `SP_FRETE*`, sem achar.
