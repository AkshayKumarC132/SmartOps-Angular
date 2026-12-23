import { inject } from '@angular/core';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { environment } from '../../../environments/environment';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const authService = inject(AuthService);
  const apiBase = environment.apiUrl.replace(/\/+$/, '');

  const isApiRequest = req.url === apiBase ||
    req.url.startsWith(`${apiBase}/`) ||
    req.url.startsWith(`${apiBase}?`);
  if (!isApiRequest) return next(req);

  const isPublicAuthRequest =
    /\/auth\/(?:login|login\/select-context|session\/confirm|token\/refresh|logout|registration\/user-organization)\/?(?:\?.*)?$/.test(req.url);
  if (isPublicAuthRequest) return next(req);

  const redirectToLogin = (): void => {
    authService.clearSession();
    if (!router.url.startsWith('/login')) {
      void router.navigate(['/login'], {
        replaceUrl: true,
        queryParams: { error: 'session-expired' }
      });
    }
  };

  const refreshAndRetry = () => authService.refreshAccessToken().pipe(
    catchError(refreshError => {
      const code = refreshError instanceof HttpErrorResponse ? refreshError.status : -1;
      // A transient outage must not be mistaken for an expired session.
      if (code === 0 || code >= 500 || code === -1) {
        return throwError(() => refreshError);
      }
      redirectToLogin();
      return throwError(() => refreshError);
    }),
    switchMap(token => next(req.clone({
      setHeaders: { Authorization: `Bearer ${token}` }
    })))
  );

  const token = authService.getAccessToken();
  if (!token) {
    return authService.getRefreshToken()
      ? refreshAndRetry()
      : throwError(() => new HttpErrorResponse({
          status: 401, statusText: 'Session expired or logged out', url: req.url
        }));
  }

  return next(req.clone({
    setHeaders: { Authorization: `Bearer ${token}` }
  })).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        return refreshAndRetry();
      }
      return throwError(() => error);
    })
  );
};
