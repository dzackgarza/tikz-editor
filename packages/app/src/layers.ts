import type { ScopeStatement, Statement } from "tikz-editor/ast/types";

export function layerName(statement: Statement, topLevel: boolean): string | null {
  if (!topLevel || statement.kind !== "Scope") return null;
  const entry = statement.options?.entries.find((candidate) => candidate.kind === "kv" && candidate.key.trim().toLowerCase() === "name");
  return entry?.kind === "kv" && entry.valueRaw.trim().length > 0 ? entry.valueRaw.trim() : null;
}

export function layerScopes(statements: readonly Statement[] | undefined): ScopeStatement[] {
  return (statements ?? []).filter((statement): statement is ScopeStatement => layerName(statement, true) !== null);
}
