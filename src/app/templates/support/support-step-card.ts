import { StepCard, StepCardProps, el, svgEl } from '../step-card';
import { ICONS, META } from './step-data';

const icon = (name: string, className: string): SVGElement => {
  const status = name.indexOf('status-') === 0;
  const attrs: { [k: string]: string } = { d: ICONS[name] || ICONS['format'], fill: status ? 'none' : 'currentColor' };
  if (status) { Object.assign(attrs, { stroke: 'currentColor', 'stroke-width': '2.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); }
  return svgEl('svg', { viewBox: '0 0 24 24', class: className, 'aria-hidden': 'true' }, [svgEl('path', attrs)]);
};

const webhookLogo = (): HTMLElement => el('span', { class: 'support-webhook-logo' }, [
  svgEl('svg', { viewBox: '0 0 32 32', class: 'support-webhook-svg', 'aria-hidden': 'true' }, [
    svgEl('rect', { x: '1', y: '1', width: '30', height: '30', rx: '9', fill: '#ff4f12' }),
    svgEl('path', { d: 'M9 8.5h14v15H9v-15Zm4 4v7h6v-7h-6Zm0 7 3 3 3-3h-6Z', fill: '#ffffff' })
  ]) as unknown as Node
]);

const stateBadge = (state: string): HTMLElement | null => {
  if (state === 'idle') { return null; }
  const badge = el('span', { class: 'support-state support-state--' + state });
  if (state === 'running') {
    badge.appendChild(el('span', { class: 'support-state-spinner' }));
    badge.appendChild(el('span', { class: 'support-state-text' }, ['Running']));
  } else {
    badge.appendChild(icon(state === 'completed' ? 'status-check' : 'status-cross', 'support-state-icon') as unknown as Node);
    badge.appendChild(el('span', { class: 'support-state-text' }, [state === 'completed' ? 'Completed' : 'Failed']));
  }
  return badge;
};

/** The Support ticket template's step card. */
export const supportStepCard: StepCard = ({ step, state, selected }: StepCardProps): HTMLElement => {
  const meta = META[String(step.id)] || { label: String(step.stepType), tint: '#64748b', icon: 'format', description: 'Workflow operation.' };
  const isTrigger = step.stepType === 'WebhookTrigger';
  const card = el('div', {
    class: 'support-card support-card--' + state + (selected ? ' support-card--selected' : '') + (isTrigger ? ' support-card--trigger' : ''),
    'aria-current': selected ? 'true' : 'false', role: 'group', 'aria-label': step.label + ', ' + meta.label + ', ' + state
  });
  card.style.setProperty('--support-accent', meta.tint);
  if (isTrigger) {
    card.appendChild(el('span', { class: 'support-trigger-label' }, [el('span', { class: 'support-trigger-play' }, ['▷']), el('span', {}, ['Trigger'])]));
  }
  const badge = stateBadge(state);
  if (badge) { card.appendChild(badge); }
  card.appendChild(el('div', { class: 'support-card-body' }, [
    el('span', { class: 'support-card-icon' }, [isTrigger ? webhookLogo() : (icon(meta.icon, 'support-card-icon-svg') as unknown as Node)]),
    el('div', { class: 'support-card-copy' }, [el('div', { class: 'support-card-name' }, [String(step.label)]), el('div', { class: 'support-card-desc' }, [meta.description])])
  ]));
  card.appendChild(el('span', { class: 'support-card-notch' }));
  return card;
};
