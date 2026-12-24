import { describe, expect, it } from "vitest";

import { computeSnapshot } from "../packages/app/src/compute.js";
import { createIncrementalParseSession, parseTikz } from "../packages/core/src/parser/index.js";
import { evaluateTikzFigure } from "../packages/core/src/semantic/evaluate.js";
import { createIncrementalSemanticSession } from "../packages/core/src/semantic/incremental.js";


const stroke = (key: string, draw: string): string =>
  `% workbench-ink:%7B%22key%22%3A%22${key}%22%7D\n\\begin{scope}\n${draw}\n\\end{scope}\n% workbench-ink-end:${key}\n`;

const insertBeforeEnd = (source: string, text: string, figure = 0): string => {
  let at = -1;
  for (let index = 0; index <= figure; index += 1) at = source.indexOf("\\end{tikzpicture}", at + 1);
  const lineStart = source.lastIndexOf("\n", at - 1) + 1;
  const offset = /^[ \t]*$/.test(source.slice(lineStart, at)) ? lineStart : at;
  return source.slice(0, offset) + text + source.slice(offset);
};

const parseWhole = (source: string, activeFigureId?: string) =>
  parseTikz(source, { recover: true, includeContextDefinitions: true, activeFigureId });

function expectAppendsEquivalent(
  base: string,
  additions: readonly string[],
  figure = 0,
  evaluation: "incremental" | "full" = "incremental"
): void {
  const activeFigureId = `figure:${figure}`;
  const parseSession = createIncrementalParseSession();
  const seeded = parseWhole(base, activeFigureId);
  parseSession.prime(seeded, { activeFigureId, includeContextDefinitions: true, sourceRevision: 0 });
  const semanticSession = createIncrementalSemanticSession();
  semanticSession.evaluate({ figure: seeded.figure, source: base, hints: { trigger: "other" } });

  let source = base;
  additions.forEach((addition, index) => {
    source = insertBeforeEnd(source, addition, figure);
    const whole = parseWhole(source, activeFigureId);
    const appended = parseSession.append({ source, sourceRevision: index + 1, activeFigureId, includeContextDefinitions: true });
    expect(appended, `addition ${index} was not taken as an append`).not.toBeNull();
    expect(appended!.stats.strategy).toBe("incremental");
    expect(appended!.stats.reparsedStatementCount).toBeGreaterThan(0);
    expect(appended!.parse.figure).toEqual(whole.figure);
    expect(appended!.parse.figures).toEqual(whole.figures);
    expect(appended!.parse.diagnostics).toEqual(whole.diagnostics);
    expect(appended!.parse.activeFigureId).toBe(whole.activeFigureId);
    expect(appended!.parse.nextStatementIndex).toBe(whole.nextStatementIndex);

    const evaluated = semanticSession.evaluate({ figure: appended!.parse.figure, source, hints: { trigger: "append" } });
    expect(evaluated.stats.strategy).toBe(evaluation);
    if (evaluation === "incremental") {
      expect(evaluated.stats.replayMode).toBe("suffix");
      expect(evaluated.stats.reusedStatementCount).toBeGreaterThan(0);
      expect(evaluated.stats.recomputedStatementCount).toBeLessThan(evaluated.stats.reusedStatementCount + evaluated.stats.recomputedStatementCount);
    }
    expect(evaluated.semantic).toEqual(evaluateTikzFigure(whole.figure, source));
  });
}

describe("statements added at the end of the figure", () => {
  it("a drawn line after a line", () => {
    expectAppendsEquivalent(String.raw`\begin{tikzpicture}
  \draw (0,0) -- (1,0);
\end{tikzpicture}
`, ["  \\draw (2,2) -- (5,4);\n"]);
  });

  it("three pen strokes, one after another, each in its record and scope", () => {
    expectAppendsEquivalent(String.raw`\begin{tikzpicture}
  \draw[blue] (0,0) rectangle (2,1);
` + stroke("a", "\\draw (0pt,0pt) -- (3.25pt,4.5pt) -- (7pt,2pt);") + String.raw`\end{tikzpicture}
`, [
      stroke("b", "\\draw[red] (10pt,0pt) -- (13.25pt,4.5pt);"),
      stroke("c", "\\draw (20pt,0pt) -- (23.25pt,4.5pt) -- (30pt,1pt);"),
      stroke("d", "\\draw[line width=1.2pt] (0pt,20pt) -- (3pt,24pt);")
    ]);
  });

  it("two strokes in one step, as when the canvas computes after a second stroke", () => {
    expectAppendsEquivalent(String.raw`\begin{tikzpicture}
  \draw (0,0) -- (1,0);
\end{tikzpicture}
`, [stroke("b", "\\draw (10pt,0pt) -- (13pt,4pt);") + stroke("c", "\\draw (20pt,0pt) -- (23pt,4pt);")]);
  });

  it("a named point, a node, and a line through both", () => {
    expectAppendsEquivalent(String.raw`\begin{tikzpicture}[scale=2]
  \coordinate (A) at (0,0);
  \draw (A) -- (1,1);
\end{tikzpicture}
`, [
      "  \\coordinate (B) at (2,1);\n",
      "  \\node[draw] (N) at (3,0) {x};\n",
      "  \\draw[->] (A) -- (B) -- (N);\n"
    ]);
  });

  it("a figure with definitions before it and a second figure after it", () => {
    expectAppendsEquivalent(String.raw`\tikzset{thick line/.style={line width=2pt}}
\definecolor{mine}{rgb}{0.2,0.4,0.6}
\begin{tikzpicture}
  \draw[thick line, mine] (0,0) -- (1,0);
\end{tikzpicture}

\begin{tikzpicture}
  \draw (0,0) circle (1);
\end{tikzpicture}
`, ["  \\draw[thick line] (0,1) -- (1,1);\n", stroke("b", "\\draw[mine] (10pt,0pt) -- (13pt,4pt);")]);
  });

  it("the second figure of two", () => {
    expectAppendsEquivalent(String.raw`\begin{tikzpicture}
  \draw (0,0) -- (1,0);
\end{tikzpicture}

\begin{tikzpicture}
  \draw (0,0) circle (1);
  \begin{scope}[xshift=1cm]
    \draw (0,0) -- (1,1);
  \end{scope}
\end{tikzpicture}
`, ["  \\draw (2,2) rectangle (3,3);\n", stroke("b", "\\draw (10pt,0pt) -- (13pt,4pt);")], 1);
  });

  it("after a nested scope", () => {
    expectAppendsEquivalent(String.raw`\begin{tikzpicture}
  \draw (0,0) -- (0,1);
  \begin{scope}[rotate=30]
    \draw (0,0) rectangle (1,1);
    \begin{scope}[red]
      \fill (0.5,0.5) circle (0.1);
    \end{scope}
  \end{scope}
\end{tikzpicture}
`, ["  \\draw (4,0) -- (5,1);\n", "  \\begin{scope}[blue]\n    \\draw (6,0) -- (7,1);\n  \\end{scope}\n"]);
  });

  it("after a foreach: its repetitions are numbered after every statement, so the figure is evaluated whole", () => {
    expectAppendsEquivalent(String.raw`\begin{tikzpicture}
  \foreach \x in {0,1,2} { \draw (\x,0) -- (\x,1); }
  \draw (3,0) -- (3,1);
\end{tikzpicture}
`, ["  \\draw (4,0) -- (5,1);\n", stroke("b", "\\draw (10pt,0pt) -- (13pt,4pt);")], 0, "full");
  });
});

describe("a source that is not the cached source with statements added at its figure's end", () => {
  const base = String.raw`\begin{tikzpicture}
  \draw (0,0) -- (1,0);
  \draw (0,1) -- (1,1);
\end{tikzpicture}
`;
  const primed = () => {
    const session = createIncrementalParseSession();
    session.prime(parseWhole(base, "figure:0"), { activeFigureId: "figure:0", includeContextDefinitions: true, sourceRevision: 0 });
    return session;
  };
  const refused = (source: string) =>
    primed().append({ source, sourceRevision: 1, activeFigureId: "figure:0", includeContextDefinitions: true });

  it("is refused when a statement changed", () => {
    expect(refused(base.replace("(1,1)", "(2,2)"))).toBeNull();
  });
  it("is refused when a statement changed and another was added", () => {
    expect(refused(insertBeforeEnd(base.replace("(1,0)", "(3,0)"), "  \\draw (2,2) -- (3,3);\n"))).toBeNull();
  });
  it("is refused when the statement was added before the last one", () => {
    expect(refused(base.replace("  \\draw (0,1)", "  \\draw (5,5) -- (6,6);\n  \\draw (0,1)"))).toBeNull();
  });
  it("is refused when the text was added after the figure", () => {
    expect(refused(base + "\\begin{tikzpicture}\n\\draw (0,0) -- (1,1);\n\\end{tikzpicture}\n")).toBeNull();
  });
  it("is refused when a statement was removed", () => {
    expect(refused(base.replace("  \\draw (0,1) -- (1,1);\n", ""))).toBeNull();
  });
  it("is refused when the added text does not parse", () => {
    expect(refused(insertBeforeEnd(base, "  \\draw (2,2) -- (3,3\n"))).toBeNull();
  });
  it("is refused for the first statement of an empty figure, and keeps the cache for the next source", () => {
    const session = createIncrementalParseSession();
    const empty = "\\begin{tikzpicture}\n\\end{tikzpicture}\n";
    session.prime(parseWhole(empty, "figure:0"), { activeFigureId: "figure:0", includeContextDefinitions: true, sourceRevision: 0 });
    expect(session.append({ source: insertBeforeEnd(empty, "  \\draw (0,0) -- (1,1);\n"), sourceRevision: 1, activeFigureId: "figure:0", includeContextDefinitions: true })).toBeNull();
    expect(session.evaluate({ source: empty, activeFigureId: "figure:0", includeContextDefinitions: true }).stats.strategy).toBe("reused");
  });

  it("is evaluated whole when the statements before the added ones changed", () => {
    const session = createIncrementalSemanticSession();
    session.evaluate({ figure: parseWhole(base, "figure:0").figure, source: base, hints: { trigger: "other" } });
    const next = insertBeforeEnd(base.replace("(1,0)", "(3,0)"), "  \\draw (2,2) -- (3,3);\n");
    const whole = parseWhole(next, "figure:0");
    const evaluated = session.evaluate({ figure: whole.figure, source: next, hints: { trigger: "append" } });
    expect(evaluated.stats.strategy).toBe("full");
    expect(evaluated.semantic).toEqual(evaluateTikzFigure(whole.figure, next));
  });

  it("is evaluated whole when the figure clips", () => {
    const clipped = base.replace("  \\draw (0,0)", "  \\clip (0,0) rectangle (2,2);\n  \\draw (0,0)");
    const session = createIncrementalSemanticSession();
    session.evaluate({ figure: parseWhole(clipped, "figure:0").figure, source: clipped, hints: { trigger: "other" } });
    const next = insertBeforeEnd(clipped, "  \\draw (2,2) -- (3,3);\n");
    const whole = parseWhole(next, "figure:0");
    const evaluated = session.evaluate({ figure: whole.figure, source: next, hints: { trigger: "append" } });
    expect(evaluated.stats.strategy).toBe("full");
    expect(evaluated.semantic).toEqual(evaluateTikzFigure(whole.figure, next));
  });
});

describe("the parse that an edit asks for", () => {
  it("reads only the added statements when the source is the last parsed source with a stroke added", async () => {
    const { createEditAnalysisSession } = await import("../packages/core/src/edit/analysis.js");
    let source = String.raw`\begin{tikzpicture}
  \draw (0,0) -- (1,0);
\end{tikzpicture}
`;
    const session = createEditAnalysisSession();
    const parseSession = createIncrementalParseSession();
    parseSession.prime(parseWhole(source, "figure:0"), { activeFigureId: "figure:0", includeContextDefinitions: true });
    source = insertBeforeEnd(source, stroke("a", "\\draw (0pt,0pt) -- (3pt,4pt);"));
    const snapshotParse = parseSession.append({ source, activeFigureId: "figure:0", includeContextDefinitions: true })!.parse;
    session.primeFromParse(snapshotParse, source, { activeFigureId: "figure:0" });

    const parsedLengths: number[] = [];
    globalThis.__TIKZ_EDITOR_PROFILING_RECORDER__ = {
      incrementCounter: (counter) => { if (counter === "parseTikzCalls") parsedLengths.push(-1); },
      recordComputeTiming: () => {},
      recordSvgPatchTiming: () => {},
      recordSourcePanelSyncTiming: () => {}
    };
    try {
      for (const key of ["b", "c", "d"]) {
        source = insertBeforeEnd(source, stroke(key, "\\draw (10pt,0pt) -- (13pt,4pt);"));
        parsedLengths.length = 0;
        const view = session.ensure(source, { activeFigureId: "figure:0" });
        expect(parsedLengths.length).toBe(1);
        const whole = parseWhole(source, "figure:0");
        expect(view.parseResult.figure).toEqual(whole.figure);
        expect(view.parseResult.figure.body.length).toBe(whole.figure.body.length);
        expect(view.statementSnapshot.all.length).toBeGreaterThan(0);
        parsedLengths.length = 0;
        session.ensure(source, { activeFigureId: "figure:0" });
        expect(parsedLengths.length).toBe(0);
      }
    } finally {
      globalThis.__TIKZ_EDITOR_PROFILING_RECORDER__ = undefined;
    }
  });
});

describe("the snapshot of a source with a stroke added", () => {
  it("is the snapshot of the whole source", async () => {
    let source = String.raw`\begin{tikzpicture}
  \draw[blue] (0,0) rectangle (2,1);
  \node at (1,2) {$x^2$};
\end{tikzpicture}
`;
    await computeSnapshot({ id: "append-seed", kind: "render", source, sourceRevision: 0, activeFigureId: "figure:0" });
    for (const [index, key] of ["a", "b", "c"].entries()) {
      source = insertBeforeEnd(source, stroke(key, `\\draw (${index * 10}pt,0pt) -- (${index * 10 + 3}pt,4pt) -- (${index * 10 + 7}pt,1pt);`));
      const appended = await computeSnapshot({ id: `append-${key}`, kind: "render", source, sourceRevision: index + 1, activeFigureId: "figure:0", trigger: "append" });
      const whole = await computeSnapshot({ id: `append-whole-${key}`, kind: "render", source, sourceRevision: index + 1, activeFigureId: "figure:0", trigger: "other" });
      expect(appended.diagnostics).toEqual(whole.diagnostics);
      expect(appended.snapshot.svg?.svg).toBe(whole.snapshot.svg?.svg);
      expect(appended.snapshot.svg?.viewBox).toEqual(whole.snapshot.svg?.viewBox);
      expect(appended.snapshot.scene).toEqual(whole.snapshot.scene);
      expect(appended.snapshot.editHandles).toEqual(whole.snapshot.editHandles);
      expect(appended.snapshot.parseResult?.figure).toEqual(whole.snapshot.parseResult?.figure);
      expect(appended.snapshot.figures).toEqual(whole.snapshot.figures);
      expect(appended.snapshot.activeFigureId).toBe(whole.snapshot.activeFigureId);
    }
  });
});
