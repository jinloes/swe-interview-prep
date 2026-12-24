import {
  Fragment, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { Button, VisuallyHidden } from '@mantine/core';
import { lineFor, linesIn, passageOf, type Thread } from './coachQuestions';

type Active = { line: HTMLElement; passage: string; top: number; selected: boolean };

export type ReplyHandle = { showLine: (key: string) => void };

/** A place for an answer directly under its line. */
function slotAfter(line: HTMLElement): { root: HTMLElement; mount: HTMLElement } {
  const root = document.createElement(line.matches('li') ? 'li' : line.matches('tr') ? 'tr' : 'div');
  root.className = 'coach-slot';
  let mount = root;
  if (line.matches('tr')) {
    const cell = document.createElement('td');
    cell.colSpan = line.children.length;
    root.append(cell);
    mount = cell;
  }
  line.after(root);
  return { root, mount };
}

export function smooth(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

/**
 * Lets the learner point at any line of a reply and have it explained. Asked lines stay marked; when there is no
 * room beside the reply, `note` is drawn under its line.
 */
export function AnnotatedReply({ threads, content, inline, disabled, note, onExplain, onShowAnswer, onAnchored, ref, children }: {
  threads: Thread[];
  /** Changes whenever the reply text does. */
  content: string;
  inline: boolean;
  disabled: boolean;
  note: (thread: Thread) => ReactNode;
  onExplain: (passage: string) => void;
  onShowAnswer: (key: string) => void;
  onAnchored: (keys: string[]) => void;
  ref: Ref<ReplyHandle>;
  children: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const anchors = useRef(new Map<string, HTMLElement>());
  const [slots, setSlots] = useState<Record<string, HTMLElement>>({});
  const [active, setActive] = useState<Active | null>(null);
  const [spoken, setSpoken] = useState('');
  const keys = JSON.stringify(threads.map((thread) => thread.key));

  useLayoutEffect(() => {
    const lines = linesIn(host.current!);
    const roots: HTMLElement[] = [];
    const next: Record<string, HTMLElement> = {};
    anchors.current.clear();
    // Oldest first, so newer answers to parts of the same line sit closest to it.
    [...threads].reverse().forEach((thread) => {
      const line = lineFor(lines, thread.passage);
      if (!line) return;
      anchors.current.set(thread.key, line);
      line.classList.add('coach-asked');
      if (inline) {
        const { root, mount } = slotAfter(line);
        roots.push(root);
        next[thread.key] = mount;
      }
    });
    setSlots(next);
    onAnchored([...anchors.current.keys()]);
    const marked = [...anchors.current.values()];
    return () => {
      marked.forEach((line) => line.classList.remove('coach-asked'));
      roots.forEach((root) => root.remove());
    };
  }, [keys, content, inline]);

  useLayoutEffect(() => {
    active?.line.classList.add('coach-line');
    return () => active?.line.classList.remove('coach-line');
  }, [active?.line]);

  useImperativeHandle(ref, () => ({
    showLine: (key) => {
      const line = anchors.current.get(key);
      const shown = line?.closest<HTMLElement>('figure.diagram') ?? line;
      if (shown) {
        shown.scrollIntoView({ behavior: smooth(), block: 'center' });
        point(shown);
      }
    },
  }));

  const point = (line: HTMLElement, passage = passageOf(line), selected = false) => {
    const top = line.getBoundingClientRect().top - host.current!.getBoundingClientRect().top;
    setActive({ line, passage, top, selected });
  };

  const selection = () => {
    const current = window.getSelection();
    if (!current || current.isCollapsed || !host.current!.contains(current.anchorNode)) return '';
    return current.toString().trim();
  };

  const hover = (y: number) => {
    if (selection()) return;
    const line = linesIn(host.current!).find((item) => {
      const box = item.getBoundingClientRect();
      return y >= box.top - 2 && y <= box.bottom + 2;
    });
    if (line && (line !== active?.line || active.selected)) point(line);
  };

  useEffect(() => {
    // A finished selection narrows the question to those words.
    const settle = () => window.setTimeout(() => {
      const text = host.current ? selection() : '';
      const line = text && lineFor(linesIn(host.current!), text);
      if (line) point(line, text, true);
    });
    document.addEventListener('mouseup', settle);
    return () => document.removeEventListener('mouseup', settle);
  }, []);

  const asked = active && !active.selected
    ? threads.find((thread) => anchors.current.get(thread.key)?.contains(active.line)
      || active.line.contains(anchors.current.get(thread.key) ?? null))
    : undefined;
  const run = () => {
    if (!active) return;
    if (asked) onShowAnswer(asked.key);
    else if (!disabled) {
      onExplain(active.passage);
      window.getSelection()?.removeAllRanges();
      setActive(null);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' && active) {
      event.preventDefault();
      run();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const lines = linesIn(host.current!);
      const from = active ? lines.indexOf(active.line) : lines.findIndex((line) => line.getBoundingClientRect().top >= 0) - 1;
      const line = lines[Math.max(0, Math.min(lines.length - 1, from + (event.key === 'ArrowDown' ? 1 : -1)))];
      if (!line) return;
      event.preventDefault();
      line.scrollIntoView({ block: 'nearest' });
      point(line);
      setSpoken(line.querySelector('pre') ? 'Diagram' : line.textContent!);
    }
  };

  const label = asked ? 'Show answer' : active?.selected ? 'Explain selection' : 'Explain';
  return (
    <div
      ref={host}
      className="coach-lines"
      data-active={active ? true : undefined}
      role="group"
      tabIndex={0}
      aria-label="Coach reply. Press Up or Down to choose a line and Enter to have it explained."
      onKeyDown={onKeyDown}
      onPointerMove={(event) => hover(event.clientY)}
      onPointerDown={(event) => hover(event.clientY)}
      onPointerLeave={() => !selection() && setActive(null)}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && !selection() && setActive(null)}
    >
      {children}
      {active && (
        <Button
          className="coach-explain"
          size="compact-xs"
          tabIndex={-1}
          aria-label={label}
          title={disabled && !asked ? 'Available when the current request finishes' : label}
          disabled={disabled && !asked}
          style={{ top: active.top }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={run}
        >
          {inline ? '?' : asked ? 'Answer' : 'Explain'}
        </Button>
      )}
      {inline && threads.map((thread) => slots[thread.key] && (
        <Fragment key={thread.key}>{createPortal(note(thread), slots[thread.key])}</Fragment>
      ))}
      <VisuallyHidden aria-live="polite">{spoken}</VisuallyHidden>
    </div>
  );
}
