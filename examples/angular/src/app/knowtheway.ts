import { DestroyRef, effect, inject, provideAppInitializer } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { KnowTheWay, type KnowTheWayConfig } from 'knowtheway';
import { environment } from '../environments/environment';
import { RoleService } from './roles';

/**
 * Stands in for an AI service that sees the conversation: maps "supplier" questions to the
 * add-vendor guide, and "that again" to whatever the user opened last.
 */
const match: KnowTheWayConfig['match'] = async (question, _candidates, context) => {
  if (/supplier/i.test(question)) return 'add-vendor';
  if (/\bthat again\b/i.test(question)) return context.history[context.history.length - 1]?.picked ?? null;
  return null;
};

/** Starts the help widget once the app boots and keeps it in step with the router and the user's role. */
export function provideKnowTheWay() {
  return provideAppInitializer(() => {
    const router = inject(Router);
    const roles = inject(RoleService);

    void KnowTheWay.init({
      guides: 'knowtheway.json',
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
