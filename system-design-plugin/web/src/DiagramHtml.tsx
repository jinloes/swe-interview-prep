import { useEffect, useRef, useState } from 'react';
import { Html } from './ProblemView';

const PALETTE = {
  background: '--mantine-color-body',
  text: '--mantine-color-text',
  line: '--practice-secondary',
  action: '--practice-action',
  fill: '--practice-action-fill',
  note: '--practice-caution-fill',
  noteBorder: '--practice-caution',
  font: '--mantine-font-family',
};
let nextId = 0;

function readPalette(): string {
  const styles = getComputedStyle(document.documentElement);
  return JSON.stringify(Object.fromEntries(
    Object.entries(PALETTE).map(([name, variable]) => [name, styles.getPropertyValue(variable).trim()]),
  ));
}

async function toSvg(source: string, palette: string): Promise<string> {
  // Loaded on first use: most sessions never draw a diagram.
  const { default: mermaid } = await import('mermaid');
  const colors = JSON.parse(palette) as Record<keyof typeof PALETTE, string>;
  const themeVariables = Object.fromEntries(Object.entries({
    background: colors.background,
    mainBkg: colors.fill,
    primaryColor: colors.fill,
    primaryTextColor: colors.text,
    primaryBorderColor: colors.action,
    secondaryColor: colors.background,
    tertiaryColor: colors.background,
    textColor: colors.text,
    lineColor: colors.line,
    edgeLabelBackground: colors.background,
    actorLineColor: colors.line,
    signalColor: colors.line,
    signalTextColor: colors.text,
    noteBkgColor: colors.note,
    noteTextColor: colors.text,
    noteBorderColor: colors.noteBorder,
    fontFamily: colors.font,
    fontSize: '14px',
  }).filter(([, value]) => value !== ''));
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    htmlLabels: false,
    theme: 'base',
    themeVariables,
    flowchart: { useMaxWidth: false, nodeSpacing: 28, rankSpacing: 36 },
    sequence: {
      useMaxWidth: false,
      wrap: true,
      width: 104,
      actorMargin: 24,
      diagramMarginX: 4,
      messageFontSize: 13,
      actorFontSize: 13,
      noteFontSize: 13,
      mirrorActors: false,
    },
    state: { useMaxWidth: false },
  });
  return (await mermaid.render(`coach-diagram-${nextId++}`, source)).svg;
}

function show(source: HTMLElement, svg: string) {
  let figure = source.closest<HTMLElement>('figure.diagram');
  if (!figure) {
    figure = document.createElement('figure');
    figure.className = 'diagram';
    const drawing = document.createElement('div');
    drawing.setAttribute('role', 'img');
    drawing.setAttribute('aria-label', 'Diagram, explained in the text that follows');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Diagram source';
    source.replaceWith(figure);
    details.append(summary, source);
    figure.append(drawing, details);
  }
  const drawing = figure.firstElementChild!;
  drawing.innerHTML = svg;
  drawing.querySelectorAll('a').forEach((link) => {
    link.removeAttribute('href');
    link.removeAttribute('xlink:href');
  });
}

function showFailure(source: HTMLElement) {
  source.dataset.diagram = 'failed';
  const note = document.createElement('p');
  note.textContent = 'This diagram could not be drawn, so its source is shown instead.';
  source.before(note);
}

/** Renders MarkdownHtml output and draws its Mermaid blocks. A block that fails to draw stays readable as text. */
export function DiagramHtml({ html, className }: { html: string; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [palette, setPalette] = useState('');

  // Runs after every render because the IDE can switch theme while a reply is on screen.
  useEffect(() => setPalette(readPalette()));

  useEffect(() => {
    if (palette === '') return;
    let current = true;
    const draw = async () => {
      const sources = root.current?.querySelectorAll<HTMLElement>('pre[data-diagram="mermaid"]') ?? [];
      for (const source of Array.from(sources)) {
        const svg = await toSvg(source.textContent ?? '', palette).catch(() => undefined);
        if (!current) return;
        if (svg === undefined) showFailure(source);
        else show(source, svg);
      }
    };
    void draw();
    return () => {
      current = false;
    };
  }, [html, palette]);

  return (
    <div ref={root}>
      <Html className={className} html={html} />
    </div>
  );
}
