import type { ReactNode } from 'react';
import { describeDiagram, parseDiagram } from './diagramSpec';
import type { DiagramSpec, GraphSpec, Mark, RowSpec, TreeNode, TreeSpec } from './diagramSpec';

/** Drawing units match CSS pixels at the default 16px root; the SVG is sized in rem to follow the IDE font. */
const CHAR = 8.6;
const SMALL_CHAR = 7.4;
const NODE_HEIGHT = 34;
const NOTED_HEIGHT = 48;
const LEVEL_GAP = 34;
const GAP = 10;
const CELL_HEIGHT = 36;
const LIST_GAP = 30;
const MAX_LABEL = 28;
/** A drawing wider than the pane shrinks to this fraction before it scrolls. */
const MIN_SCALE = 0.75;

type Drawing = { left: number; top: number; width: number; height: number; content: ReactNode };
type Point = { x: number; y: number };

/** Draws a ```diagram block, or shows its source when it cannot be drawn. */
export function Diagram({ source }: { source: string }) {
  const spec = parseDiagram(source);
  if (!spec) {
    return (
      <>
        <p>This diagram could not be drawn, so its source is shown instead.</p>
        <pre>
          <code>{source}</code>
        </pre>
      </>
    );
  }
  const { left, top, width, height, content } = draw(spec);
  const used = usedMarks(spec);
  return (
    <figure className="diagram">
      {spec.title && <figcaption>{spec.title}</figcaption>}
      <div className="diagram-scroll">
        <svg
          role="img"
          aria-label={describeDiagram(spec)}
          viewBox={`${left} ${top} ${width} ${height}`}
          style={{ maxWidth: `${width / 16}rem`, minWidth: `${(width * MIN_SCALE) / 16}rem` }}
        >
          {content}
        </svg>
      </div>
      {used.size > 0 && (
        <div className="diagram-legend" aria-hidden>
          {used.has('current') && <span className="diagram-key diagram-key--current">current</span>}
          {used.has('done') && <span className="diagram-key diagram-key--done">done</span>}
        </div>
      )}
    </figure>
  );
}

function draw(spec: DiagramSpec): Drawing {
  switch (spec.type) {
    case 'tree':
      return drawTree(spec);
    case 'array':
    case 'list':
      return drawRow(spec);
    case 'graph':
      return drawGraph(spec);
  }
}

function usedMarks(spec: DiagramSpec): Set<Mark> {
  if (spec.type !== 'tree') {
    return new Set(spec.marks.values());
  }
  const used = new Set<Mark>();
  const visit = (node: TreeNode) => {
    if (node.mark) {
      used.add(node.mark);
    }
    childrenOf(node).forEach(visit);
  };
  visit(spec.root);
  return used;
}

function childrenOf(node: TreeNode): TreeNode[] {
  return [node.left, node.right, ...node.children].filter((child) => child !== undefined);
}

function short(label: string): string {
  return label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL - 1)}…` : label;
}

function labelWidth(label: string, char = CHAR): number {
  return short(label).length * char;
}

function className(base: string, mark?: Mark): string {
  return mark ? `${base} ${base}--${mark}` : base;
}

function Box({ x, y, width, height, label, note, mark, radius }: {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  note?: string;
  mark?: Mark;
  radius: number;
}) {
  return (
    <>
      <rect
        className={className('diagram-box', mark)}
        x={x - width / 2}
        y={y - height / 2}
        width={width}
        height={height}
        rx={radius}
      />
      <text className={className('diagram-label', mark)} x={x} y={note ? y - 8 : y}>
        {short(label)}
      </text>
      {note && (
        <text className="diagram-small" x={x} y={y + 11}>
          {short(note)}
        </text>
      )}
    </>
  );
}

function Arrow({ from, to, head = true }: { from: Point; to: Point; head?: boolean }) {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  const base = { x: to.x - ux * 8, y: to.y - uy * 8 };
  const end = head ? base : to;
  return (
    <>
      <line className="diagram-line" x1={from.x} y1={from.y} x2={end.x} y2={end.y} />
      {head && (
        <polygon
          className="diagram-head"
          points={`${to.x},${to.y} ${base.x - uy * 4},${base.y + ux * 4} ${base.x + uy * 4},${base.y - ux * 4}`}
        />
      )}
    </>
  );
}

type Placed = { node: TreeNode; x: number; y: number; width: number; height: number; children: Placed[] };

/**
 * Binary nodes each take their own column in inorder order, so an only child is always clearly to the left
 * or right of its parent. Other nodes are centered above their children.
 */
function drawTree(spec: TreeSpec): Drawing {
  const placed: Placed[] = [];
  let cursor = 0;

  const place = (node: TreeNode, top: number): Placed => {
    const width = Math.max(
      NODE_HEIGHT,
      labelWidth(node.value) + 20,
      node.note ? labelWidth(node.note, SMALL_CHAR) + 20 : 0,
    );
    const height = node.note ? NOTED_HEIGHT : NODE_HEIGHT;
    const next = top + height + LEVEL_GAP;
    const take = () => {
      const x = cursor + width / 2;
      cursor += width + GAP;
      return x;
    };
    let x: number;
    let children: Placed[];
    if (node.children.length > 0) {
      const start = cursor;
      children = node.children.map((child) => place(child, next));
      x = (children[0].x + children[children.length - 1].x) / 2;
      const overhang = start - (x - width / 2);
      if (overhang > 0) {
        children.forEach((child) => shift(child, overhang));
        x += overhang;
        cursor += overhang;
      }
      cursor = Math.max(cursor, x + width / 2 + GAP);
    } else {
      const left = node.left && place(node.left, next);
      x = take();
      const right = node.right && place(node.right, next);
      children = [left, right].filter((child) => child !== undefined);
    }
    const result = { node, x, y: top + height / 2, width, height, children };
    placed.push(result);
    return result;
  };

  place(spec.root, 0);
  const bottom = Math.max(...placed.map((item) => item.y + item.height / 2));
  const lines = placed.flatMap((parent) =>
    parent.children.map((child, index) => (
      <Arrow
        key={`${placed.indexOf(parent)}-${index}`}
        from={{ x: parent.x, y: parent.y + parent.height / 2 }}
        to={{ x: child.x, y: child.y - child.height / 2 }}
        head={false}
      />
    )),
  );
  return frame(0, 0, cursor - GAP, bottom, (
    <>
      {lines}
      {placed.map(({ node, x, y, width, height }, index) => (
        <Box
          key={index}
          x={x}
          y={y}
          width={width}
          height={height}
          label={node.value}
          note={node.note}
          mark={node.mark}
          radius={NODE_HEIGHT / 2}
        />
      ))}
    </>
  ));
}

function shift(item: Placed, by: number): void {
  item.x += by;
  item.children.forEach((child) => shift(child, by));
}

function drawRow(spec: RowSpec): Drawing {
  const { values, type } = spec;
  const isList = type === 'list';
  const pointersAt = new Map<number, string>();
  spec.pointers.forEach(({ index, label }) => {
    const existing = pointersAt.get(index);
    pointersAt.set(index, existing === undefined ? label : `${existing}, ${label}`);
  });

  // Cells just outside the row appear only when something points there, plus the null that ends a list.
  const first = pointersAt.has(-1) ? -1 : 0;
  const last = isList || pointersAt.has(values.length) ? values.length : values.length - 1;
  const cells = new Map<number, { x: number; width: number }>();
  let cursor = 0;
  for (let index = first; index <= last; index++) {
    const width = Math.max(
      40,
      labelWidth(values[index] ?? (isList ? 'null' : '')) + 18,
      labelWidth(pointersAt.get(index) ?? '', SMALL_CHAR) + 10,
    );
    cells.set(index, { x: cursor + width / 2, width });
    cursor += width + (isList ? LIST_GAP : 0);
  }
  const right = cursor - (isList ? LIST_GAP : 0);
  const bottom = CELL_HEIGHT + (isList ? 0 : 18);

  // Range labels can be wider than the cells they cover, so clashing ranges move to a lower row.
  const rowEnds: number[] = [];
  const ranges = [...spec.ranges]
    .map((range) => {
      const from = cells.get(range.from)!;
      const to = cells.get(range.to)!;
      const x1 = from.x - from.width / 2 + 3;
      const x2 = to.x + to.width / 2 - 3;
      const half = Math.max(x2 - x1, labelWidth(range.label, SMALL_CHAR)) / 2;
      const middle = (x1 + x2) / 2;
      return { ...range, x1, x2, middle, start: middle - half, end: middle + half };
    })
    .sort((a, b) => a.start - b.start)
    .map((range) => {
      let level = rowEnds.findIndex((end) => end + 8 <= range.start);
      if (level < 0) {
        level = rowEnds.length;
      }
      rowEnds[level] = range.end;
      return { ...range, y: bottom + 8 + level * 34 };
    });

  const left = Math.min(0, ...ranges.map((range) => range.start));
  const end = Math.max(right, ...ranges.map((range) => range.end));
  const top = pointersAt.size > 0 ? -34 : 0;
  return frame(left, top, end, bottom + rowEnds.length * 34, (
    <>
      {[...cells].map(([index, { x, width }]) => {
        const next = cells.get(index + 1);
        const outside = index < 0 || index >= values.length;
        return (
          <g key={index}>
            {outside ? (
              <>
                <rect
                  className="diagram-box diagram-box--outside"
                  x={x - width / 2}
                  y={0}
                  width={width}
                  height={CELL_HEIGHT}
                />
                {isList && (
                  <text className="diagram-small" x={x} y={CELL_HEIGHT / 2}>
                    null
                  </text>
                )}
              </>
            ) : (
              <Box
                x={x}
                y={CELL_HEIGHT / 2}
                width={width}
                height={CELL_HEIGHT}
                label={values[index]}
                mark={spec.marks.get(index)}
                radius={isList ? 8 : 0}
              />
            )}
            {!isList && (
              <text className="diagram-small" x={x} y={CELL_HEIGHT + 11}>
                {index}
              </text>
            )}
            {isList && next && index >= 0 && (
              <Arrow
                from={{ x: x + width / 2, y: CELL_HEIGHT / 2 }}
                to={{ x: next.x - next.width / 2, y: CELL_HEIGHT / 2 }}
              />
            )}
            {pointersAt.has(index) && (
              <>
                <text className="diagram-small diagram-pointer" x={x} y={-26}>
                  {short(pointersAt.get(index)!)}
                </text>
                <Arrow from={{ x, y: -18 }} to={{ x, y: -2 }} />
              </>
            )}
          </g>
        );
      })}
      {ranges.map(({ x1, x2, y, middle, label }, index) => (
        <g key={index}>
          <path className="diagram-line" d={`M${x1},${y} v6 H${x2} v-6`} />
          <text className="diagram-small diagram-pointer" x={middle} y={y + 17}>
            {short(label)}
          </text>
        </g>
      ))}
    </>
  ));
}

type Spots = Map<string, Point & { width: number }>;

/** Lays out a directed graph without cycles left to right, unless an edge would run behind another node. */
function layeredSpots(spec: GraphSpec, widths: Map<string, number>): Spots | undefined {
  if (!spec.directed || spec.edges.length === 0) {
    return undefined;
  }
  const layerOf = new Map(spec.nodes.map((node) => [node, 0]));
  for (let round = 0, moved = true; moved; round++) {
    if (round > spec.nodes.length) {
      return undefined; // Only a cycle keeps pushing nodes to later layers.
    }
    moved = false;
    for (const { from, to } of spec.edges) {
      if (layerOf.get(to)! <= layerOf.get(from)!) {
        layerOf.set(to, layerOf.get(from)! + 1);
        moved = true;
      }
    }
  }

  const spots: Spots = new Map();
  let x = 0;
  for (let layer = 0; layer <= Math.max(...layerOf.values()); layer++) {
    const height = (node: string) => {
      const sources = spec.edges.filter(({ to }) => to === node).map(({ from }) => spots.get(from)!.y);
      return sources.reduce((sum, y) => sum + y, 0) / (sources.length || 1);
    };
    const nodes = spec.nodes
      .filter((node) => layerOf.get(node) === layer)
      .map((node) => ({ node, height: height(node) }))
      .sort((a, b) => a.height - b.height)
      .map(({ node }) => node);
    const column = Math.max(...nodes.map((node) => widths.get(node)!));
    nodes.forEach((node, index) => {
      spots.set(node, { x: x + column / 2, y: (index - (nodes.length - 1) / 2) * 60, width: widths.get(node)! });
    });
    x += column + 56;
  }

  const hidden = spec.edges.some(({ from, to }) => {
    const a = spots.get(from)!;
    const b = spots.get(to)!;
    return [...spots].some(
      ([node, spot]) =>
        node !== from &&
        node !== to &&
        Array.from({ length: 41 }, (_, step) => step / 40).some(
          (t) =>
            Math.abs(a.x + (b.x - a.x) * t - spot.x) < spot.width / 2 + 4 &&
            Math.abs(a.y + (b.y - a.y) * t - spot.y) < NODE_HEIGHT / 2 + 4,
        ),
    );
  });
  return hidden ? undefined : spots;
}

/** Puts nodes on a circle, so an edge never runs behind a node it does not touch. */
function circleSpots(spec: GraphSpec, widths: Map<string, number>): Spots {
  const count = spec.nodes.length;
  const spacing = Math.max(...widths.values()) + 44;
  const radius = count === 1 ? 0 : Math.max(90, spacing / 2 / Math.sin(Math.PI / Math.max(count, 3)));
  return new Map(
    spec.nodes.map((node, index) => {
      // Two nodes read best side by side; otherwise the first node is at the top.
      const angle = (2 * Math.PI * index) / count - (count === 2 ? Math.PI : Math.PI / 2);
      return [node, { x: radius * Math.cos(angle), y: radius * Math.sin(angle), width: widths.get(node)! }];
    }),
  );
}

function drawGraph(spec: GraphSpec): Drawing {
  const widths = new Map(spec.nodes.map((node) => [node, Math.max(NODE_HEIGHT, labelWidth(node) + 20)]));
  const at = layeredSpots(spec, widths) ?? circleSpots(spec, widths);
  const labels: { x: number; y: number; half: number; text: string }[] = [];
  const loops: { x: number; y: number; half: number }[] = [];
  const addLabel = (text: string, spots: Point[]) => {
    const half = labelWidth(text, SMALL_CHAR) / 2;
    const clear = (spot: Point) =>
      labels.every((other) => Math.abs(other.x - spot.x) > other.half + half + 4 || Math.abs(other.y - spot.y) > 16);
    labels.push({ ...(spots.find(clear) ?? spots[0]), half, text });
  };

  const lines = spec.edges.map((edge, index) => {
    const a = at.get(edge.from)!;
    const b = at.get(edge.to)!;
    if (edge.from === edge.to) {
      // The loop leaves and returns on the side facing away from the other nodes.
      const angle = Math.atan2(a.y, a.x);
      const spot = (turn: number, extra: number) => {
        const ux = Math.cos(angle + turn);
        const uy = Math.sin(angle + turn);
        const distance = reach(a.width, ux, uy) + extra;
        return { x: a.x + ux * distance, y: a.y + uy * distance };
      };
      const [start, out, back, end] = [spot(-0.5, 0), spot(-0.6, 34), spot(0.6, 34), spot(0.5, 7)];
      loops.push({ ...spot(0, 28), half: 14 });
      if (edge.label) {
        const far = spot(0, 36);
        const width = labelWidth(edge.label, SMALL_CHAR);
        addLabel(edge.label, [{ x: far.x + (Math.cos(angle) * width) / 2, y: far.y + Math.sin(angle) * 4 }]);
      }
      return (
        <g key={index}>
          <path
            className="diagram-line"
            d={`M${start.x},${start.y} C${out.x},${out.y} ${back.x},${back.y} ${end.x},${end.y}`}
          />
          {spec.directed && <Arrow from={end} to={spot(0.5, 0)} />}
        </g>
      );
    }
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / length;
    const uy = (b.y - a.y) / length;
    const paired = spec.edges.some((other) => other.from === edge.to && other.to === edge.from);
    const side = paired ? 7 : 0;
    const from = { x: a.x - uy * side + ux * reach(a.width, ux, uy), y: a.y + ux * side + uy * reach(a.width, ux, uy) };
    const to = { x: b.x - uy * side - ux * reach(b.width, ux, uy), y: b.y + ux * side - uy * reach(b.width, ux, uy) };
    if (edge.label) {
      addLabel(
        edge.label,
        [0.5, 0.36, 0.64, 0.24, 0.76].map((t) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })),
      );
    }
    return <Arrow key={index} from={from} to={to} head={spec.directed} />;
  });

  const boxes = [
    ...[...at.values()].map(({ x, y, width }) => ({ x, y, half: width / 2 + 2 })),
    ...loops,
    ...labels,
  ];
  return frame(
    Math.min(...boxes.map(({ x, half }) => x - half)),
    Math.min(...boxes.map(({ y }) => y - NODE_HEIGHT / 2)),
    Math.max(...boxes.map(({ x, half }) => x + half)),
    Math.max(...boxes.map(({ y }) => y + NODE_HEIGHT / 2)),
    <>
      {lines}
      {spec.nodes.map((node) => {
        const { x, y, width } = at.get(node)!;
        return (
          <Box
            key={node}
            x={x}
            y={y}
            width={width}
            height={NODE_HEIGHT}
            label={node}
            mark={spec.marks.get(node)}
            radius={NODE_HEIGHT / 2}
          />
        );
      })}
      {labels.map(({ x, y, text }, index) => (
        <text key={index} className="diagram-small diagram-edge-label" x={x} y={y}>
          {short(text)}
        </text>
      ))}
    </>,
  );
}

/** Distance from a pill's center to its edge along a unit direction. */
function reach(width: number, ux: number, uy: number): number {
  const half = NODE_HEIGHT / 2;
  const straight = width / 2 - half;
  if (Math.abs(uy) * straight >= Math.abs(ux) * half) {
    return half / Math.abs(uy);
  }
  const along = Math.abs(ux) * straight;
  return along + Math.sqrt(along * along - straight * straight + half * half);
}

function frame(left: number, top: number, right: number, bottom: number, content: ReactNode): Drawing {
  const pad = 3;
  return { left: left - pad, top: top - pad, width: right - left + 2 * pad, height: bottom - top + 2 * pad, content };
}
