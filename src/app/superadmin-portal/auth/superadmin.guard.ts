
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../admin-portal/services/auth.service';

export const superadminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/login']);
  }

  const user = auth.getUser() as any;

  const isSuperuser =
    user?.is_superuser === true ||
    user?.['Is SuperUser'] === true ||
    user?.['Is Superuser'] === true;

  const isSuperAdmin =
    isSuperuser &&
    auth.getSessionContext() === 'SUPERUSER';

  return isSuperAdmin
    ? true
    : router.createUrlTree(['/login'], {
        queryParams: { error: 'not-superadmin' }
      });
};
