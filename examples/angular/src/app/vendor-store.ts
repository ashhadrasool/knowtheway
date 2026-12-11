import { Injectable, signal } from '@angular/core';

export interface Vendor {
  id: string;
  name: string;
  contact: string | null;
}

/** In-memory vendor list with fake data; everything resets on reload. */
@Injectable({ providedIn: 'root' })
export class VendorStore {
  private nextId = 3;
  readonly vendors = signal<Vendor[]>([
    { id: '1', name: 'Blue River Paper', contact: null },
    { id: '2', name: 'Granite Office Goods', contact: 'Sam Rivera' },
  ]);

  add(name: string): Vendor {
    const vendor: Vendor = { id: String(this.nextId++), name, contact: null };
    this.vendors.update((list) => [...list, vendor]);
    return vendor;
  }

  setContact(id: string, contact: string): void {
    this.vendors.update((list) => list.map((vendor) => (vendor.id === id ? { ...vendor, contact } : vendor)));
  }
}
