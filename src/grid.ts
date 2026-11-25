type Axis = 'x' | 'y';
type Node = { axis: Axis; children: (Node | null)[]; cuts?: number[]; sharedColumns?: boolean };
type Cell = { x: number; y: number; width: number; height: number };
type Divider = Cell & { id: string; axis: Axis; length: number; value: number; min: number; max: number };

// Axes describe how groups of cells are arranged. Nested groups form partial dividers.
const row = (...children: (Node | null)[]): Node => ({ axis: 'x', children });
const column = (...children: (Node | null)[]): Node => ({ axis: 'y', children });
const tiles = (axis: Axis, count: number): Node => ({ axis, children: Array(count).fill(null) });
const matrix = (width: number, height: number): Node => ({
  ...column(...Array.from({ length: height }, () => tiles('x', width))),
  sharedColumns: true,
});

export const presets: [string, string, Node][] = [
  ['two-columns', 'Two columns', tiles('x', 2)],
  ['two-rows', 'Two rows', tiles('y', 2)],
  ['one-over-two', 'One above two', column(null, row(null, null))],
  ['one-left-of-two', 'One left of two', row(null, column(null, null))],
  ['two-left-of-one', 'Two left of one', row(column(null, null), null)],
  ['two-over-one', 'Two above one', column(row(null, null), null)],
  ['three-columns', 'Three columns', tiles('x', 3)],
  ['three-rows', 'Three rows', tiles('y', 3)],
  ['one-over-three', 'One above three', column(null, tiles('x', 3))],
  ['one-left-of-three', 'One left of three', row(null, tiles('y', 3))],
  ['three-over-one', 'Three above one', column(tiles('x', 3), null)],
  ['offset-vertical', 'Offset columns', row(
    { ...column(null, null), cuts: [2 / 3] },
    { ...column(null, null), cuts: [1 / 3] },
  )],
  ['offset-horizontal', 'Offset rows', column(
    { ...row(null, null), cuts: [1 / 3] },
    { ...row(null, null), cuts: [2 / 3] },
  )],
  ['four-rows', 'Four rows', tiles('y', 4)],
  ['four-columns', 'Four columns', tiles('x', 4)],
  ['two-by-two', '2 × 2', matrix(2, 2)],
  ['three-left-of-one', 'Three left of one', row(tiles('y', 3), null)],
  ['five-columns', 'Five columns', tiles('x', 5)],
  ['five-rows', 'Five rows', tiles('y', 5)],
  ['two-over-three', 'Two above three', column(tiles('x', 2), tiles('x', 3))],
  ['three-by-two', '3 × 2', matrix(3, 2)],
  ['two-by-three', '2 × 3', matrix(2, 3)],
  ['two-by-four', '2 × 4', matrix(2, 4)],
  ['four-by-two', '4 × 2', matrix(4, 2)],
  ['three-by-three', '3 × 3', matrix(3, 3)],
  ['four-by-four', '4 × 4', matrix(4, 4)],
];
const layouts = new Map(presets.map(([id, , root]) => [id, root]));

export function gridGeometry(layout: string, edits: Record<string, number> = {}) {
  const cells: Cell[] = [];
  const dividers: Divider[] = [];

  function visit(node: Node | null, path: string, x: number, y: number, width: number, height: number) {
    if (!node) {
      cells.push({ x, y, width, height });
      return;
    }
    const across = node.axis === 'x';
    const length = across ? width : height;
    const starts = [0, ...node.children.slice(1).map((_, i) =>
      edits[`${path}:${i}`] ?? node.cuts?.[i] ?? (i + 1) / node.children.length), 1];

    node.children.forEach((child, i) => {
      const from = starts[i];
      const to = starts[i + 1];
      const offset = from * length;
      const span = (to - from) * length;
      visit(child, node.sharedColumns ? 'columns' : `${path}.${i}`, x + (across ? offset : 0), y + (across ? 0 : offset),
        across ? span : width, across ? height : span);
      if (i === node.children.length - 1) return;
      dividers.push({
        id: `${path}:${i}`, axis: node.axis, length, value: to,
        min: from + Math.min(0.055, (to - from) / 2),
        max: starts[i + 2] - Math.min(0.055, (starts[i + 2] - to) / 2),
        x: across ? x + to * width : x,
        y: across ? y : y + to * height,
        width: across ? 0 : width,
        height: across ? height : 0,
      });
    });
  }

  const root = layouts.get(layout);
  if (!root) return { cells, dividers };
  visit(root, 'root', 0, 0, 100, 100);
  if (!root?.sharedColumns) return { cells, dividers };
  const columns = dividers.filter(divider => divider.axis === 'x' && divider.y === 0);
  return {
    cells,
    dividers: [...columns.map(divider => ({ ...divider, height: 100 })),
      ...dividers.filter(divider => divider.axis === 'y')],
  };
}
