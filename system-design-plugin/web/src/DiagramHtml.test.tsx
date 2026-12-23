import { render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { beforeEach, expect, it, vi } from 'vitest';
import { DiagramHtml } from './DiagramHtml';

const mermaid = vi.hoisted(() => ({ initialize: vi.fn(), render: vi.fn() }));
vi.mock('mermaid', () => ({ default: mermaid }));

const block = (source: string) => `<pre data-diagram="mermaid"><code>${source}</code></pre>`;
const view = (html: string) => <MantineProvider><DiagramHtml html={html} /></MantineProvider>;

beforeEach(() => {
  mermaid.initialize.mockClear();
  mermaid.render.mockReset();
  mermaid.render.mockImplementation(async (id: string, source: string) => {
    if (source === 'broken') throw new Error('Parse error');
    return { svg: `<svg id="${id}"><a href="https://example.com"><text>${source}</text></a></svg>` };
  });
  document.documentElement.style.setProperty('--mantine-color-body', '#ffffff');
});

it('draws Mermaid blocks in strict mode, keeps their source, and removes links', async () => {
  render(view(`<p>Before</p>${block('one')}<pre><code>plain</code></pre>${block('two')}`));
  await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2));
  expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({ securityLevel: 'strict' }));
  const [first] = screen.getAllByRole('img');
  expect(first).toHaveTextContent('one');
  expect(first.querySelector('a')).not.toHaveAttribute('href');
  expect(first.closest('figure')?.querySelector('details pre')).toHaveTextContent('one');
  expect(screen.getByText('plain').closest('figure')).toBeNull();
});

it('shows the source of an invalid diagram and still draws the next one', async () => {
  render(view(block('broken') + block('fine')));
  await waitFor(() => expect(screen.getByRole('img')).toHaveTextContent('fine'));
  expect(screen.getByText(/could not be drawn/)).toBeVisible();
  expect(screen.getByText('broken')).toBeVisible();
});

it('redraws in place when the IDE theme changes, without repeating work for unchanged renders', async () => {
  const { rerender } = render(view(block('one')));
  await waitFor(() => expect(screen.getByRole('img')).toBeVisible());
  rerender(view(block('one')));
  expect(mermaid.render).toHaveBeenCalledTimes(1);
  document.documentElement.style.setProperty('--mantine-color-body', '#000000');
  rerender(view(block('one')));
  await waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(2));
  expect(mermaid.initialize).toHaveBeenLastCalledWith(expect.objectContaining({
    themeVariables: expect.objectContaining({ background: '#000000' }),
  }));
  expect(screen.getAllByRole('img')).toHaveLength(1);
});
