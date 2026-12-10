import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateFn, Router, ActivatedRouteSnapshot } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const roleGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const platformId = inject(PLATFORM_ID);

  // Browser storage is unavailable during SSR; enforce on the browser.
  if (!isPlatformBrowser(platformId)) return true;

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/login'], {
      queryParams: { returnUrl: router.url }
    });
  }

  const role = (auth.getUserRole() || '').trim().toLowerCase().replace(/[ _-]+/g, '');
  const allowed = ['Team Member'].map(value => value.toLowerCase().replace(/[ _-]+/g, ''));
  if (!allowed.includes(role)) {
    return router.createUrlTree(['/login'], { queryParams: { error: 'not-team-member' } });
  }

  if (auth.getSessionContext() !== 'TEAM_MEMBER') {
    return router.createUrlTree(['/login'], { queryParams: { error: 'invalid-team-member-context' } });
  }

  return true;
};
