import type { NodeItem, PathStatement, Span } from "../ast/types.js";
import type { EditParseOptions } from "./parse-options.js";
import { parseStatementSnapshot } from "./statement-ops.js";

const GENERATED_NODE_NAME_RE = /(?:^|[^A-Za-z0-9_-])(node\d+)(?![A-Za-z0-9_-])/g;

export type NamedNodeSource = { source: string; name: string; insertedSpan?: Span; insertedLength: number };

export function ensureNodeSourceHasName(
  source: string,
  nodeSourceId: string,
  parseOptions: EditParseOptions
): NamedNodeSource | null {
  const snapshot = parseStatementSnapshot(source, parseOptions);
  const ref = snapshot.byId.get(nodeSourceId);
  if (ref?.statement.kind !== "Path") {
    return null;
  }
  const node = findNodeItemForSourceId(ref.statement, nodeSourceId);
  if (!node) {
    return null;
  }
  const existingName = node.name?.trim();
  if (existingName) {
    return { source, name: existingName, insertedLength: 0 };
  }

  const name = nextGeneratedNodeName(source);
  const insertAt = nodeNameInsertionOffset(source, ref.statement, node);
  if (insertAt == null) {
    return null;
  }
  const insertion = ` (${name})`;
  return {
    source: source.slice(0, insertAt) + insertion + source.slice(insertAt),
    name,
    insertedSpan: { from: insertAt, to: insertAt },
    insertedLength: insertion.length
  };
}

function findNodeItemForSourceId(statement: PathStatement, sourceId: string): NodeItem | null {
  const statementHasTreeChildren = statement.items.some((candidate) => candidate.kind === "ChildOperation");
  const isSyntheticTreeChildStatement = statement.id.includes(":tree-child:");
  for (const item of statement.items) {
    if (item.kind !== "Node") {
      continue;
    }
    const shouldUseStatementSourceId =
      item.adornment != null ||
      statement.command === "node" ||
      statementHasTreeChildren ||
      isSyntheticTreeChildStatement;
    const itemSourceId = shouldUseStatementSourceId ? statement.id : item.id;
    if (itemSourceId === sourceId) {
      return item;
    }
  }
  return null;
}

function nodeNameInsertionOffset(source: string, statement: PathStatement, node: NodeItem): number | null {
  if (statement.command === "node") {
    if (node.optionsSpan) {
      return node.optionsSpan.to;
    }
    if (statement.options) {
      const optionEnd = statement.options.entries.reduce((max, entry) => Math.max(max, entry.span.to), statement.span.from);
      const rawAfterOptions = source.slice(optionEnd, statement.span.to);
      const closeIndex = rawAfterOptions.indexOf("]");
      if (closeIndex >= 0) {
        return optionEnd + closeIndex + 1;
      }
    }
    const raw = source.slice(statement.span.from, statement.span.to);
    const match = /^\\node\b/u.exec(raw);
    if (match) {
      return statement.span.from + match[0].length;
    }
    return null;
  }
  if (node.optionsSpan) {
    return node.optionsSpan.to;
  }
  const raw = source.slice(node.span.from, node.span.to);
  const match = /^\\node\b/u.exec(raw);
  if (match) {
    return node.span.from + match[0].length;
  }
  return null;
}

function nextGeneratedNodeName(source: string): string {
  const used = new Set<string>();
  for (const match of source.matchAll(GENERATED_NODE_NAME_RE)) {
    const name = match[1];
    if (name) {
      used.add(name);
    }
  }
  for (let index = 1; index < Number.MAX_SAFE_INTEGER; index += 1) {
    const candidate = `node${index}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `node${Date.now()}`;
}
