import type { Routes } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { pagesFromRoutes } from './pages-from-routes';

describe('pagesFromRoutes', () => {
  it('joins nested paths and copies title, keywords and requires', () => {
    const routes: Routes = [
      { path: '', data: { ktw: { title: 'Home' } } },
      {
        path: 'vendors',
        children: [
          { path: '', data: { ktw: { title: 'Vendors', keywords: ['partners'] } } },
          { path: ':id', data: { ktw: { title: 'Vendor details', requires: 'vendors.view' } } },
        ],
      },
    ];

    expect(pagesFromRoutes(routes)).toEqual([
      { id: 'home', path: '/', title: 'Home' },
      { id: 'vendors', path: '/vendors', title: 'Vendors', keywords: ['partners'] },
      { id: 'vendors-id', path: '/vendors/:id', title: 'Vendor details', requires: 'vendors.view' },
    ]);
  });

  it('skips routes without data.ktw but still walks their children', () => {
    const routes: Routes = [
      { path: 'about', data: { other: true } },
      { path: 'admin', children: [{ path: 'users', data: { ktw: { title: 'Users' } } }] },
    ];

    expect(pagesFromRoutes(routes)).toEqual([{ id: 'admin-users', path: '/admin/users', title: 'Users' }]);
  });

  it('skips the wildcard route', () => {
    const routes: Routes = [
      { path: 'settings', data: { ktw: { title: 'Settings' } } },
      { path: '**', data: { ktw: { title: 'Not found' } } },
    ];

    expect(pagesFromRoutes(routes)).toEqual([{ id: 'settings', path: '/settings', title: 'Settings' }]);
  });

  it('starts from a prefix', () => {
    const routes: Routes = [{ path: 'reports', data: { ktw: { title: 'Reports' } } }];

    expect(pagesFromRoutes(routes, '/app')).toEqual([{ id: 'app-reports', path: '/app/reports', title: 'Reports' }]);
  });
});
