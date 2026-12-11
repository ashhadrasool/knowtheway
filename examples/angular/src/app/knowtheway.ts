import { DestroyRef, effect, inject, provideAppInitializer } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { KnowTheWay, type KnowTheWayConfig } from 'knowtheway';
import { environment } from '../environments/environment';
import { RoleService } from './roles';

/** Stands in for an AI or search service: maps "supplier" questions to the add-vendor guide. */
const match: KnowTheWayConfig['match'] = async (question) => (/supplier/i.test(question) ? 'add-vendor' : null);

/** Starts the help widget once the app boots and keeps it in step with the router and the user's role. */
export function provideKnowTheWay() {
  return provideAppInitializer(() => {
    const router = inject(Router);
    const roles = inject(RoleService);

    void KnowTheWay.init({
      guides: '/knowtheway.json',
      navigate: (path) => router.navigateByUrl(path),
      canSee: (item) => roles.can(item.requires),
      allowRecord: !environment.production,
      match,
    });

    const navigations = router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) KnowTheWay.routeChanged();
    });

    // re-filters guides and pages whenever the role changes
    effect(() => {
      roles.role();
      KnowTheWay.refresh();
    });

    inject(DestroyRef).onDestroy(() => {
      navigations.unsubscribe();
      KnowTheWay.destroy();
    });
  });
}
