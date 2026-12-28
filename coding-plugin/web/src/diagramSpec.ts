// The ```diagram block format that CoachPrompt.java teaches the model. Keep both sides in step.

export type Mark = 'current' | 'done';

export type TreeNode = {
  value: string;
  note?: string;
  mark?: Mark;
  /** A node has either left/right (binary) or children (any number), never both. */
  left?: TreeNode;
  right?: TreeNode;
  children: TreeNode[];
};

export type TreeSpec = { type: 'tree'; title: string; root: TreeNode };

export type RowSpec = {
  type: 'array' | 'list';
  title: string;
  values: string[];
  marks: Map<number, Mark>;
  /** An index of -1 or values.length points just outside the row. */
  pointers: { index: number; label: string }[];
  ranges: { from: number; to: number; label: string }[];
};

export type GraphSpec = {
  type: 'graph';
  title: string;
  directed: boolean;
  nodes: string[];
  marks: Map<string, Mark>;
  edges: { from: string; to: string; label?: string }[];
};

export type DiagramSpec = TreeSpec | RowSpec | GraphSpec;

const MAX_TREE_NODES = 40;
const MAX_TREE_DEPTH = 12;
const MAX_ROW_VALUES = 30;
const MAX_GRAPH_NODES = 14;
const MAX_ANNOTATIONS = 40;

type Json = Record<string, unknown>;

/** Reads a model-written diagram. Returns undefined for anything that could not be drawn faithfully. */
export function parseDiagram(source: string): DiagramSpec | undefined {
  try {
    const json = object(JSON.parse(source));
    const title = json.title == null ? '' : text(json.title);
    switch (json.type) {
      case 'tree':
        return { type: 'tree', title, root: treeNode(json.root, 1, { count: 0 }) };
      case 'array':
      case 'list':
        return row(json, json.type, title);
      case 'graph':
        return graph(json, title);
      default:
        return undefined;
    }
  } catch {
    return undefined;
  }
}

function treeNode(value: unknown, depth: number, seen: { count: number }): TreeNode {
  seen.count += 1;
  check(depth <= MAX_TREE_DEPTH && seen.count <= MAX_TREE_NODES);
  const json = object(value);
  const child = (side: unknown) => (side == null ? undefined : treeNode(side, depth + 1, seen));
  const node: TreeNode = {
    value: text(json.value),
    note: json.note == null ? undefined : text(json.note),
    mark: json.mark == null ? undefined : mark(json.mark),
    left: child(json.left),
    right: child(json.right),
    children: list(json.children).map((item) => treeNode(item, depth + 1, seen)),
  };
  check(node.children.length === 0 || (!node.left && !node.right));
  return node;
}

function row(json: Json, type: 'array' | 'list', title: string): RowSpec {
  const values = list(json.values).map(text);
  check(values.length > 0 && values.length <= MAX_ROW_VALUES);
  const inside = (value: unknown) => integer(value, 0, values.length - 1);
  return {
    type,
    title,
    values,
    marks: marks(json, inside),
    pointers: list(json.pointers).map((item) => {
      const pointer = object(item);
      return { index: integer(pointer.index, -1, values.length), label: text(pointer.label) };
    }),
    ranges: list(json.ranges).map((item) => {
      const range = object(item);
      const from = inside(range.from);
      return { from, to: integer(range.to, from, values.length - 1), label: text(range.label) };
    }),
  };
}

function graph(json: Json, title: string): GraphSpec {
  const nodes = list(json.nodes).map(text);
  check(nodes.length > 0 && nodes.length <= MAX_GRAPH_NODES && new Set(nodes).size === nodes.length);
  const known = (value: unknown) => {
    const name = text(value);
    check(nodes.includes(name));
    return name;
  };
  check(json.directed == null || typeof json.directed === 'boolean');
  return {
    type: 'graph',
    title,
    directed: json.directed === true,
    nodes,
    marks: marks(json, known),
    edges: list(json.edges).map((item) => {
      const edge = object(item);
      return {
        from: known(edge.from),
        to: known(edge.to),
        label: edge.label == null ? undefined : text(edge.label),
      };
    }),
  };
}

function marks<K>(json: Json, key: (value: unknown) => K): Map<K, Mark> {
  const result = new Map<K, Mark>();
  list(json.done).forEach((item) => result.set(key(item), 'done'));
  list(json.current).forEach((item) => result.set(key(item), 'current'));
  return result;
}

function mark(value: unknown): Mark {
  check(value === 'current' || value === 'done');
  return value as Mark;
}

function check(condition: boolean): void {
  if (!condition) {
    throw new Error('Unsupported diagram');
  }
}

function object(value: unknown): Json {
  check(typeof value === 'object' && value !== null && !Array.isArray(value));
  return value as Json;
}

function list(value: unknown): unknown[] {
  if (value == null) {
    return [];
  }
  check(Array.isArray(value) && value.length <= MAX_ANNOTATIONS);
  return value as unknown[];
}

function text(value: unknown): string {
  check(value === null || ['string', 'number', 'boolean'].includes(typeof value));
  return String(value);
}

function integer(value: unknown, min: number, max: number): number {
  check(Number.isInteger(value) && (value as number) >= min && (value as number) <= max);
  return value as number;
}

/** Says in words what the drawing shows, for screen readers. */
export function describeDiagram(spec: DiagramSpec): string {
  const lead = spec.title ? `${spec.title}. ` : '';
  switch (spec.type) {
    case 'tree':
      return `${lead}Tree: ${describeNode(spec.root)}`;
    case 'array':
    case 'list': {
      const values = spec.values.map((value, index) => value + suffix(spec.marks.get(index)));
      const parts = [
        `${spec.type === 'array' ? 'Array' : 'Linked list'}: ${values.join(spec.type === 'array' ? ', ' : ' to ')}`,
        ...spec.pointers.map(({ index, label }) => `${label} at index ${index}`),
        ...spec.ranges.map(({ from, to, label }) => `${label} covers index ${from} to ${to}`),
      ];
      return lead + parts.join('; ');
    }
    case 'graph': {
      const nodes = spec.nodes.map((node) => node + suffix(spec.marks.get(node)));
      const edges = spec.edges.map(
        ({ from, to, label }) => `${from} ${spec.directed ? 'to' : 'and'} ${to}${label ? ` (${label})` : ''}`,
      );
      return `${lead}${spec.directed ? 'Directed' : 'Undirected'} graph: nodes ${nodes.join(', ')}; edges ${
        edges.join(', ') || 'none'
      }`;
    }
  }
}

function describeNode(node: TreeNode): string {
  const children = [
    node.left && `left ${describeNode(node.left)}`,
    node.right && `right ${describeNode(node.right)}`,
    ...node.children.map((child) => `child ${describeNode(child)}`),
  ].filter(Boolean);
  const note = node.note ? ` [${node.note}]` : '';
  return node.value + note + suffix(node.mark) + (children.length > 0 ? ` (${children.join(', ')})` : '');
}

function suffix(value: Mark | undefined): string {
  return value ? ` (${value})` : '';
}
