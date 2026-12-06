/** Renders {placeholders} used in workflow steps. Unknown placeholders are left as-is. */
export function render(text, vars) {
  if (!text) return "";
  return text.replace(/\{([a-zA-Z]+)\}/g, (match, name) => (vars[name] ?? match).toString());
}

export function runVars(run, state) {
  return {
    key: run.itemKey,
    title: run.title,
    branch: run.branchName,
    baseBranch: state.baseBranch || run.baseBranch || "",
    repository: run.repository || "",
    workItemId: run.adoWorkItemId ?? "",
    prUrl: state.prUrl || "",
    summary: state.summary || "",
    runUrl: run.runUrl,
  };
}
