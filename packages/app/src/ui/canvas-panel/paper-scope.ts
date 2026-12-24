import paper from "paper";

let scope: paper.PaperScope | null = null;

export function geometryScope(): paper.PaperScope {
  if (!scope) {
    scope = new paper.PaperScope();
    scope.setup(new scope.Size(1, 1));
  }
  scope.activate();
  return scope;
}
