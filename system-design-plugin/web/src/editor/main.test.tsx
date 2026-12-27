import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let latestOnChange: (() => void) | undefined;
let sceneVersion = 1;
let serializedElements: unknown[] = [];

vi.mock('@excalidraw/excalidraw', () => {
  const WelcomeScreen = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  WelcomeScreen.Hints = { ToolbarHint: () => null };
  const Center = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  Center.Heading = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  WelcomeScreen.Center = Center;

  const MainMenu = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  MainMenu.DefaultItems = {
    ClearCanvas: () => null,
    ChangeCanvasBackground: () => null,
  };

  return {
    Excalidraw: ({
      excalidrawAPI,
      onChange,
    }: {
      excalidrawAPI?: (api: unknown) => void;
      onChange?: () => void;
    }) => {
      latestOnChange = onChange;
      excalidrawAPI?.({
        getSceneElementsIncludingDeleted: () => serializedElements,
        getAppState: () => ({}),
        getFiles: () => ({}),
      });
      return <div data-testid="excalidraw-mock" />;
    },
    convertToExcalidrawElements: () => [],
    hashElementsVersion: () => sceneVersion,
    MainMenu,
    restore: (parsed: { elements?: unknown[]; files?: Record<string, unknown> } | null) => ({
      elements: parsed?.elements ?? [],
      appState: {},
      files: parsed?.files ?? {},
    }),
    serializeAsJSON: (elements: unknown[], _appState: unknown, files: Record<string, unknown>) =>
      JSON.stringify({ type: 'excalidraw', elements, files }),
    WelcomeScreen,
  };
});

import { Editor } from './main';

describe('Editor save status indicator', () => {
  const sent: unknown[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    sent.length = 0;
    latestOnChange = undefined;
    sceneVersion = 1;
    serializedElements = [];
    window.designSend = vi.fn((raw: string) => {
      sent.push(JSON.parse(raw));
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.designSend;
    delete window.designLoad;
    delete window.designFlush;
    delete window.designSaveResult;
    delete window.designTheme;
  });

  it('keeps refreshing a stale 944px frame and replaces it only after a successful save', () => {
    render(<Editor />);
    act(() => window.designLoad?.('{"elements":[],"files":{}}', false));
    const probe = () => window.designCheckDisplay?.(725, 1202);
    vi.stubGlobal('innerWidth', 944);
    vi.stubGlobal('innerHeight', 1202);
    try {
      sceneVersion++;
      serializedElements = [{ id: 'pending' }];
      act(() => latestOnChange?.());
      expect(probe()).toBe('refresh');
      expect(probe()).toBe('refresh');
      act(() => vi.advanceTimersByTime(350));
      expect(probe()).toBe('refresh');
      act(() => window.designSaveResult?.(1, 'Conflict'));
      expect(probe()).toBe('refresh');
      act(() => window.designFlush?.(1));
      act(() => window.designSaveResult?.(2, ''));
      expect(probe()).toBe('replace');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('transitions save status from All changes saved to Saving and back, and hides status on error', () => {
    render(<Editor />);

    const initialScene = JSON.stringify({ type: 'excalidraw', elements: [], files: {} });
    act(() => {
      window.designLoad?.(initialScene, true);
    });

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('All changes saved');
    expect(status).not.toHaveClass('save-status--hidden');

    // Simulate a canvas edit.
    sceneVersion = 2;
    serializedElements = [{ id: 'rect-1' }];
    act(() => {
      latestOnChange?.();
    });
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');

    // Advance past debounce delay so the save message posts, then confirm save success.
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(sent).toContainEqual(expect.objectContaining({ type: 'save', seq: 1 }));

    act(() => {
      window.designSaveResult?.(1, '');
    });
    expect(screen.getByRole('status')).toHaveTextContent('All changes saved');

    // Simulate another edit followed by a save error.
    sceneVersion = 3;
    serializedElements = [{ id: 'rect-1' }, { id: 'rect-2' }];
    act(() => {
      latestOnChange?.();
      vi.advanceTimersByTime(350);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');

    act(() => {
      window.designSaveResult?.(2, 'Disk full');
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Disk full');
    expect(screen.getByRole('status')).toHaveTextContent('');
    expect(screen.getByRole('status')).toHaveClass('save-status--hidden');
  });
});
