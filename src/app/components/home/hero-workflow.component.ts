import { Component, ElementRef, OnDestroy, OnInit } from '@angular/core';

const FADE_DISTANCE = 160;

/** Sticky hero: heading plus the animated workflow, blended into the page. Fades as the page scrolls over it. */
@Component({
  selector: 'app-hero-workflow',
  standalone: true,
  template: `
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-ambient" aria-hidden="true"></div>
      <div class="hero-inner">
        <h1 id="hero-title" class="hero-title">From ideas to intelligent workflows</h1>
        <p class="hero-sub">Connect steps, add intelligence, and let your workflow do the rest.</p>
        <div class="hero-scroll">
          <img class="hero-art" src="assets/workflow-hero.svg" width="1490" height="344" alt="Animated workflow: Trigger, AI Analyze and Decision lead to Auto action or Manual review, then Complete." />
        </div>
      </div>
    </section>`
})
export class HeroWorkflowComponent implements OnInit, OnDestroy {
  private frame = 0;
  private readonly onScroll = (): void => { if (!this.frame) { this.frame = requestAnimationFrame(() => this.update()); } };

  constructor(private readonly host: ElementRef<HTMLElement>) {}

  private update(): void {
    this.frame = 0;
    const p = Math.min(1, Math.max(0, window.scrollY / FADE_DISTANCE));
    const section = this.host.nativeElement.querySelector('.hero') as HTMLElement | null;
    if (section) { section.style.setProperty('--hero-fade', String(1 - p)); }
  }

  ngOnInit(): void {
    this.update();
    window.addEventListener('scroll', this.onScroll, { passive: true });
  }

  ngOnDestroy(): void {
    window.removeEventListener('scroll', this.onScroll);
    if (this.frame) { cancelAnimationFrame(this.frame); }
  }
}
