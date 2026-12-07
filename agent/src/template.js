/** Renders {placeholders} used in workflow steps. Unknown placeholders are left as-is. */
export function render(text, vars) {
  if (!text) return "";
  return text.replace(/\{([a-zA-Z]+)\}/g, (match, name) => (vars[name] ?? match).toString());
}

/**
 * The card's number: the Azure DevOps work item id when the card lives there (also for a SisFlow card mirrored from
 * Azure), else the number in its key (SF-45 → 45).
 */
export function cardId(run) {
  if (run.adoWorkItemId) return String(run.adoWorkItemId);
  if (run.azureWorkItemId) return String(run.azureWorkItemId);
  const azure = /^AB#(\d+)$/i.exec(run.itemKey || "");
  if (azure) return azure[1];
  return (/(\d+)\s*$/.exec(run.itemKey || "") || [])[1] || "";
}

/** The Azure DevOps work item id of the card, or "" when it is not an Azure card. */
export function azureId(run) {
  if (run.adoWorkItemId) return String(run.adoWorkItemId);
  if (run.azureWorkItemId) return String(run.azureWorkItemId);
  return (/^AB#(\d+)$/i.exec(run.itemKey || "") || [])[1] || "";
}

export function runVars(run, state) {
  return {
    id: cardId(run),
    key: run.itemKey,
    title: run.title,
    branch: run.branchName,
    baseBranch: state.baseBranch || run.baseBranch || "",
    repository: run.repository || "",
    workItemId: azureId(run),
    prUrl: state.prUrl || "",
    summary: state.summary || "",
    runUrl: run.runUrl,
  };
}
