import { Component, Directive, Input, OnDestroy, OnInit } from '@angular/core';
import { ButtonModule } from '@syncfusion/ej2-angular-buttons';
import { NumericTextBoxModule } from '@syncfusion/ej2-angular-inputs';
import { AppDialogComponent } from '../../components/dialog/app-dialog.component';
import { TextFieldComponent } from '../../components/dialog/text-field.component';
import { backendJson } from '../../services/backend';
import { notify } from '../../services/feedback';
import { expectWebhook } from '../../services/template-webhook';

export interface Product { id: string; name: string; category: string; price: number; stock: number; icon: string; }

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const FORMATTER = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** Loads the inventory when a dialog opens. Closes the dialog (with a toast) when the API cannot be reached. */
@Directive()
abstract class InventoryDialogBase implements OnInit, OnDestroy {
  @Input() onClose: () => void = () => undefined;
  inventory: Product[] | null = null;
  private active = true;

  ngOnInit(): void {
    backendJson<Product[]>('/api/inventory')
      .then((list: Product[]) => { if (this.active) { this.inventory = Array.isArray(list) ? list : []; } })
      .catch((e: Error) => { notify('error', 'Inventory API unavailable', e.message); if (this.active) { this.onClose(); } });
  }

  ngOnDestroy(): void { this.active = false; }
  currency(value: number): string { return FORMATTER.format(value); }
}

/**
 * Place Order: any positive whole quantity, including more than is in stock. The workflow decides whether the order
 * can be filled; nothing changes the inventory until its commit step runs.
 */
@Component({
  selector: 'app-place-order-dialog',
  standalone: true,
  imports: [AppDialogComponent, TextFieldComponent, ButtonModule, NumericTextBoxModule],
  template: `
    @if (inventory) {
      <app-dialog title="Place an order" width="860px" (closed)="onClose()">
        <div class="sc-form">
          <div class="sc-row">
            <app-text-field label="Customer name" [value]="name" (valueChange)="name = $event" />
            <app-text-field label="Email address" type="email" [value]="email" (valueChange)="email = $event" />
          </div>
          <div class="inv-grid">
            @for (p of inventory; track p.id) {
              <article class="inv-product">
                <div class="inv-product-icon" aria-hidden="true">{{ p.icon }}</div>
                <div class="inv-product-category">{{ p.category }}</div>
                <h3>{{ p.name }}</h3>
                <div class="inv-product-price">{{ currency(p.price) }}</div>
                <ejs-numerictextbox [min]="0" [value]="0" [step]="1" [decimals]="0" [validateDecimalOnType]="true" format="n0" [showSpinButton]="true" width="130px"
                  [htmlAttributes]="{ 'aria-label': 'Quantity of ' + p.name }" (change)="setQuantity(p.id, $event.value)"></ejs-numerictextbox>
              </article>
            }
          </div>
          @if (error) { <p class="sc-error" role="alert">{{ error }}</p> }
          <div class="inv-footer"><span>Order total</span><strong class="inv-total">{{ currency(total()) }}</strong></div>
        </div>
        <div footer>
          <button ejs-button content="Cancel" (click)="onClose()"></button>
          <button ejs-button content="Place order" [isPrimary]="true" [disabled]="!canPlace()" (click)="place()"></button>
        </div>
      </app-dialog>
    }`
})
export class PlaceOrderDialogComponent extends InventoryDialogBase {
  name = 'Jane Smith';
  email = 'jane.smith@northwind.test';
  quantities: { [id: string]: number | null } = {};
  error = '';
  busy = false;

  private valid(q: number | null | undefined): boolean { return q === null || q === undefined || (Number.isInteger(q) && q >= 0); }
  private ids(): string[] { return Object.keys(this.quantities).filter((id: string) => (this.quantities[id] || 0) > 0); }
  total(): number { return (this.inventory || []).reduce((sum: number, p: Product) => sum + (this.quantities[p.id] || 0) * p.price, 0); }
  canPlace(): boolean { return this.ids().length > 0 && Object.keys(this.quantities).every((id: string) => this.valid(this.quantities[id])) && !this.busy; }

  setQuantity(id: string, value: number | null): void {
    this.quantities = { ...this.quantities, [id]: value };
    this.error = this.valid(value) ? '' : 'Enter a whole number of 0 or more.';
  }

  place(): void {
    if (!this.name.trim() || !EMAIL.test(this.email.trim())) { this.error = 'Enter the customer name and a valid email address.'; return; }
    const ids = this.ids();
    if (!ids.length) { this.error = 'Choose a quantity of at least 1 for one product.'; return; }
    this.busy = true;
    const order = { customerName: this.name.trim(), customerEmail: this.email.trim(), items: ids.map((id: string) => ({ productId: id, quantity: this.quantities[id] as number })) };
    backendJson<{ orderId: string }>('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(order) })
      .then((result: { orderId: string }) => {
        expectWebhook({ orderId: result.orderId, customerName: order.customerName, customerEmail: order.customerEmail, items: order.items });
        notify('info', 'Order submitted', result.orderId + ' was sent to the workflow for validation.');
        this.onClose();
      }).catch((e: Error) => { this.error = e.message; notify('error', 'Order not placed', e.message); this.busy = false; });
  }
}

/** View Inventory: the whole collection, read-only, with low and empty stock flagged. */
@Component({
  selector: 'app-view-inventory-dialog',
  standalone: true,
  imports: [AppDialogComponent, ButtonModule],
  template: `
    @if (inventory) {
      <app-dialog title="Inventory" width="760px" (closed)="onClose()">
        <div class="sc-form">
          <p class="sc-note">{{ units() }} units across {{ inventory.length }} products. Stock changes only when the workflow commits an order.</p>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th scope="col">Product</th><th scope="col">Category</th><th scope="col" class="num">Price</th><th scope="col" class="num">Available</th><th scope="col">Status</th></tr></thead>
              <tbody>
                @for (p of inventory; track p.id) {
                  <tr [class.is-empty]="p.stock <= 0">
                    <td><span class="inv-row-icon" aria-hidden="true">{{ p.icon }}</span>{{ p.name }}</td>
                    <td>{{ p.category }}</td>
                    <td class="num">{{ currency(p.price) }}</td>
                    <td class="num">{{ p.stock }}</td>
                    <td><span class="chip" [class]="'chip ' + level(p)[1]">{{ level(p)[0] }}</span></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
        <div footer><button ejs-button content="Close" [isPrimary]="true" (click)="onClose()"></button></div>
      </app-dialog>
    }`
})
export class ViewInventoryDialogComponent extends InventoryDialogBase {
  units(): number { return (this.inventory || []).reduce((sum: number, p: Product) => sum + p.stock, 0); }
  level(p: Product): [string, string] { return p.stock <= 0 ? ['Out of stock', 'chip-err'] : p.stock < 4 ? ['Low', 'chip-warn'] : ['In stock', 'chip-ok']; }
}
