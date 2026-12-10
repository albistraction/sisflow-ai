// Stand-in for `claude -p --output-format stream-json`: edits a file in cwd and prints stream-json.
import fs from "node:fs";
let prompt = "";
process.stdin.on("data", (d) => (prompt += d));
process.stdin.on("end", () => {
  const args = process.argv.slice(2);
  const out = (o) => process.stdout.write(JSON.stringify(o) + "\n");
  out({ type: "system", subtype: "init", session_id: "sess-1", model: "fake", mcp_servers: [{ name: "sisflow", status: "connected" }] });
  if (prompt.includes("create_pull_request")) {
    // PR through the GitHub MCP: answer with the URL, touch nothing.
    const owner = prompt.match(/- owner: (\S+)/)[1], repo = prompt.match(/- repo: (\S+)/)[1];
    out({ type: "result", subtype: "success", is_error: false, result: `https://github.com/${owner}/${repo}/pull/42`, num_turns: 1, session_id: "sess-pr" });
    return;
  }
  if (prompt.startsWith("Escreva a mensagem do commit")) {
    out({ type: "result", subtype: "success", is_error: false, result: "```\nfeat(card): segue o padrão do projeto\n\nRefs: AB#77\n```", num_turns: 1, session_id: "sess-1" });
    return;
  }
  if (prompt.startsWith("Escreva a descrição do pull request")) {
    out({ type: "result", subtype: "success", is_error: false, result: `## O que mudou\n${prompt.includes("liste os riscos") ? "Riscos: nenhum" : ""}`, num_turns: 1, session_id: "sess-1" });
    return;
  }
  if (!args.includes("--resume")) fs.writeFileSync("feature.txt", "implemented\n");
  out({ type: "assistant", message: { content: [{ type: "text", text: "Implementando" }, { type: "tool_use", name: "Write", input: { file_path: "feature.txt" } }] } });
  out({ type: "result", subtype: "success", is_error: false, result: `Resumo: feito (${args.includes("--resume") ? "resume" : "novo"}) ${prompt.includes("Contexto do card") ? "com-contexto" : ""}${args.includes("--add-dir") ? ` add-dir=${args[args.indexOf("--add-dir") + 1]}${prompt.includes("Pastas fora do projeto") ? " no-prompt" : ""}` : ""}`, num_turns: 2, total_cost_usd: 0.01, session_id: "sess-1" });
});
