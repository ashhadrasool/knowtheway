import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { VendorStore } from '../vendor-store';

@Component({
  selector: 'app-vendor-form',
  imports: [RouterLink],
  template: `
    <h1>New vendor</h1>
    <form (submit)="save($event)">
      <label for="vendor-name">Vendor name</label>
      <input
        id="vendor-name"
        data-guide="vendor-name-input"
        [value]="name()"
        (input)="name.set($any($event.target).value)"
        autocomplete="off"
      />
      <div class="actions">
        <button type="submit" data-guide="vendor-save-btn" [disabled]="name().trim() === ''">Save</button>
        <a routerLink="/vendors">Cancel</a>
      </div>
    </form>
  `,
})
export class VendorFormPage {
  private readonly store = inject(VendorStore);
  private readonly router = inject(Router);
  protected readonly name = signal('');

  protected save(event: Event): void {
    event.preventDefault();
    const name = this.name().trim();
    if (name === '') return;
    this.store.add(name);
    void this.router.navigateByUrl('/vendors');
  }
}
