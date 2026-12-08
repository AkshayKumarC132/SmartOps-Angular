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

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const authService = inject(AuthService);

  const apiBase = environment.apiUrl.replace(/\/+$/, '');

  const isApiRequest =
    req.url === apiBase ||
    req.url.startsWith(`${apiBase}/`) ||
    req.url.startsWith(`${apiBase}?`);

  // Do not modify non-backend requests.
  if (!isApiRequest) {
    return next(req);
  }

  // These endpoints must not trigger token refresh.
  const isPublicAuthEndpoint =
    /\/auth\/(login|session\/confirm|token\/refresh|logout)\/?(?:\?.*)?$/
      .test(req.url);

  if (isPublicAuthEndpoint) {
    return next(req);
  }

  const refreshAndRetry = () => {
    return authService.refreshAccessToken().pipe(
      switchMap((newToken: string) => {
        const retryRequest = req.clone({
          setHeaders: {
            Authorization: `Bearer ${newToken}`
          }
        });

        // Retry once with the refreshed token.
        return next(retryRequest);
      }),

      catchError((refreshError: unknown) => {
        authService.clearSession();

        if (!router.url.startsWith('/login')) {
          void router.navigate(['/login'], {
            replaceUrl: true,
            queryParams: {
              error: 'session-expired'
            }
          });
        }

        return throwError(() => refreshError);
      })
    );
  };

  const accessToken = authService.getAccessToken();

  // Access token missing: try the refresh token.
  if (!accessToken) {
    if (authService.getRefreshToken()) {
      return refreshAndRetry();
    }

    return throwError(
      () =>
        new HttpErrorResponse({
          status: 401,
          statusText: 'Requester session is missing',
          url: req.url
        })
    );
  }

  const authenticatedRequest = req.clone({
    setHeaders: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  return next(authenticatedRequest).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401
      ) {
        return refreshAndRetry();
      }

      return throwError(() => error);
    })
  );
};