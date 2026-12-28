import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { describe, expect, it } from 'vitest';
import coachPrompt from '../../src/main/java/com/jinloes/coding_plugin/coach/CoachPrompt.java?raw';
import { Markdown } from './common';
import { parseDiagram } from './diagramSpec';

function show(diagram: unknown, language = 'diagram') {
  const source = typeof diagram === 'string' ? diagram : JSON.stringify(diagram);
  return render(
    <MantineProvider>
      <Markdown content={`Before\n\n\`\`\`${language}\n${source}\n\`\`\`\n\nAfter`} />
    </MantineProvider>,
  );
}

function centerOf(label: string): number {
  return Number(screen.getByText(label).getAttribute('x'));
}

describe('diagram blocks', () => {
  it('draws a binary tree with each child on its own side and describes it', () => {
    const { container } = show({
      type: 'tree',
      title: 'Build step',
      root: {
        value: 3,
        note: 'rootIdx = 1',
        mark: 'current',
        left: { value: 9, left: null, right: { value: 4, mark: 'done' } },
        right: { value: 20 },
      },
    });

    expect(
      screen.getByRole('img', {
        name: 'Build step. Tree: 3 [rootIdx = 1] (current) (left 9 (right 4 (done)), right 20)',
      }),
    ).toBeInTheDocument();
    expect(centerOf('9')).toBeLessThan(centerOf('4'));
    expect(centerOf('4')).toBeLessThan(centerOf('3'));
    expect(centerOf('3')).toBeLessThan(centerOf('20'));
    expect(container.querySelectorAll('.diagram-line')).toHaveLength(3);
    expect(screen.getByText('current')).toBeInTheDocument();
    expect(screen.getByText('done')).toBeInTheDocument();
    expect(container.querySelector('pre')).toBeNull();
  });

  it('centers a node above any number of children without overlap or clipping', () => {
    const { container } = show({
      type: 'tree',
      root: {
        value: 'a very wide root label',
        children: [{ value: 'x', children: [{ value: 'a wide single child' }] }, { value: 'y' }, { value: 'z' }],
      },
    });
    expect(centerOf('x')).toBeLessThan(centerOf('y'));
    expect(centerOf('y')).toBeLessThan(centerOf('z'));
    const [left, , width] = container.querySelector('svg')!.getAttribute('viewBox')!.split(' ').map(Number);
    for (const box of container.querySelectorAll('rect')) {
      expect(Number(box.getAttribute('x'))).toBeGreaterThanOrEqual(left);
      expect(Number(box.getAttribute('x')) + Number(box.getAttribute('width'))).toBeLessThanOrEqual(left + width);
    }
  });

  it('draws array pointers and ranges, moving clashing range labels to another row', () => {
    show({
      type: 'array',
      values: [9, 3, 15],
      current: [1],
      pointers: [
        { index: 1, label: 'lo' },
        { index: 1, label: 'mid' },
        { index: 3, label: 'hi' },
      ],
      ranges: [
        { from: 0, to: 0, label: 'left subtree' },
        { from: 1, to: 1, label: 'right subtree' },
      ],
    });
    expect(screen.getByText('lo, mid')).toBeInTheDocument();
    expect(centerOf('hi')).toBeGreaterThan(centerOf('15'));
    expect(screen.getByText('left subtree').getAttribute('y')).not.toBe(
      screen.getByText('right subtree').getAttribute('y'),
    );
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Array: 9, 3 (current), 15; lo at index 1; mid at index 1; hi at index 3; ' +
        'left subtree covers index 0 to 0; right subtree covers index 1 to 1',
    );
  });

  it('ends a linked list with null and joins its nodes with arrows', () => {
    const { container } = show({ type: 'list', values: ['a', 'b'], pointers: [{ index: -1, label: 'prev' }] });
    expect(screen.getAllByText('null')).toHaveLength(2);
    // Two links plus the pointer; the cell before the head is not linked to it.
    expect(container.querySelectorAll('.diagram-head')).toHaveLength(3);
  });

  it('draws directed, undirected, two-way, and self edges', () => {
    const edges = [
      { from: 'A', to: 'B', label: 5 },
      { from: 'B', to: 'A' },
      { from: 'C', to: 'C', label: 'loop' },
    ];
    const directed = show({ type: 'graph', directed: true, nodes: ['A', 'B', 'C'], edges, done: ['A'] });
    expect(directed.container.querySelectorAll('.diagram-head')).toHaveLength(3);
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Directed graph: nodes A (done), B, C; edges A to B (5), B to A, C to C (loop)',
    );
    expect(directed.container.innerHTML).not.toContain('NaN');
    directed.unmount();

    const undirected = show({ type: 'graph', nodes: ['A', 'B'], edges: [{ from: 'A', to: 'B' }] });
    expect(undirected.container.querySelectorAll('.diagram-head')).toHaveLength(0);
    undirected.unmount();

    show({ type: 'graph', nodes: ['only'] });
    expect(screen.getByRole('img')).toHaveAccessibleName('Undirected graph: nodes only; edges none');
  });

  it('lays out prerequisites left to right unless an edge would run behind a node', () => {
    const chain = [
      { from: 'B', to: 'C' },
      { from: 'A', to: 'B' },
    ];
    const layered = show({ type: 'graph', directed: true, nodes: ['C', 'B', 'A'], edges: chain });
    expect(centerOf('A')).toBeLessThan(centerOf('B'));
    expect(centerOf('B')).toBeLessThan(centerOf('C'));
    expect(screen.getByText('A').getAttribute('y')).toBe(screen.getByText('C').getAttribute('y'));
    layered.unmount();

    show({ type: 'graph', directed: true, nodes: ['A', 'B', 'C'], edges: [...chain, { from: 'A', to: 'C' }] });
    expect(screen.getByText('A').getAttribute('y')).not.toBe(screen.getByText('C').getAttribute('y'));
  });

  it('shows labels as text and shortens long ones', () => {
    const { container } = show({ type: 'array', values: ['<img src=x onerror=alert(1)>', 'v'.repeat(60)] });
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(screen.getByText(`${'v'.repeat(27)}…`)).toBeInTheDocument();
  });

  it('shows the source when a diagram cannot be drawn', () => {
    const { container } = show('{"type":"tree","root":');
    expect(screen.getByText(/could not be drawn/)).toBeInTheDocument();
    expect(container.querySelector('pre')).toHaveTextContent('{"type":"tree","root":');
    expect(screen.getByText('After')).toBeInTheDocument();
  });

  it('can draw every example the Coach prompt teaches', () => {
    const examples = [...coachPrompt.matchAll(/```diagram\n(.+)\n *```/g)].map((match) => parseDiagram(match[1].trim())?.type);
    expect(examples).toEqual(['tree', 'array', 'list', 'graph']);
  });

  it('leaves other code blocks alone', () => {
    const { container } = show('int x = 0;', 'java');
    expect(container.querySelector('pre code.language-java')).toHaveTextContent('int x = 0;');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  const chain = (depth: number): object => ({ value: depth, left: depth > 1 ? chain(depth - 1) : null });

  it.each([
    ['an unknown type', { type: 'pie' }],
    ['a non-object', [1, 2]],
    ['a missing root', { type: 'tree' }],
    ['a missing node value', { type: 'tree', root: { left: { value: 1 } } }],
    ['left with children', { type: 'tree', root: { value: 1, left: { value: 2 }, children: [{ value: 3 }] } }],
    ['an unknown mark', { type: 'tree', root: { value: 1, mark: 'red' } }],
    ['a tree that is too deep', { type: 'tree', root: chain(13) }],
    ['a tree with too many nodes', { type: 'tree', root: { value: 1, children: Array(40).fill({ value: 1 }) } }],
    ['no values', { type: 'array', values: [] }],
    ['values that are not a list', { type: 'array', values: 'abc' }],
    ['a pointer outside the row', { type: 'array', values: [1], pointers: [{ index: 2, label: 'p' }] }],
    ['an empty range', { type: 'array', values: [1, 2], ranges: [{ from: 1, to: 0, label: 'r' }] }],
    ['a repeated node', { type: 'graph', nodes: ['A', 'A'] }],
    ['an edge to an unknown node', { type: 'graph', nodes: ['A'], edges: [{ from: 'A', to: 'B' }] }],
  ])('rejects %s', (_name, diagram) => {
    expect(parseDiagram(JSON.stringify(diagram))).toBeUndefined();
  });
});
