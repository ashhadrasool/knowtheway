import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RoleService } from '../roles';
import { VendorStore } from '../vendor-store';

@Component({
  selector: 'app-vendor-list',
  imports: [RouterLink],
  template: `
    <div class="toolbar">
      <h1>Vendors</h1>
      @if (roles.can('vendors.edit')) {
        <a class="button" routerLink="/vendors/new" data-guide="vendor-add-btn">Add vendor</a>
      } @else {
        <button type="button" disabled data-guide="vendor-add-btn" data-guide-disabled-reason="no-access">Add vendor</button>
      }
    </div>
    <ul class="rows">
      @for (vendor of store.vendors(); track vendor.id) {
        <li>
          <a class="row" [routerLink]="['/vendors', vendor.id]" data-guide="vendor-row">
            <span>{{ vendor.name }}</span>
            <span class="muted">{{ vendor.contact ?? 'No contact' }}</span>
          </a>
        </li>
      }
    </ul>
  `,
})
export class VendorListPage {
  protected readonly store = inject(VendorStore);
  protected readonly roles = inject(RoleService);
}
