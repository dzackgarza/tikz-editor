import { createSemanticEvaluationRun } from "../semantic/evaluate.js";
import { currentFrame } from "../semantic/context.js";
import { parseTikzForEdit, type EditParseOptions } from "./parse-options.js";
import type { WorldTransform } from "../coords/transforms.js";

export function resolveFigureCoordinateFrame(source: string, parseOptions: EditParseOptions = {}): WorldTransform {
  const parsed = parseTikzForEdit(source, parseOptions);
  return currentFrame(createSemanticEvaluationRun(parsed.figure, source).context).transform;
}
