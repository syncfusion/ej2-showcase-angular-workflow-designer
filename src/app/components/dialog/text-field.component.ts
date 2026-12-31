import { Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild, ViewEncapsulation } from '@angular/core';
import { TextBox } from '@syncfusion/ej2-inputs';

/**
 * A Syncfusion TextBox with a floating label. It uses the core TextBox rather than a wrapper component, as the React
 * showcase does, so destroying one box never disturbs the others. The box keeps its own value after the first one.
 */
@Component({
  selector: 'app-text-field',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  template: `<div class="sc-field"></div>`
})
export class TextFieldComponent implements OnInit, OnDestroy {
  @Input() label = '';
  @Input() value = '';
  @Input() multiline = false;
  @Input() type = 'text';
  @Output() valueChange = new EventEmitter<string>();
  private box: TextBox | null = null;

  constructor(private readonly element: ElementRef<HTMLElement>) {}

  ngOnInit(): void {
    const field: HTMLElement = this.element.nativeElement.querySelector('.sc-field') as HTMLElement;
    const input: HTMLInputElement | HTMLTextAreaElement = this.multiline ? document.createElement('textarea') : document.createElement('input');
    if (!this.multiline) { (input as HTMLInputElement).type = this.type; }
    field.appendChild(input);
    this.box = new TextBox({
      placeholder: this.label,
      floatLabelType: 'Always',
      value: this.value,
      multiline: this.multiline,
      input: (e: { value?: string }) => this.valueChange.emit(String(e.value ?? '')),
      change: (e: { value?: string }) => this.valueChange.emit(String(e.value ?? ''))
    });
    this.box.appendTo(input);
  }

  ngOnDestroy(): void {
    if (this.box) { this.box.destroy(); this.box = null; }
  }
}
