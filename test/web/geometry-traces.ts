/** Deterministic geometric traces in points, including a sharp corner, a crossing, and strokes of three samples. */
export type Trace = {
  name: string;
  points: [number, number][];
};
const sample = (count: number, point: (t: number) => [number, number]) =>
  Array.from({ length: count }, (_, i) => point(i / (count - 1)));
const polygon = (vertices: [number, number][]) =>
  vertices
    .slice(1)
    .flatMap((end, index) =>
      sample(12, (t) => [
        vertices[index][0] + t * (end[0] - vertices[index][0]),
        vertices[index][1] + t * (end[1] - vertices[index][1]),
      ]),
    );

export const geometryTraces: Trace[] = [
  {
    name: "open-line",
    points: sample(35, (t) => [20 + 100 * t, 40 + 0.7 * Math.sin(t * 20)]),
  },
  {
    name: "almost-closed-line",
    points: [
      [20, 20],
      [60, 21],
      [100, 20],
      [60, 19],
      [22, 20],
    ],
  },
  {
    name: "rectangle",
    points: polygon([
      [20, 20],
      [120, 20],
      [120, 90],
      [20, 90],
      [20, 21],
    ]),
  },
  {
    name: "circle",
    points: sample(65, (t) => [
      80 + 42 * Math.cos(t * 2 * Math.PI),
      80 + 42 * Math.sin(t * 2 * Math.PI),
    ]),
  },
  {
    name: "almost-closed-ellipse",
    points: sample(65, (t) => [90 + 65 * Math.cos(t * 6.2), 80 + 35 * Math.sin(t * 6.2)]),
  },
  {
    name: "open-arc",
    points: sample(45, (t) => [80 + 55 * Math.cos(t * Math.PI), 70 + 55 * Math.sin(t * Math.PI)]),
  },
  {
    name: "sharp-corner",
    points: polygon([
      [20, 20],
      [85, 20],
      [85, 95],
    ]),
  },
  {
    name: "self-intersection",
    points: sample(80, (t) => [
      85 + 60 * Math.sin(t * 2 * Math.PI),
      75 + 40 * Math.sin(t * 4 * Math.PI),
    ]),
  },
  {
    name: "irregular-curve",
    points: sample(65, (t) => [20 + 140 * t, 75 + 28 * Math.sin(t * 8) + 7 * Math.sin(t * 19)]),
  },
  {
    name: "sparse-corner",
    points: [
      [20, 20],
      [85, 20],
      [85, 95],
    ],
  },
  {
    name: "short-uncertain-stroke",
    points: [
      [20, 20],
      [21, 25],
      [23, 18],
    ],
  },
  {
    name: "handwritten-loop",
    points: sample(40, (t) => [65 + 30 * Math.cos(t * 6.2), 75 + 30 * Math.sin(t * 6.2)]),
  },
];
