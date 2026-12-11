import type { Routes } from '@angular/router';
import { HomePage } from './pages/home';
import { SettingsPage } from './pages/settings';
import { VendorDetailPage } from './pages/vendor-detail';
import { VendorFormPage } from './pages/vendor-form';
import { VendorListPage } from './pages/vendor-list';
import { requirePermission } from './roles';

// `data.ktw` feeds `npm run pages`, which writes the `pages` list in public/knowtheway.json.
export const routes: Routes = [
  { path: '', component: HomePage, data: { ktw: { title: 'Home', keywords: ['start', 'welcome'] } } },
  {
    path: 'vendors',
    children: [
      {
        path: '',
        component: VendorListPage,
        data: { ktw: { title: 'Vendors', keywords: ['partners', 'list'], requires: 'vendors.view' } },
      },
      {
        path: 'new',
        component: VendorFormPage,
        canMatch: [requirePermission('vendors.edit')],
        data: { ktw: { title: 'New vendor form', requires: 'vendors.edit' } },
      },
      {
        path: ':id',
        component: VendorDetailPage,
        data: { ktw: { title: 'Vendor details', keywords: ['contact', 'report'], requires: 'vendors.view' } },
      },
    ],
  },
  {
    path: 'settings',
    component: SettingsPage,
    canMatch: [requirePermission('settings.view')],
    data: { ktw: { title: 'Settings', keywords: ['preferences', 'email'], requires: 'settings.view' } },
  },
  { path: '**', redirectTo: '' },
];
