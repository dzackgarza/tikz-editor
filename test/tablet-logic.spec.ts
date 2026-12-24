import { boundsInLatticeUnits, latticeStepCentimetres } from '../packages/core/src/edit/lattice-units';
import { resolveFigureCoordinateFrame } from '../packages/core/src/edit/coordinate-frame';
import { worldBounds, worldTransform, worldVector, pt } from '../packages/core/src/coords/index';
import { constrainTranslationToAxis, resolveToolCreateCurrentWorld } from '../packages/app/src/ui/canvas-panel/interaction-helpers';
import { resolveArcToolPoint } from '../packages/app/src/ui/canvas-panel/arc-tool';
import { editorReducer, makeInitialState } from '../packages/app/src/store/reducer';
import { APP_MENU_COMMAND_IDS as ID } from '../packages/app/src/app-menu/types';
import { SHORTCUT_COMMANDS, assignShortcuts, matchesCommand, parseShortcutOverrides, recordShortcut, shortcutConflict, shortcutLabel, shortcutsFor } from '../packages/app/src/settings/keybindings';
import { describe, expect, it } from 'vitest';
import { originalStrokes, strokeEnvelope, unreadableStrokeRecords, type OriginalStroke } from '../packages/app/src/original-ink';
import { tikzColorOptions, tikzColorValue } from '../packages/core/src/edit/color-value.js';
import { applyAddLayerAction, applyMoveIntoScopeAction } from '../packages/core/src/edit/actions/layer-actions.js';
import { parseStatementSnapshot } from '../packages/core/src/edit/statement-ops.js';
import { buildSnapContext, snapToolPointer, LATTICE_UNIT_PT } from '../packages/core/src/edit/snapping/index.js';
import { wp } from './coords-helpers.js';
import { applyEditAction } from '../packages/core/src/edit/actions.js';
import { resolveEligibleExplicitPath } from '../packages/core/src/edit/path-editing.js';
import { ensurePointHasName } from '../packages/core/src/edit/point-naming.js';
import { parseTikz } from '../packages/core/src/parser/index.js';
import { evaluateTikzFigure } from '../packages/core/src/semantic/evaluate.js';
import { cm } from './edit-actions-helpers.js';
import { resolvePointTarget } from '../packages/app/src/ui/canvas-panel/point-target.js';
import { computeDragCapability } from '../packages/app/src/ui/canvas-panel/drag-capability.js';
import { cuttablePath, remainingStatements, sweepCapsule } from '../packages/app/src/ui/canvas-panel/partial-erase.js';
import { commandsToSegments, splitPathIntoSubpaths, totalSegmentLength } from '../packages/core/src/geometry/path-sampler.js';

describe('tablet authoring logic', () => {
  it('encodes picker channels and separates opacity from xcolor', () => {
    expect(tikzColorOptions('draw', '#2196f3')).toEqual(['draw={rgb,255:red,33;green,150;blue,243}']);
    expect(tikzColorOptions('fill', 'rgba(33, 150, 243, 0.35)')).toEqual([
      'fill={rgb,255:red,33;green,150;blue,243}', 'fill opacity=0.35'
    ]);
    expect(tikzColorValue('#2196f380')).toEqual({ color: '{rgb,255:red,33;green,150;blue,243}', opacity: 128 / 255 });
    expect(tikzColorValue('blue!30!red')).toEqual({ color: 'blue!30!red', opacity: null });
    expect(() => tikzColorValue('#12345')).toThrow(Error);
  });

  it('writes opacity only below 1, and full opacity removes an authored one (data-model Colour)', () => {
    expect(tikzColorOptions('draw', 'rgba(33, 150, 243, 1)')).toEqual(['draw={rgb,255:red,33;green,150;blue,243}']);
    const source = String.raw`\begin{tikzpicture}
\draw[blue, draw opacity=0.5] (0,0) -- (1,1);
\end{tikzpicture}`;
    const opaque = applyEditAction(source, [], {
      kind: 'setProperty', elementId: 'path:0', level: 'command', key: 'draw', value: 'rgba(255,0,0,1)'
    });
    if (opaque.kind !== 'success') throw new Error(`setProperty failed: ${JSON.stringify(opaque)}`);
    expect(opaque.newSource).toContain('draw={rgb,255:red,255;green,0;blue,0}');
    expect(opaque.newSource).not.toContain('opacity');
  });

  it('quantizes a locked pointer but leaves a free pointer between lattice points', () => {
    const pointer = wp(3.4 * LATTICE_UNIT_PT, -2.3 * LATTICE_UNIT_PT);
    const context = buildSnapContext({ sceneElements: [], selectedSourceIds: [], zoom: 1 });
    const locked = snapToolPointer({ context, pointer, kind: 'line-end', settings: { latticeLock: true } });
    expect(locked.snappedPoint?.x).toBeCloseTo(3 * LATTICE_UNIT_PT, 8);
    expect(locked.snappedPoint?.y).toBeCloseTo(-2 * LATTICE_UNIT_PT, 8);
    const free = snapToolPointer({ context, pointer, kind: 'line-end', settings: { latticeLock: false } });
    expect(free.snappedPoint).toEqual(pointer);
  });

  it('attracts a free pointer to a guide only within the screen threshold', () => {
    const context = buildSnapContext({ sceneElements: [], selectedSourceIds: [], zoom: 2, guides: { x: [100] } });
    const near = snapToolPointer({ context, pointer: wp(103, 73), kind: 'line-end' });
    expect(near.snappedPoint).toEqual(wp(100, 73));
    const far = snapToolPointer({ context, pointer: wp(105, 73), kind: 'line-end' });
    expect(far.snappedPoint).toEqual(wp(105, 73));
  });

  it('moves a drawing into a named top-level scope without changing its geometry', () => {
    const source = String.raw`\begin{tikzpicture}
\draw[blue] (1,2) -- (4,6);
\end{tikzpicture}`;
    const added = applyAddLayerAction(source, 'Foreground');
    expect(added.kind).toBe('success');
    if (added.kind !== 'success') throw new Error('Adding a layer failed');
    const snapshot = parseStatementSnapshot(added.newSource);
    const scope = snapshot.all.find(ref => ref.statement.kind === 'Scope')!;
    const path = snapshot.all.find(ref => ref.statement.kind === 'Path')!;
    const moved = applyMoveIntoScopeAction(added.newSource, [path.id], scope.id);
    expect(moved.kind).toBe('success');
    if (moved.kind !== 'success') throw new Error('Moving into a layer failed');
    const after = parseStatementSnapshot(moved.newSource);
    const layer = after.all.find(ref => ref.statement.kind === 'Scope')!;
    const drawing = after.all.find(ref => ref.statement.kind === 'Path')!;
    expect(drawing.depth).toBe(1);
    expect(drawing.span.from).toBeGreaterThan(layer.span.from);
    expect(drawing.span.to).toBeLessThan(layer.span.to);
    expect(moved.newSource.slice(drawing.span.from, drawing.span.to)).toBe(String.raw`\draw[blue] (1,2) -- (4,6);`);
  });

  it('refuses to move a definition behind its user but permits moving an unrelated path', () => {
    const source = String.raw`\begin{tikzpicture}
\coordinate (A) at (1,2);
\draw (A) -- (4,6);
\draw[red] (2,3) -- (5,7);
\begin{scope}[name=Foreground]
\end{scope}
\end{tikzpicture}`;
    const snapshot = parseStatementSnapshot(source);
    const scope = snapshot.all.find(ref => ref.statement.kind === 'Scope')!;
    const definition = snapshot.all.find(ref => source.slice(ref.span.from, ref.span.to).startsWith('\\coordinate'))!;
    const independent = snapshot.all.find(ref => source.slice(ref.span.from, ref.span.to).startsWith('\\draw[red]'))!;
    expect(applyMoveIntoScopeAction(source, [independent.id], scope.id).kind).toBe('success');
    expect(applyMoveIntoScopeAction(source, [definition.id], scope.id).kind).toBe('unsupported');
  });
});

describe('saved command shortcuts', () => {
  const key = (value: string, modifiers: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) =>
    ({ key: value, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...modifiers });

  it('replaces defaults, clears them explicitly, and matches every modifier exactly', () => {
    expect(matchesCommand(ID.INSERT_LINE, key('l'), {})).toBe(true);
    const overrides = { [ID.INSERT_LINE]: ['CmdOrCtrl+Alt+L'] };
    expect(matchesCommand(ID.INSERT_LINE, key('l'), overrides)).toBe(false);
    expect(matchesCommand(ID.INSERT_LINE, key('l', { ctrlKey: true, altKey: true }), overrides)).toBe(true);
    expect(matchesCommand(ID.INSERT_LINE, key('l', { metaKey: true, altKey: true }), overrides)).toBe(true);
    expect(matchesCommand(ID.INSERT_LINE, key('l', { ctrlKey: true }), overrides)).toBe(false);
    expect(matchesCommand(ID.INSERT_LINE, key('l', { ctrlKey: true, altKey: true, shiftKey: true }), overrides)).toBe(false);
    expect(matchesCommand(ID.INSERT_LINE, key('l'), { [ID.INSERT_LINE]: [] })).toBe(false);
  });

  it('parses persisted replacements and clears without accepting malformed bindings', () => {
    const saved = { [ID.INSERT_LINE]: ['CmdOrCtrl+Alt+L'], [ID.DELETE]: [], 'obsolete.command': ['Q'] };
    const parsed = parseShortcutOverrides(JSON.parse(JSON.stringify(saved)));
    expect(parsed).toEqual({ [ID.INSERT_LINE]: ['CmdOrCtrl+Alt+L'], [ID.DELETE]: [] });
    expect(parseShortcutOverrides({ [ID.INSERT_LINE]: ['Hyper+L'] })).toEqual({});
    expect(parseShortcutOverrides({ [ID.INSERT_LINE]: false })).toEqual({});
    expect(matchesCommand(ID.DELETE, key('Delete'), parsed)).toBe(false);
    expect(matchesCommand(ID.DELETE, key('Delete'), {})).toBe(true);
  });

  it('records real keys and identifies the command that owns a conflicting binding', () => {
    expect(recordShortcut(key('Control', { ctrlKey: true }))).toBeNull();
    expect(recordShortcut(key('l', { ctrlKey: true, altKey: true }))).toBe('CmdOrCtrl+Alt+L');
    expect(shortcutConflict(ID.INSERT_LINE, 'CmdOrCtrl+Z', {}, true)?.id).toBe(ID.UNDO);
    expect(shortcutConflict(ID.INSERT_LINE, 'CmdOrCtrl+Z', { [ID.UNDO]: [] }, true)).toBeUndefined();
    const space = recordShortcut(key(' '))!;
    expect(matchesCommand(ID.TOOL_SELECT, key(' '), { [ID.TOOL_SELECT]: [space] })).toBe(true);
    const plus = recordShortcut(key('+', { ctrlKey: true, shiftKey: true }))!;
    expect(matchesCommand(ID.ZOOM_IN, key('+', { ctrlKey: true, shiftKey: true }), { [ID.ZOOM_IN]: [plus] })).toBe(true);
  });

  it('gives no two commands the same default and moves a taken shortcut as GNOME Settings does', () => {
    const defaults = SHORTCUT_COMMANDS.flatMap(command => command.defaults.map(shortcut => shortcutLabel(shortcut)));
    expect(new Set(defaults).size).toBe(defaults.length);
    expect(matchesCommand(ID.EDIT_EQUATION, key('e', { ctrlKey: true, shiftKey: true }), {})).toBe(false);
    const moved = assignShortcuts(ID.ALIGN_LEFT, ['CmdOrCtrl+Shift+='], {}, true);
    expect(shortcutsFor(ID.ALIGN_LEFT, moved)).toEqual(['CmdOrCtrl+Shift+=']);
    expect(shortcutsFor(ID.ZOOM_IN, moved)).toEqual(['CmdOrCtrl+=']);
    const reset = assignShortcuts(ID.ZOOM_IN, undefined, moved, true);
    expect(shortcutsFor(ID.ZOOM_IN, reset)).toEqual(shortcutsFor(ID.ZOOM_IN, {}));
    expect(shortcutsFor(ID.ALIGN_LEFT, reset)).toEqual([]);
    expect(reset[ID.ZOOM_IN]).toBeUndefined();
  });

  it('names the active command that owns a shortcut and ignores inactive desktop-only commands', () => {
    expect(shortcutConflict(ID.INSERT_LINE, 'CmdOrCtrl+S', {}, true)?.id).toBe(ID.SAVE_DOCUMENT);
    expect(shortcutConflict(ID.INSERT_LINE, 'CmdOrCtrl+Q', {}, true)).toBeUndefined();
  });

  it('detects the Meta half of a portable shortcut without conflating distinct Ctrl bindings', () => {
    const overrides = { [ID.UNDO]: ['Meta+Z'] };
    expect(shortcutConflict(ID.INSERT_LINE, 'CmdOrCtrl+Z', overrides, true)?.id).toBe(ID.UNDO);
    expect(shortcutConflict(ID.INSERT_LINE, 'Ctrl+Z', overrides, true)).toBeUndefined();
  });

  it('covers every runtime command including contextual commands and tools without defaults', () => {
    expect(SHORTCUT_COMMANDS.map(command => command.id).sort()).toEqual(Object.values(ID).sort());
    expect(SHORTCUT_COMMANDS.find(command => command.id === ID.TOOL_LASSO)?.embedded).toBe(true);
    expect(SHORTCUT_COMMANDS.find(command => command.id === ID.TOOL_LASSO)?.defaults).toEqual([]);
  });
});

describe('tablet geometry constraints and bounds', () => {
  it('keeps snapped translations on the dominant canvas axis and leaves a stationary pointer stationary', () => {
    expect(constrainTranslationToAxis(worldVector(pt(100), pt(30)), worldVector(pt(99), pt(5)))).toEqual(worldVector(pt(99), pt(0)));
    expect(constrainTranslationToAxis(worldVector(pt(10), pt(-100)), worldVector(pt(5), pt(-99)))).toEqual(worldVector(pt(0), pt(-99)));
    expect(constrainTranslationToAxis(worldVector(pt(0), pt(0)), worldVector(pt(5), pt(5)))).toEqual(worldVector(pt(0), pt(0)));
  });

  it('ends an arc on a lattice point of its circle within reach, else on a common angle, else where the pen points', () => {
    const unit = LATTICE_UNIT_PT;
    const rules = { latticeLock: true, constrainAngle: false, bypassLattice: false, latticeTransform: undefined, reachWorld: 6 };
    const draft = { center: wp(10 * unit, -3 * unit), start: wp(12 * unit, -1 * unit) };
    const towards = (degrees: number, radius = Math.SQRT2 * 2 * unit) =>
      wp(10 * unit + radius * Math.cos(degrees * Math.PI / 180), -3 * unit + radius * Math.sin(degrees * Math.PI / 180));
    const half = resolveArcToolPoint(draft, towards(227), towards(227), rules);
    expect(half).toEqual({ point: wp(8 * unit, -5 * unit), target: 'named', label: 'Lattice' });
    const up = resolveArcToolPoint(draft, towards(91), towards(91), rules);
    expect(up.target === 'named' && up.label).toBe('Angle');
    expect(Math.atan2(up.point.y + 3 * unit, up.point.x - 10 * unit) * 180 / Math.PI).toBeCloseTo(90, 8);
    expect(Math.hypot(up.point.x - 10 * unit, up.point.y + 3 * unit)).toBeCloseTo(Math.SQRT2 * 2 * unit, 8);
    const free = resolveArcToolPoint(draft, towards(101), towards(101), rules);
    expect(free.target).toBe('none');
    expect(Math.atan2(free.point.y + 3 * unit, free.point.x - 10 * unit) * 180 / Math.PI).toBeCloseTo(101, 8);
    const stepped = resolveArcToolPoint(draft, towards(227), towards(227), { ...rules, constrainAngle: true });
    expect(stepped.target === 'named' && stepped.label).toBe('Angle');
    expect(Math.atan2(stepped.point.y + 3 * unit, stepped.point.x - 10 * unit) * 180 / Math.PI).toBeCloseTo(-135, 8);
    const offLattice = resolveArcToolPoint({ center: wp(-unit, 4.5 * unit), start: wp(unit, 5 * unit) }, wp(-unit + 0.05 * unit, 7 * unit), wp(-unit + 0.05 * unit, 7 * unit), rules);
    expect(offLattice.target === 'named' && offLattice.label).toBe('Angle');
    expect(offLattice.point.x).toBeCloseTo(-unit, 8);
    expect(resolveArcToolPoint({ center: draft.center }, towards(10), wp(13 * unit, -3 * unit), rules)).toEqual({ point: wp(13 * unit, -3 * unit), target: 'engine' });
  });

  it('constrains a free line to fifteen degrees and a rectangle to a square', () => {
    const start = wp(0, 0);
    const pointer = wp(100, 30);
    expect(resolveToolCreateCurrentWorld(start, pointer, 'addLine', false)).toEqual(pointer);
    const line = resolveToolCreateCurrentWorld(start, pointer, 'addLine', true);
    expect(Math.atan2(line.y, line.x) * 180 / Math.PI).toBeCloseTo(15, 8);
    const rectangle = resolveToolCreateCurrentWorld(start, pointer, 'addRect', true);
    expect(Math.abs(rectangle.x)).toBeCloseTo(Math.abs(rectangle.y), 8);
  });

  it('converts scaled and shifted world bounds back into source lattice steps', () => {
    const unit = LATTICE_UNIT_PT;
    const frame = worldTransform(2, 0, 0, .5, 13, -7);
    const bounds = worldBounds(pt(-4 * unit + 13), pt(-1.5 * unit - 7), pt(8 * unit + 13), pt(3 * unit - 7));
    const result = boundsInLatticeUnits(bounds, frame)!;
    expect(result.x).toBeCloseTo(-2, 8);
    expect(result.y).toBeCloseTo(-3, 8);
    expect(result.width).toBeCloseTo(6, 8);
    expect(result.height).toBeCloseTo(9, 8);
  });

  it('handles a rotated lattice and reports a collapsed lattice as unavailable', () => {
    const unit = LATTICE_UNIT_PT;
    const bounds = worldBounds(pt(-6 * unit), pt(unit), pt(-2 * unit), pt(4 * unit));
    expect(boundsInLatticeUnits(bounds, worldTransform(0, 1, -1, 0, 0, 0))).toEqual({ x: 1, y: 2, width: 3, height: 4 });
    expect(boundsInLatticeUnits(bounds, worldTransform(0, 0, 0, 1, 0, 0))).toBeNull();
  });
});

describe('a move gesture written from its base source', () => {
  const mergeKey = 'drag-element:path:1:7';
  const step = (
    state: ReturnType<typeof makeInitialState>,
    precomputedSource: string,
    newSource: string,
    precomputedAgainstGestureBase = true
  ) =>
    editorReducer(state, {
      type: 'APPLY_EDIT_ACTION',
      action: { kind: 'moveElements', elementIds: ['path:1'], delta: wp(0, 0) },
      historyMergeKey: mergeKey,
      precomputedSource,
      precomputedAgainstGestureBase,
      precomputedResult: { kind: 'success', newSource, patches: [] }
    });

  it('accepts each step precomputed against the source the gesture started from and patches the current source', () => {
    const initial = makeInitialState();
    const base = initial.source;
    const first = `${base}\n\\draw (0.33,0) -- (1,0);`;
    const second = `${base}\n\\draw (0.5,0) -- (1,0);`;
    const afterSecond = step(step(initial, base, first), base, second);
    expect(afterSecond.source).toBe(second);
    expect(afterSecond.historyStep).toBe(initial.historyStep + 1);
    const entry = afterSecond.lastStep;
    expect(entry?.sourceBefore).toBe(base);
    expect(entry?.sourceAfter).toBe(second);
    const patches = afterSecond.lastEditPatches;
    expect(patches).toHaveLength(1);
    const patch = patches![0]!;
    expect(first.slice(0, patch.oldSpan.from) + patch.replacement + first.slice(patch.oldSpan.to)).toBe(second);
  });

  it('does not accept a step precomputed against a source that is neither current nor the gesture base', () => {
    const initial = makeInitialState();
    const base = initial.source;
    const first = `${base}\n\\draw (0.33,0) -- (1,0);`;
    const afterFirst = step(initial, base, first);
    const stale = step(afterFirst, `${base}\n% elsewhere`, `${base}\n\\draw (2,0) -- (3,0);`);
    expect(stale.source).toBe(first);
  });

  it('does not let a per-element write that shares the merge key replace the steps before it', () => {
    const initial = makeInitialState();
    const base = initial.source;
    const first = `${base}\n\\draw (0.33,0) -- (1,0);`;
    const afterFirst = step(initial, base, first);
    const perElement = step(afterFirst, base, `${base}\n\\draw (0.5,0) -- (1,0);`, false);
    expect(perElement.source).toBe(first);
  });
});

describe('attached relationships written as TikZ references', () => {
  const handlesOf = (source: string) => evaluateTikzFigure(parseTikz(source, { recover: true }).figure, source).editHandles;
  const figure = (body: string) => `\\begin{tikzpicture}\n${body}\n\\end{tikzpicture}`;

  it('keeps nodes and coordinates that follow an anchor inside that anchor when asked to', () => {
    const source = figure('\\draw (0,0) coordinate (p1) -- (1,0) node[auto] {x} -- (2,1);');
    const refused = resolveEligibleExplicitPath(source, 'path:0');
    expect(refused.kind).toBe('ineligible');
    const resolved = resolveEligibleExplicitPath(source, 'path:0', {}, { allowAttachedNodes: true });
    expect(resolved.kind).toBe('eligible');
    if (resolved.kind !== 'eligible') return;
    expect(resolved.analysis.anchors.map((anchor) => anchor.raw)).toEqual(['(0,0) coordinate (p1)', '(1,0) node[auto] {x}', '(2,1)']);
    expect(resolved.analysis.segments.map((segment) => segment.raw)).toEqual(['-- (1,0) node[auto] {x}', '-- (2,1)']);
  });

  it('writes a label as a node on the nearest segment, positioned along it and on the pointer side, in a colour other than black', () => {
    const source = figure('\\draw (5,3) -- (9,3);');
    const handles = handlesOf(source);
    const above = applyEditAction(source, handles, { kind: 'addPathAttachedNode', elementId: 'path:0', point: wp(cm(7), cm(3.2)), text: 'node', textColor: 'black' });
    expect(above.kind).toBe('success');
    if (above.kind !== 'success') return;
    expect(above.newSource).toBe(figure('\\draw (5,3) -- (9,3) node[midway,auto] {node};'));
    const belowNearStart = applyEditAction(source, handles, { kind: 'addPathAttachedNode', elementId: 'path:0', point: wp(cm(6), cm(2.8)), text: 'node', textColor: 'black' });
    expect(belowNearStart.kind).toBe('success');
    if (belowNearStart.kind !== 'success') return;
    expect(belowNearStart.newSource).toBe(figure('\\draw (5,3) -- (9,3) node[near start,auto=right] {node};'));
    const second = applyEditAction(above.newSource, handlesOf(above.newSource), { kind: 'addPathAttachedNode', elementId: 'path:0', point: wp(cm(8.9), cm(3.1)), text: 'end', textColor: 'blue' });
    expect(second.kind).toBe('success');
    if (second.kind !== 'success') return;
    expect(second.newSource).toBe(figure('\\draw (5,3) -- (9,3) node[midway,auto] {node} node[at end,auto,text=blue] {end};'));
  });

  it('names the point a stroke end attaches to and reuses the name it already has', () => {
    const source = figure('\\node[draw] (A) at (2,6) {A};\n\\node[draw] at (1,1) {B};\n\\draw (3.37,8.61) -- (7.23,9.29);\n\\draw (0,0) -- (p1);');
    const handles = handlesOf(source);
    const named = handles.find((handle) => handle.kind === 'node-position' && handle.sourceRef.sourceId === 'path:0')!;
    expect(ensurePointHasName(source, named, {})).toEqual({ source, reference: 'A', insertedAt: null });
    const unnamed = handles.find((handle) => handle.kind === 'node-position' && handle.sourceRef.sourceId === 'path:1')!;
    const namedNode = ensurePointHasName(source, unnamed, {})!;
    expect(namedNode.reference).toBe('node1');
    expect(namedNode.source).toContain('\\node[draw] (node1) at (1,1) {B};');
    const start = handles.find((handle) => handle.kind === 'path-point' && handle.sourceRef.sourceId === 'path:2' && handle.sourceText === '(3.37,8.61)')!;
    const first = ensurePointHasName(source, start, {})!;
    expect(first.reference).toBe('p2');
    expect(first.source).toContain('\\draw (3.37,8.61) coordinate (p2) -- (7.23,9.29);');
    expect(first.insertedAt).toBe(source.indexOf('(3.37,8.61)') + '(3.37,8.61)'.length);
    const again = handlesOf(first.source).find((handle) => handle.kind === 'path-point' && handle.sourceRef.sourceId === 'path:2' && handle.sourceText === '(3.37,8.61)')!;
    expect(ensurePointHasName(first.source, again, {})).toEqual({ source: first.source, reference: 'p2', insertedAt: null });
  });

  it('lands the pen on the defining point, not on a reference that follows it', () => {
    const source = figure('\\draw (3.37,8.61) coordinate (p1) -- (7.23,9.29);\n\\draw (p1) -- (5,9);');
    const handles = handlesOf(source);
    const defining = handles.find((handle) => handle.sourceText === '(3.37,8.61)')!;
    const reference = handles.find((handle) => handle.sourceText === '(p1)')!;
    const capability = computeDragCapability(handles);
    expect(capability.draggableHandleIds.has(reference.id)).toBe(true);
    const target = resolvePointTarget({ world: reference.world, scale: 1, handles, draggableHandleIds: capability.draggableHandleIds, lockedSourceIds: new Set() });
    expect(target).toEqual({ handle: defining, movable: true });
  });
});

describe('lattice step physical size', () => {
  const step = (options: string) =>
    latticeStepCentimetres(resolveFigureCoordinateFrame(`\\begin{tikzpicture}${options}\n\\draw (0,0) -- (1,1);\n\\end{tikzpicture}`));

  it('measures one step from the figure options x, y, and scale', () => {
    expect(step('')).toEqual({ x: 1, y: 1 });
    expect(step('[x=2cm,y=2cm]')).toEqual({ x: 2, y: 2 });
    expect(step('[scale=0.5]')).toEqual({ x: 0.5, y: 0.5 });
    expect(step('[x=1in]')).toEqual({ x: 2.54, y: 1 });
    expect(step('[x=2cm,y=0.5cm]')).toEqual({ x: 2, y: 0.5 });
  });

  it('measures the length of a skewed lattice vector', () => {
    expect(step('[x={(1cm,1cm)},y={(-1cm,1cm)}]')).toEqual({ x: 1.414, y: 1.414 });
  });
});

describe('the eraser cuts a path that is not explicit lines and curves', () => {
  const figure = (body: string) => `\\begin{tikzpicture}\n${body}\n\\end{tikzpicture}`;
  const evaluate = (source: string) => evaluateTikzFigure(parseTikz(source, { recover: true, includeContextDefinitions: true }).figure, source);
  const sweep = (source: string, from: [number, number], to: [number, number], radius: number) => {
    const scene = evaluate(source);
    const path = cuttablePath(source, 'path:0', scene.editHandles, {}, scene.scene.elements);
    if (!path) return null;
    const pieces = remainingStatements(path, sweepCapsule(wp(cm(from[0]), cm(from[1])), wp(cm(to[0]), cm(to[1])), cm(radius)), cm(radius) / 20);
    return pieces && source.slice(0, path.span.from) + pieces.join('\n') + source.slice(path.span.to);
  };
  const ends = (source: string) => evaluate(source).scene.elements.flatMap((element) => element.kind === 'Path' ? splitPathIntoSubpaths(element.commands) : []).flatMap((commands) => {
    const points = commands.flatMap((command) => command.kind === 'Z' ? [] : [command.to]);
    return [points[0]!, points[points.length - 1]!].map((point) => [point.x / cm(1), point.y / cm(1)] as [number, number]);
  });
  const drawnLength = (source: string) => evaluate(source).scene.elements.reduce((sum, element) => sum + (element.kind === 'Path' ? totalSegmentLength(commandsToSegments(element.commands)) : 0), 0) / cm(1);
  const distanceToSegment = ([x, y]: [number, number], [ax, ay]: [number, number], [bx, by]: [number, number]) => {
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
  };

  it('leaves a rotated ellipse as one arc of the same ellipse that ends at the edge of the sweep', () => {
    const along = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)] as const;
    const from: [number, number] = [2.5 * along[0], 2.5 * along[1]], to: [number, number] = [3.5 * along[0], 3.5 * along[1]];
    const result = sweep(figure('\\draw[rotate=30] (0,0) ellipse (3 and 1.5);'), from, to, 0.2)!;
    expect(result).toMatch(/^\\begin\{tikzpicture\}\n\\draw\[rotate=30\] \([^)]*\) arc\[start angle=[-\d.]+, end angle=[-\d.]+, x radius=3, y radius=1\.5\];\n\\end\{tikzpicture\}$/);
    const cutEnds = ends(result);
    expect(cutEnds).toHaveLength(2);
    for (const end of cutEnds) {
      const local = [end[0] * along[0] + end[1] * along[1], -end[0] * along[1] + end[1] * along[0]];
      expect((local[0]! / 3) ** 2 + (local[1]! / 1.5) ** 2).toBeCloseTo(1, 2);
      expect(distanceToSegment(end, from, to)).toBeCloseTo(0.2, 2);
    }
    expect(Math.hypot(cutEnds[0]![0] - cutEnds[1]![0], cutEnds[0]![1] - cutEnds[1]![1])).toBeCloseTo(0.4, 1);
  });

  it('keeps a grid one statement and removes only the swept length of one line', () => {
    const source = figure('\\draw[gray] (0,0) grid (2,2);');
    expect(drawnLength(source)).toBeCloseTo(12, 6);
    const result = sweep(source, [0.5, 0.9], [0.5, 1.1], 0.1)!;
    expect(result.match(/\\draw\[gray\]/g)).toHaveLength(1);
    expect(drawnLength(result)).toBeCloseTo(11.8, 3);
    const cutEnds = ends(result).filter((end) => Math.abs(end[1] - 1) < 1e-3 && end[0] > 0.01 && end[0] < 0.99).map((end) => end[0]).sort();
    expect(cutEnds[0]).toBeCloseTo(0.4, 3);
    expect(cutEnds[1]).toBeCloseTo(0.6, 3);
  });

  it('cuts a bent `to` path into two curves that keep its ends', () => {
    const result = sweep(figure('\\draw[->] (0,0) to[bend left] (4,0);'), [2, -2], [2, 2], 0.2)!;
    expect(result.match(/\\draw\[->\]/g)).toHaveLength(2);
    const points = ends(result);
    expect(points).toHaveLength(4);
    expect(points.filter((point) => Math.hypot(point[0], point[1]) < 1e-3 || Math.hypot(point[0] - 4, point[1]) < 1e-3)).toHaveLength(2);
    expect(points.filter((point) => Math.abs(Math.abs(point[0] - 2) - 0.2) < 2e-3)).toHaveLength(2);
  });

  it('does not cut a path whose pieces it cannot write', () => {
    expect(sweep(figure('\\draw (0,0) -- node[above] {a} (4,0);'), [2, -1], [2, 1], 0.2)).toBeNull();
    expect(sweep(figure('\\draw plot coordinates {(0,0) (2,1) (4,0)};'), [2, 0], [2, 2], 0.2)).toBeNull();
  });
});

describe('stroke records in the source', () => {
  const stroke = (key: string): OriginalStroke => ({ key, color: 'black', samples: [{ x: 0, y: 0, time: 0 }, { x: 1, y: 1, time: 16 }] });
  const good = strokeEnvelope(stroke('good'), String.raw`\draw (0,0) -- (1,1);`);
  const record = (value: string, key: string) => `% workbench-ink:${value}\n\\begin{scope}\n\\draw (2,2) -- (3,3);\n\\end{scope}\n% workbench-ink-end:${key}\n`;
  const encoded = (value: OriginalStroke & { intent?: string }) => encodeURIComponent(JSON.stringify(value));

  it.each([
    ['a field this build does not define', record(encoded({ ...stroke('k1'), intent: 'geometry' }), 'k1')],
    ['a text that is not JSON', record('%7Bnot-json', 'k1')],
    ['a text that is not URI-encoded', record('%E0%A4%A', 'k1')],
    ['a key that a record before it has', record(encoded(stroke('good')), 'good')],
    ['no scope after the comment', `% workbench-ink:${encoded(stroke('k1'))}\n\\draw (2,2) -- (3,3);\n`],
    ['no end line', `% workbench-ink:${encoded(stroke('k1'))}\n\\begin{scope}\n\\draw (2,2) -- (3,3);\n\\end{scope}\n`],
  ])('reads the stroke beside a record with %s, and reports that record', (_name, unreadable) => {
    const source = `\\begin{tikzpicture}\n${good}${unreadable}\\end{tikzpicture}\n`;
    expect(originalStrokes(source).map((entry) => [entry.stroke.key, source.slice(entry.drawingFrom, entry.drawingTo)]))
      .toEqual([['good', String.raw`\draw (0,0) -- (1,1);`]]);
    expect(unreadableStrokeRecords(source).map((item) => item.from)).toEqual([source.indexOf(unreadable)]);
  });

  it('reads a stroke that follows an unreadable record', () => {
    const unreadable = record('%7Bnot-json', 'k1');
    const source = `\\begin{tikzpicture}\n${unreadable}${good}\\end{tikzpicture}\n`;
    expect(originalStrokes(source).map((entry) => entry.stroke.key)).toEqual(['good']);
    expect(unreadableStrokeRecords(source).map((item) => item.from)).toEqual([source.indexOf(unreadable)]);
  });
});
