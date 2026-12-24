import { parseTikz } from "../../parser/index.js";
import type { PathItem, PathStatement } from "../../ast/types.js";
import type { OptionListAst } from "../../options/types.js";
import { parseCoordinateLike, parseLength } from "../../semantic/coords/parse-length.js";
import type { SceneElement } from "../../semantic/types.js";
import type { StyleChainEntry } from "../../semantic/style-chain.js";
import { PT_PER_CM } from "../format.js";
import { axisLatticeScale, type AxisLatticeScale } from "../lattice-units.js";
import { resolveFigureCoordinateFrame } from "../coordinate-frame.js";
import type { EditParseOptions } from "../parse-options.js";
import { normalizeOptionKey } from "../option-key.js";
import { findPathStatementById } from "../statement-find.js";

const GRID_DEFAULT_STEP_PT = PT_PER_CM;

export type GridInspectorState =
  | { keywordId: string; skewed: false; step: number; xstep: number; ystep: number }
  | { keywordId: string; skewed: true };

export function resolveGridInspectorState(
  element: SceneElement,
  source: string,
  parseOptions: EditParseOptions = {}
): GridInspectorState | null {
  const pathStatement = findPathStatementInSource(source, element.sourceRef.sourceId, parseOptions);
  if (!pathStatement) {
    return null;
  }

  const gridKeywords = collectGridKeywords(pathStatement.items);
  if (gridKeywords.length !== 1) {
    return null;
  }

  const gridKeyword = gridKeywords[0];
  if (!gridKeyword) {
    return null;
  }
  const scale = axisLatticeScale(resolveFigureCoordinateFrame(source, parseOptions));
  const values = resolveGridStepValuesFromStyleChainAndOptions(element.styleChain, gridKeyword.options, scale);
  if ("skewed" in values) return { keywordId: gridKeyword.keyword.id, skewed: true };
  return {
    keywordId: gridKeyword.keyword.id,
    skewed: false,
    step: values.step,
    xstep: values.xstep,
    ystep: values.ystep
  };
}

export function findPathStatementInSource(source: string, sourceId: string, parseOptions: EditParseOptions = {}): PathStatement | null {
  if (
    parseOptions.analysisView?.source === source &&
    parseOptions.analysisView.activeFigureId === parseOptions.activeFigureId
  ) {
    return parseOptions.analysisView.findPathStatement(sourceId);
  }
  const parsed = parseTikz(source, {
    recover: true,
    activeFigureId: parseOptions.activeFigureId,
  });
  return findPathStatementById(parsed.figure.body, sourceId);
}

function collectGridKeywords(
  items: readonly PathItem[]
): Array<{ keyword: Extract<PathItem, { kind: "PathKeyword" }>; options: Extract<PathItem, { kind: "PathOption" }> | null }> {
  const collected: Array<{ keyword: Extract<PathItem, { kind: "PathKeyword" }>; options: Extract<PathItem, { kind: "PathOption" }> | null }> = [];

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (!item) {
      continue;
    }
    if (item.kind === "PathKeyword" && item.keyword === "grid") {
      const next = items[index + 1];
      collected.push({
        keyword: item,
        options: next?.kind === "PathOption" ? next : null
      });
      continue;
    }
    if (item.kind === "ChildOperation") {
      collected.push(...collectGridKeywords(item.body));
    }
  }

  return collected;
}

function resolveGridStepValuesFromStyleChainAndOptions(
  styleChain: readonly StyleChainEntry[],
  optionItem: Extract<PathItem, { kind: "PathOption" }> | null,
  scale: AxisLatticeScale
): GridStepValues {
  const optionLists = [
    ...styleChain.flatMap((entry) => entry.rawOptions),
    ...(optionItem ? [optionItem.options] : [])
  ];

  return resolveGridStepValuesFromOptionLists(optionLists, scale);
}

type GridStepValues = { step: number; xstep: number; ystep: number } | { skewed: true };

function resolveGridStepValuesFromOptionLists(optionLists: readonly OptionListAst[], scale: AxisLatticeScale): GridStepValues {
  if (scale.x === null || scale.y === null) return { skewed: true };
  const { x: ptPerX, y: ptPerY } = scale;
  let xstep = GRID_DEFAULT_STEP_PT / ptPerX;
  let ystep = GRID_DEFAULT_STEP_PT / ptPerY;

  for (const optionList of optionLists) {
    for (const entry of optionList.entries) {
      if (entry.kind !== "kv") {
        continue;
      }

      const key = normalizeOptionKey(entry.key);
      if (key === "step") {
        const pair = parseCoordinateLike(entry.valueRaw);
        const x = parseGridStepUnits(pair ? pair.x : entry.valueRaw, ptPerX);
        const y = parseGridStepUnits(pair ? pair.y : entry.valueRaw, ptPerY);
        if (x == null || y == null) {
          continue;
        }
        xstep = x;
        ystep = y;
        continue;
      }

      if (key === "xstep" || key === "x step") {
        const parsed = parseGridStepUnits(entry.valueRaw, ptPerX);
        if (parsed != null) {
          xstep = parsed;
        }
        continue;
      }

      if (key === "ystep" || key === "y step") {
        const parsed = parseGridStepUnits(entry.valueRaw, ptPerY);
        if (parsed != null) {
          ystep = parsed;
        }
      }
    }
  }

  return {
    step: Math.abs(xstep - ystep) <= 1e-6 ? xstep : GRID_DEFAULT_STEP_PT / ptPerX,
    xstep,
    ystep
  };
}

function parseGridStepUnits(raw: string, ptPerUnit: number): number | null {
  const trimmed = raw.trim();
  const value = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed) ? Number(trimmed) : (parseLength(trimmed, "pt") ?? NaN) / ptPerUnit;
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  return normalizeTinyNumber(value);
}

function normalizeTinyNumber(value: number): number {
  return Math.abs(value) <= 1e-9 ? 0 : value;
}
