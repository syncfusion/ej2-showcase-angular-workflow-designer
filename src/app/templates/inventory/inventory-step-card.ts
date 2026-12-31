import { StepCard, StepCardProps, el, svgEl } from '../step-card';
import { NODE_ICON_PATHS, NODE_VISUALS, NodeVisual } from './step-data';

const icon = (name: string): SVGElement =>
  svgEl('svg', { class: 'inv-node-svg', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, [
    svgEl('path', { d: NODE_ICON_PATHS[name] || NODE_ICON_PATHS['database'], fill: 'currentColor' })
  ]);

const executionMark = (state: string): HTMLElement | null => {
  if (state === 'running') { return el('span', { class: 'inv-run-orbit', 'aria-label': 'Running' }, [el('i')]); }
  if (state === 'completed' || state === 'failed') {
    const ok = state === 'completed';
    const mark = el('span', { class: 'inv-result inv-result--' + (ok ? 'success' : 'failed'), 'aria-label': ok ? 'Completed' : 'Failed' });
    mark.appendChild(icon(ok ? 'check' : 'cross') as unknown as Node);
    return mark;
  }
  return null;
};

/** The Inventory template's step card. */
export const inventoryStepCard: StepCard = ({ step, state, selected }: StepCardProps): HTMLElement => {
  const id = String(step.id);
  const visual: NodeVisual = NODE_VISUALS[id] ||
    { eyebrow: String(step.stepType), accent: '#64748b', soft: '#f1f5f9', shape: 'round', icon: 'database', shortName: step.label || id };
  const node = el('div', {
    class: 'inv-node inv-node--' + visual.shape + ' inv-node--' + state + (selected ? ' inv-node--selected' : ''),
    'aria-current': selected ? 'true' : 'false', 'aria-label': visual.shortName + ', ' + visual.eyebrow + ', ' + state
  });
  node.style.setProperty('--node-accent', visual.accent);
  node.style.setProperty('--node-soft', visual.soft);
  const shape = el('div', { class: 'inv-node-shape' }, [el('span', { class: 'inv-node-icon' }, [icon(visual.icon) as unknown as Node])]);
  const mark = executionMark(state);
  if (mark) { shape.appendChild(mark); }
  node.appendChild(shape);
  node.appendChild(el('div', { class: 'inv-node-copy' }, [el('div', { class: 'inv-node-type' }, [visual.eyebrow]), el('div', { class: 'inv-node-name' }, [visual.shortName])]));
  return node;
};
