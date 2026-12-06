---
description: Pega o próximo card da esteira SisFlow (ou um ADO específico) e dá play
argument-hint: "[id do work item ADO ou código SF] [instruções extras]"
---
Use as ferramentas MCP do servidor `sisflow` (instale com `sisflow-agent install-mcp` se não estiverem disponíveis).

1. Se recebeu um id em "$ARGUMENTS", dê play nele com `sisflow_play` (números grandes/ADO → `adoWorkItemId`; "SF-123" → `ticketCode: 123`). Repasse o resto do texto como `extraInstructions`.
2. Senão, liste os work items com `sisflow_list_ado_work_items`, mostre os 10 primeiros numerados e pergunte qual dar play.
3. Depois do play, rode `sisflow_list_runs` e informe o link/estado. Lembre que o `sisflow-agent monitor` precisa estar rodando para o run sair da fila.
