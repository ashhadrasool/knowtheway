import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RoleService } from '../roles';
import { VendorStore } from '../vendor-store';

@Component({
  selector: 'app-vendor-detail',
  imports: [RouterLink],
  template: `
    @if (vendor(); as vendor) {
      <div [attr.inert]="dialogOpen() ? '' : null">
        <p><a routerLink="/vendors">Back to vendors</a></p>
        <h1>{{ vendor.name }}</h1>
        <p>Primary contact: {{ vendor.contact ?? 'none' }}</p>
        <div class="actions">
          @if (roles.can('vendors.edit')) {
            <button type="button" data-guide="vendor-contact-btn" (click)="openContact()">Add contact</button>
          }
          @if (vendor.contact) {
            <button type="button" data-guide="vendor-send-report-btn" (click)="sent.set(true)">Send report</button>
          } @else {
            <button type="button" disabled data-guide="vendor-send-report-btn" data-guide-disabled-reason="needs-contact">
              Send report
            </button>
          }
        </div>
        @if (sent()) {
          <p role="status">Report sent to {{ vendor.contact }}.</p>
        }
      </div>
      @if (dialogOpen()) {
        <form class="dialog" role="dialog" aria-label="Add contact" data-guide="contact-dialog" (submit)="saveContact($event)">
          <label for="contact-name">Contact name</label>
          <input
            id="contact-name"
            data-guide="contact-name-input"
            [value]="contactName()"
            (input)="contactName.set($any($event.target).value)"
            autocomplete="off"
          />
          <div class="actions">
            <button type="submit" data-guide="contact-save-btn">Save</button>
            <button type="button" data-guide-dismiss (click)="dialogOpen.set(false)">Cancel</button>
          </div>
        </form>
      }
    } @else {
      <p><a routerLink="/vendors">Back to vendors</a></p>
      <h1>Vendor not found</h1>
    }
  `,
})
export class VendorDetailPage {
  /** Bound from the `:id` route parameter. */
  readonly id = input.required<string>();
  private readonly store = inject(VendorStore);
  protected readonly roles = inject(RoleService);
  protected readonly vendor = computed(() => this.store.vendors().find((vendor) => vendor.id === this.id()));
  protected readonly dialogOpen = signal(false);
  protected readonly contactName = signal('');
  protected readonly sent = signal(false);

  protected openContact(): void {
    this.contactName.set('');
    this.dialogOpen.set(true);
  }

  protected saveContact(event: Event): void {
    event.preventDefault();
    const name = this.contactName().trim();
    if (name === '') return;
    this.store.setContact(this.id(), name);
    this.dialogOpen.set(false);
  }
}
