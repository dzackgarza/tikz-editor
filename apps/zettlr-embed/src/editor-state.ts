import { z } from 'zod';

export const toolModeSchema = z.enum([
  'select', 'lasso', 'erase', 'magnify', 'addFreehand', 'addLine', 'addArrow', 'addNode', 'addPoint',
  'addImage', 'addCircle', 'addRect', 'addEllipse', 'addArc', 'addPath', 'addBezier',
  'addShape', 'addMatrix', 'addGrid', 'addBucket',
]);

const statementMarkSchema = z.object({ from: z.number().int().nonnegative(), to: z.number().int().nonnegative(), text: z.string().min(1) });

export const editorStateSchema = z.object({
  activeFigureId: z.string().min(1),
  selection: z.array(z.string()),
  tool: toolModeSchema,
  viewport: z.object({ scale: z.number().positive(), centerX: z.number(), centerY: z.number() }),
  fitToContent: z.boolean(),
  locked: z.array(statementMarkSchema),
  hidden: z.array(statementMarkSchema),
});

export type EditorState = z.infer<typeof editorStateSchema>;
