import { z } from 'zod';

const coordinate = z.number();
const sampleSchema = z.object({
  x: coordinate, y: coordinate, time: coordinate,
  pressure: coordinate.optional(), altitude: coordinate.optional(),
  azimuth: coordinate.optional(), roll: coordinate.optional(),
  hoverHeight: coordinate.optional(), tiltX: coordinate.optional(), tiltY: coordinate.optional(),
  buttons: z.number().int().nonnegative().optional(),
  capabilities: z.number().int().nonnegative().optional(),
  id: z.number().int().nonnegative().optional(),
  tool: z.number().int().nonnegative().optional(),
  phase: z.number().int().nonnegative().optional(), predicted: z.boolean().optional(),
}).strict();
type Sample = z.infer<typeof sampleSchema>;
const SAMPLE_FIELDS = Object.keys(sampleSchema.shape) as (keyof Sample)[];

export const originalStrokeSchema = z.object({
  key: z.string().regex(/^[A-Za-z0-9_-]+$/),
  color: z.string().regex(/\S/u, 'Expected a colour'),
  opacity: z.number().gt(0).lt(1).optional(),
  lineWidth: z.number().positive().optional(),
  lineStyle: z.enum(['dashed', 'dotted']).optional(),
  smoothing: z.number().positive().optional(),
  samples: z.array(sampleSchema).min(2),
  outline: z.object({ path: z.string(), fill: z.string() }).strict().optional(),
  ends: z.object({ start: z.string().optional(), end: z.string().optional() }).strict().optional(),
}).strict();

export type OriginalStroke = z.infer<typeof originalStrokeSchema>;

const PT_PER_CM = 72.27 / 2.54;

export function smoothPolyline<Point extends { x: number; y: number }>(points: readonly Point[], centimetres: number): (Omit<Point, 'x' | 'y'> & { x: number; y: number })[] {
  return points.map((point, index) => {
    if (index === 0 || index === points.length - 1) return point;
    const dx = (points[index - 1].x + points[index + 1].x) / 2 - point.x;
    const dy = (points[index - 1].y + points[index + 1].y) / 2 - point.y;
    const displacement = Math.hypot(dx, dy);
    const amount = displacement === 0 ? 0 : Math.min(0.5, centimetres * PT_PER_CM / displacement);
    return { ...point, x: point.x + dx * amount, y: point.y + dy * amount };
  });
}

export const originalAssociationSchema = z.object({
  stroke: originalStrokeSchema,
  sourceIds: z.array(z.string()),
});

const packedSamplesSchema = z.object({
  fields: z.array(z.enum(SAMPLE_FIELDS as [keyof Sample, ...(keyof Sample)[]])),
  rows: z.array(z.array(z.union([z.number(), z.boolean(), z.null()]))),
}).strict();

function packSamples(samples: readonly Sample[]): z.infer<typeof packedSamplesSchema> {
  const fields = SAMPLE_FIELDS.filter((field) => samples.some((sample) => sample[field] !== undefined));
  return { fields, rows: samples.map((sample) => fields.map((field) => sample[field] ?? null)) };
}

function unpackSamples(packed: z.infer<typeof packedSamplesSchema>): Record<string, number | boolean>[] {
  return packed.rows.map((row) => Object.fromEntries(
    packed.fields.flatMap((field, index) => (row[index] === null || row[index] === undefined ? [] : [[field, row[index]]])),
  ));
}

export function strokeEnvelope(stroke: OriginalStroke, source: string): string {
  const record = JSON.stringify({ ...stroke, samples: packSamples(stroke.samples) });
  return `% workbench-ink:${encodeURIComponent(record)}\n\\begin{scope}\n${source}\n\\end{scope}\n% workbench-ink-end:${stroke.key}\n`;
}

export function withoutEmptyEnvelopes(source: string): string {
  return source.replace(/^[ \t]*% workbench-ink:[^\r\n]+\r?\n\\begin\{scope\}\s*\\end\{scope\}\r?\n% workbench-ink-end:[^\r\n]*(?:\r?\n|$)/gm, '');
}

const strokeRecordSchema = z.string().transform((text, context) => {
  let value: z.core.util.JSONType;
  try {
    value = JSON.parse(decodeURIComponent(text)) as z.core.util.JSONType;
  } catch {
    context.issues.push({ code: 'custom', message: 'The record is not URI-encoded JSON', input: text });
    return z.NEVER;
  }
  const packed = z.looseObject({ samples: packedSamplesSchema }).safeParse(value);
  return packed.success ? { ...packed.data, samples: unpackSamples(packed.data.samples) } : value;
}).pipe(originalStrokeSchema);

const readRecordTexts = new Map<string, ReturnType<typeof strokeRecordSchema.safeParse>>();
function readRecordText(text: string): ReturnType<typeof strokeRecordSchema.safeParse> {
  let read = readRecordTexts.get(text);
  if (read === undefined) {
    read = strokeRecordSchema.safeParse(text);
    readRecordTexts.set(text, read);
  }
  return read;
}

type StrokeRecords = {
  entries: { stroke: OriginalStroke; from: number; to: number; drawingFrom: number; drawingTo: number }[];
  unreadable: { from: number; reason: string }[];
};

let lastRecords: { source: string; records: StrokeRecords } | null = null;

function strokeRecords(source: string): StrokeRecords {
  if (lastRecords?.source === source) return lastRecords.records;
  const records: StrokeRecords = { entries: [], unreadable: [] };
  const keys = new Set<string>();
  for (const match of source.matchAll(/^[ \t]*% workbench-ink:([^\r\n]+)\r?\n/gm)) {
    const read = readRecordText(match[1]);
    if (!read.success) { records.unreadable.push({ from: match.index, reason: read.error.issues[0].message }); continue; }
    const stroke = read.data;
    if (keys.has(stroke.key)) { records.unreadable.push({ from: match.index, reason: `A record before this one has the key ${stroke.key}` }); continue; }
    const scopeFrom = match.index + match[0].length;
    const scope = /^\\begin\{scope\}\r?\n/.exec(source.slice(scopeFrom));
    if (scope === null) { records.unreadable.push({ from: match.index, reason: `No \\begin{scope} follows the record ${stroke.key}` }); continue; }
    const drawingFrom = scopeFrom + scope[0].length;
    const end = new RegExp(`(?:^|\\r?\\n)\\\\end\\{scope\\}\\r?\\n% workbench-ink-end:${stroke.key}(?=\\r?\\n|$)`).exec(source.slice(drawingFrom));
    if (end === null) { records.unreadable.push({ from: match.index, reason: `No "% workbench-ink-end:${stroke.key}" line closes the record` }); continue; }
    keys.add(stroke.key);
    const drawingTo = drawingFrom + end.index;
    records.entries.push({ stroke, from: match.index, to: drawingTo + end[0].length, drawingFrom, drawingTo });
  }
  lastRecords = { source, records };
  return records;
}

export function originalStrokes(source: string) {
  return strokeRecords(source).entries;
}

export function unreadableStrokeRecords(source: string) {
  return strokeRecords(source).unreadable;
}
