import { inject } from '@angular/core';
import {
  HttpErrorResponse,
  HttpInterceptorFn
} from '@angular/common/http';
import { Router } from '@angular/router';
import {
  catchError,
  switchMap,
  throwError
} from 'rxjs';

import { AuthService } from '../services/auth.service';
import { environment } from '../../../environments/environment';
import Swal from 'sweetalert2';

// Shared portal interceptor. Refresh/login/logout endpoints are excluded
// to prevent recursive refresh or logout requests.
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const authService = inject(AuthService);
  const apiBase = environment.apiUrl.replace(/\/+$/, '');

  const isApiRequest =
    req.url === apiBase ||
    req.url.startsWith(`${apiBase}/`) ||
    req.url.startsWith(`${apiBase}?`);

  if (!isApiRequest) {
    return next(req);
  }

  const isPublicAuthRequest =
    /\/auth\/(?:login|login\/select-context|session\/confirm|token\/refresh|logout|registration\/user-organization)\/?(?:\?.*)?$/.test(req.url);

  if (isPublicAuthRequest) {
    return next(req);
  }

  const redirectToLogin = (): void => {
    authService.clearSession();

    if (!router.url.startsWith('/login')) {
      void router.navigate(['/login'], {
        replaceUrl: true,
        queryParams: { error: 'session-expired' }
      });
    }
  };

  const refreshAndRetry = () =>
    authService.refreshAccessToken().pipe(
      catchError(refreshError => {
        const statusCode = refreshError instanceof HttpErrorResponse
          ? refreshError.status
          : -1;

        // Temporary network/server failures must not destroy a valid session.
        if (statusCode === 0 || statusCode >= 500 || statusCode === -1) {
          return throwError(() => refreshError);
        }

        redirectToLogin();
        return throwError(() => refreshError);
      }),
      switchMap(newAccessToken => {
        if (Swal.isVisible()) { void Swal.close(); }
        const retryRequest = req.clone({
          setHeaders: { Authorization: `Bearer ${newAccessToken}` }
        });
        // Errors from the retried API request (400/403/404/5xx) are not
        // refresh failures and must never clear the authenticated session.
        return next(retryRequest);
      })
    );

  const token = authService.getAccessToken();

  // If access_token is missing but refresh_token remains, renew first rather
  // than immediately treating the user as logged out.
  if (!token) {
    if (!authService.getRefreshToken()) {
      return throwError(() => new HttpErrorResponse({
        status: 401,
        statusText: 'Session expired or logged out',
        url: req.url
      }));
    }

    return refreshAndRetry();
  }

  const authenticatedRequest = req.clone({
    setHeaders: {
      Authorization: `Bearer ${token}`
    }
  });

  return next(authenticatedRequest).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        return refreshAndRetry();
      }

      return throwError(() => error);
    })
  );
};
