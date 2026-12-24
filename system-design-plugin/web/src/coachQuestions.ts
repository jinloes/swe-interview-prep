import type { CoachTurn, QuestionsState } from './types';

export const EXPLAIN = 'What does this mean, and why is it needed?';
export const SIMPLER = 'Explain that more simply, with one small example.';
const MAX_PASSAGE = 1500;

/** Everything asked about one passage, oldest first. A typed question starts its own thread. */
export type Thread = {
  key: string;
  passage: string;
  turns: { question: string; html: string }[];
  /** Being answered, or failed and waiting for a retry. */
  pending: string;
};

/** Quotes the passage above the question, which is also how the pair is stored and sent. */
export function compose(passage: string, question: string): string {
  const quoted = passage.slice(0, MAX_PASSAGE).split('\n').map((line) => `> ${line}`).join('\n');
  return passage ? `${quoted}\n\n${question}` : question;
}

export function parse(text: string): { passage: string; question: string } {
  const lines = text.split('\n');
  const end = lines.findIndex((line) => !line.startsWith('>'));
  const quoted = end < 0 ? lines.length : end;
  return {
    passage: lines.slice(0, quoted).map((line) => line.replace(/^> ?/, '')).join('\n').trim(),
    question: lines.slice(quoted).join('\n').trim(),
  };
}

/** Groups questions by passage, most recently asked first. */
export function threadsOf({ messages, pending }: QuestionsState): Thread[] {
  const threads = new Map<string, Thread>();
  const open = (text: string) => {
    const { passage, question } = parse(text);
    const key = passage || question;
    const thread = threads.get(key) ?? { key, passage, turns: [], pending: '' };
    threads.delete(key);
    threads.set(key, thread);
    return { thread, question };
  };
  messages.forEach((turn: CoachTurn, index) => {
    const asked = messages[index - 1];
    if (turn.archived || turn.role !== 'assistant' || asked?.role !== 'user') return;
    const { thread, question } = open(asked.text);
    thread.turns.push({ question, html: turn.html });
  });
  if (pending) {
    const { thread, question } = open(pending);
    thread.pending = question;
  }
  return [...threads.values()].reverse();
}

const LINES = 'p, li, tbody tr, pre, blockquote, figure.diagram';
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The parts of a reply that can be explained: paragraphs, bullets, table rows, code and diagrams. */
export function linesIn(host: HTMLElement): HTMLElement[] {
  return Array.from(host.querySelectorAll<HTMLElement>('.statement *')).filter((element) =>
    element.matches(LINES) && !element.parentElement!.closest('li, blockquote, figure.diagram, .coach-slot'));
}

export function passageOf(line: HTMLElement): string {
  const diagram = line.matches('pre') ? line : line.querySelector<HTMLElement>('pre');
  if (diagram?.dataset.diagram) return `Diagram:\n${diagram.textContent!.trim()}`.slice(0, MAX_PASSAGE);
  if (line.matches('tr')) return Array.from(line.children, (cell) => flat(cell.textContent!)).join(' | ');
  return (line.matches('pre') ? line.textContent!.trim() : flat(line.textContent!)).slice(0, MAX_PASSAGE);
}

/** Finds the line a passage came from. A selection across lines belongs to the first one it touches. */
export function lineFor(lines: HTMLElement[], passage: string): HTMLElement | undefined {
  const wanted = flat(passage);
  if (wanted === '') return undefined;
  const texts = lines.map((line) => flat(passageOf(line)));
  const exact = texts.findIndex((text) => text.includes(wanted));
  return lines[exact >= 0 ? exact : texts.findIndex((text) => text !== '' && wanted.includes(text.slice(-30)))];
}
