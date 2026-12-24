import { z } from 'zod';
import { editorStateSchema } from './editor-state';
import { snapshotRequestSchema } from './snapshot-protocol';

export const commandIdentitySchema = z.object({
  sessionId: z.string().uuid(),
  revision: z.number().int().positive(),
  requestId: z.string().min(1),
});
const identity = commandIdentitySchema.shape;
export const panelSchema = z.enum(['layers', 'properties']).nullable();
export type Panel = z.infer<typeof panelSchema>;
export const changedRangeSchema = z.object({ from: z.number().int().nonnegative(), to: z.number().int().nonnegative() })
  .refine(range => range.from <= range.to, 'A changed range ends before it starts');
export type ChangedRange = z.infer<typeof changedRangeSchema>;

export const hostCommandSchema = z.discriminatedUnion('action', [
  z.object({ ...identity, action: z.literal('load'), source: z.string(), fileName: z.string(),
    imageBaseUrl: z.string().optional(), nativeClipboard: z.boolean().optional(), state: editorStateSchema.optional(), autosave: z.literal(0).optional() }),
  z.object({ ...identity, action: z.literal('replace-source'), source: z.string(), changed: z.array(changedRangeSchema).nullable() }),
  z.object({ ...identity, action: z.literal('display'), fullscreen: z.boolean() }),
  z.object({ ...identity, action: z.literal('panel'), panel: panelSchema }),
  z.object({ ...identity, action: z.literal('dismiss-popover') }),
  z.object({ ...identity, action: z.literal('host-popover'), open: z.boolean() }),
  z.object({ ...identity, action: z.literal('undo-construction') }),
  z.object({ ...identity, action: z.literal('source') }),
  z.object({ ...identity, action: z.literal('zoom'),
    direction: z.enum(['in', 'out', 'fit', 'selection', 'normal']).optional(), scale: z.number().positive().optional(),
    factor: z.number().positive().optional(), at: z.object({ x: z.number(), y: z.number() }).optional() })
    .refine(command => [command.direction, command.scale, command.factor].filter(value => value !== undefined).length === 1
      && (command.factor === undefined) === (command.at === undefined)),
  z.object({ ...identity, action: z.literal('keyboard'), bottom: z.number().nonnegative() }),
  z.object({ ...identity, action: z.literal('clipboard-result'), targetRequestId: z.string().min(1), text: z.string().optional(), error: z.string().optional() }),
  z.object({ ...identity, action: z.literal('cancel'), targetRequestId: z.string().min(1) }),
  snapshotRequestSchema,
]);

export type HostCommand = z.infer<typeof hostCommandSchema>;
