import {
  inject,
  PLATFORM_ID
} from '@angular/core';

import { isPlatformBrowser } from '@angular/common';

import {
  CanActivateFn,
  Router,
  ActivatedRouteSnapshot
} from '@angular/router';

import { AuthService } from '../services/auth.service';

export const roleGuard: CanActivateFn = (
  route: ActivatedRouteSnapshot
) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const platformId = inject(PLATFORM_ID);

  // During SSR, localStorage and the saved user are unavailable.
  // Allow server rendering; validate the role in the browser.
  if (!isPlatformBrowser(platformId)) {
    return true;
  }

  // Check authentication in the browser.
  if (!authService.isLoggedIn()) {
    return router.createUrlTree(['/login'], {
      queryParams: {
        returnUrl: router.url
      }
    });
  }

  const allowedRoles =
    route.data['roles'] as string[] | undefined;

  const userRole =
    authService.getUserRole();

  if (!allowedRoles?.length) {
    return router.createUrlTree(['/requester/dashboard']);
  }

  if (!userRole) {
    return router.createUrlTree(['/login'], {
      queryParams: {
        error: 'role-unavailable'
      }
    });
  }

  const normalizedUserRole =
    userRole.trim().toLowerCase().replace(/[ _-]+/g, '');

  const isAllowed = allowedRoles.some(
    (role: string) =>
      role.trim().toLowerCase().replace(/[ _-]+/g, '') === normalizedUserRole
  );

  if (isAllowed) {
    return true;
  }

  // User is logged in but does not have the required role.
  // Do not clear their saved session.
  return router.createUrlTree(['/login'], {
    queryParams: {
      error: 'not-requester'
    }
  });
};