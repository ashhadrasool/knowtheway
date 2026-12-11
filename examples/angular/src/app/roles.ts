import { Injectable, inject, signal } from '@angular/core';
import type { CanMatchFn } from '@angular/router';

export type Role = 'admin' | 'viewer';

const PERMISSIONS: Record<Role, readonly string[]> = {
  admin: ['vendors.view', 'vendors.edit', 'settings.view'],
  viewer: ['vendors.view'],
};

/** The signed-in user's role. A real app would read this from its auth session. */
@Injectable({ providedIn: 'root' })
export class RoleService {
  readonly role = signal<Role>('admin');

  can(permission: string | undefined): boolean {
    return permission === undefined || PERMISSIONS[this.role()].includes(permission);
  }
}

/** Route guard: the route only matches when the current role holds `permission`. */
export function requirePermission(permission: string): CanMatchFn {
  return () => inject(RoleService).can(permission);
}
