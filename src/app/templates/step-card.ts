import { WorkflowStep, WorkflowStepTemplateArgs } from '@syncfusion/ej2-workflow-designer';

/** What a step card gets: the step, its lower-case run state (idle, running, completed, failed), whether it is selected, and a unique number. */
export interface StepCardProps {
  step: WorkflowStep;
  state: string;
  selected: boolean;
  /** A number unique to this card, for SVG ids that must not collide between cards. */
  uid: number;
}

/** A step card builds a DOM element. Text is always set with `textContent`, never as markup. */
export type StepCard = (props: StepCardProps) => HTMLElement;

let cardCounter = 0;

/** The designer's `stepTemplate` expects a function that returns an element; this wraps a card builder for it. */
export function stepTemplateFrom(card: StepCard): (isSelected: (stepId: string) => boolean) => (args: WorkflowStepTemplateArgs) => HTMLElement {
  return (isSelected: (stepId: string) => boolean) => (args: WorkflowStepTemplateArgs): HTMLElement =>
    card({ step: args.step, state: String(args.state || 'Idle').toLowerCase(), selected: isSelected(String(args.step.id)), uid: cardCounter++ });
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Creates an HTML element with attributes and children (strings become text nodes). */
export function el(tag: string, attrs: { [name: string]: string } = {}, children: (Node | string | null | false)[] = []): HTMLElement {
  const node: HTMLElement = document.createElement(tag);
  Object.keys(attrs).forEach((name: string) => node.setAttribute(name, attrs[name]));
  children.forEach((child: Node | string | null | false) => {
    if (child) { node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child); }
  });
  return node;
}

/** Creates an SVG element with attributes and children. */
export function svgEl(tag: string, attrs: { [name: string]: string } = {}, children: SVGElement[] = []): SVGElement {
  const node: SVGElement = document.createElementNS(SVG_NS, tag) as SVGElement;
  Object.keys(attrs).forEach((name: string) => node.setAttribute(name, attrs[name]));
  children.forEach((child: SVGElement) => node.appendChild(child));
  return node;
}

/** The status mark shown on completed and failed cards. */
export const STATUS_ICONS: { [key: string]: string } = {
  completed: 'M5 12.5l4.5 4.5L19 7.5',
  failed: 'M6 6l12 12M18 6L6 18',
  running: 'M12 3a9 9 0 1 0 9 9'
};

/** The status badge of a card, or null when the state has no mark. */
export function statusBadge(prefix: string, state: string): HTMLElement | null {
  if (!STATUS_ICONS[state]) { return null; }
  const path: SVGElement = svgEl('path', { d: STATUS_ICONS[state], fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const svg: SVGElement = svgEl('svg', { viewBox: '0 0 24 24', class: prefix + '-status-svg', 'aria-hidden': 'true', focusable: 'false' }, [path]);
  const badge: HTMLElement = el('span', { class: prefix + '-status ' + prefix + '-status--' + state, role: 'img', 'aria-label': state });
  badge.appendChild(svg);
  return badge;
}
