import { isPlatformBrowser } from '@angular/common';
import {
  Inject,
  Injectable,
  PLATFORM_ID
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';

import {
  Observable,
  Subject,
  throwError,
  tap,
  map,
  shareReplay,
  finalize,
  EMPTY
} from 'rxjs';

import { environment } from '../../../environments/environment';
import { SessionWebsocketService } from '../../session-websocket.service';
import Swal from 'sweetalert2';

export interface SmartOpsUser {
  id?: number | string;
  ID?: number | string;
  'User Id'?: number | string;

  username?: string;
  Username?: string;

  is_superuser?: boolean;
  'Is Superuser'?: boolean;

  role?: string;
  Role?: string;

  email?: string;
  first_name?: string;
  last_name?: string;
  firstName?: string;
  lastName?: string;

  Organization?: string | number | Record<string, unknown> | null;
  'Organization Id'?: number | string | null;

  organization?: number | string | Record<string, unknown> | null;
  organization_id?: number | string | null;
  organization_name?: string;

  [key: string]: unknown;
}

export interface LoginResponse {
  Message?: string;
  'Confirmation Token'?: string;
  Access?: string;
  Refresh?: string;
  'User Information'?: SmartOpsUser;
  [key: string]: unknown;
}

export interface ConfirmSessionResponse {
  Message?: string;
  Access?: string;
  Refresh?: string;
  'User Information'?: SmartOpsUser;
  [key: string]: unknown;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private logoutRequestInFlight = false;

  private readonly apiUrl =
    environment.apiUrl.replace(/\/+$/, '');

  private readonly sessionExpiryKey =
    'session_expires_at';

  private refreshInFlight: Observable<string> | null = null;

  private readonly sessionEndedSubject =
    new Subject<void>();

  readonly sessionEnded$ =
    this.sessionEndedSubject.asObservable();

  constructor(
    private readonly http: HttpClient,
    private readonly router: Router,
    @Inject(PLATFORM_ID) private readonly platformId: object,
    private readonly sessionWebsocket: SessionWebsocketService
  ) {
    this.restoreSessionTimer();
    if (typeof localStorage !== 'undefined' && localStorage.getItem('access_token')) this.sessionWebsocket.connect();
  }

  // ----------------------------------------------------------
  // Browser-safe storage
  // ----------------------------------------------------------

  private getStorageItem(key: string): string | null {
    if (!isPlatformBrowser(this.platformId)) {
      return null;
    }

    return localStorage.getItem(key);
  }

  private setStorageItem(key: string, value: string): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    localStorage.setItem(key, value);
  }

  private removeStorageItem(key: string): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    localStorage.removeItem(key);
  }

  // ----------------------------------------------------------
  // Login
  // ----------------------------------------------------------

  login(
    username: string,
    password: string
  ): Observable<LoginResponse> {
    this.clearSession();

    return this.http.post<LoginResponse>(
      `${this.apiUrl}/auth/login/`,
      {
        username,
        password
      }
    ).pipe(
      tap((response: LoginResponse) => {
        // Some login responses provide the refresh token here.
        // Save it before the confirmation request.
        if (
          typeof response?.Refresh === 'string' &&
          response.Refresh.trim()
        ) {
          this.setStorageItem(
            'refresh_token',
            response.Refresh
          );
        }
      })
    );
  }

  // ----------------------------------------------------------
  // JWT expiration
  // ----------------------------------------------------------

  private getJwtExpiration(token: string): number | null {
    try {
      const parts = token.split('.');

      if (parts.length !== 3) {
        return null;
      }

      const base64 = parts[1]
        .replace(/-/g, '+')
        .replace(/_/g, '/');

      const paddedBase64 = base64.padEnd(
        base64.length + ((4 - base64.length % 4) % 4),
        '='
      );

      const payload = JSON.parse(atob(paddedBase64));

      if (typeof payload.exp !== 'number') {
        return null;
      }

      return payload.exp * 1000;
    } catch {
      return null;
    }
  }

  // ----------------------------------------------------------
  // Confirm login session
  // ----------------------------------------------------------

  confirmSession(
    confirmationToken: string,
    user: any
  ): Observable<ConfirmSessionResponse> {
    return this.http.post<ConfirmSessionResponse>(
      `${this.apiUrl}/auth/session/confirm/`,
      {
        confirmation_token: confirmationToken
      }
    ).pipe(
      tap((response: ConfirmSessionResponse) => {
        if (!response || typeof response !== 'object') {
          throw new Error(
            'Session confirmation returned an invalid response.'
          );
        }

        const accessToken = response.Access;
        const responseRefreshToken = response.Refresh;
        const userInformation =
          response['User Information'] ?? user;

        if (
          typeof accessToken !== 'string' ||
          !accessToken.trim()
        ) {
          throw new Error(
            'Session confirmation did not return a valid access token.'
          );
        }

        if (!userInformation) {
          throw new Error(
            'Session confirmation did not return user information.'
          );
        }

        const expiresAt =
          this.getJwtExpiration(accessToken);

        if (!expiresAt || expiresAt <= Date.now()) {
          throw new Error(
            'Session confirmation returned an expired access token.'
          );
        }

        this.setStorageItem(
          'access_token',
          accessToken
        );
        window.dispatchEvent(new Event('smartops-session-authenticated'));
        window.dispatchEvent(new Event('smartops-session-authenticated'));

        // Important:
        // If confirmation returns a new refresh token, replace the old one.
        // If it does not return one, preserve the refresh token saved
        // during login instead of deleting it.
        if (
          typeof responseRefreshToken === 'string' &&
          responseRefreshToken.trim()
        ) {
          this.setStorageItem(
            'refresh_token',
            responseRefreshToken
          );
        }

        this.setStorageItem(
          'user',
          JSON.stringify(userInformation)
        );

        this.setStorageItem(
          this.sessionExpiryKey,
          String(expiresAt)
        );
      })
    );
  }

  // ----------------------------------------------------------
  // Session restoration
  // ----------------------------------------------------------

  private restoreSessionTimer(): void {
    const accessToken =
      this.getStorageItem('access_token');

    const user =
      this.getStorageItem('user');

    if (!accessToken || !user) {
      return;
    }

    const expiresAt =
      this.getJwtExpiration(accessToken);

    if (expiresAt) {
      this.setStorageItem(
        this.sessionExpiryKey,
        String(expiresAt)
      );
    }
  }

  // ----------------------------------------------------------
  // Access token
  // ----------------------------------------------------------

  getAccessToken(): string | null {
    // Return an expired token too.
    // The interceptor will receive 401 and attempt refresh.
    return this.getStorageItem('access_token');
  }

  getRefreshToken(): string | null {
    return this.getStorageItem('refresh_token');
  }

  // ----------------------------------------------------------
  // Refresh access token
  // ----------------------------------------------------------

  refreshAccessToken(): Observable<string> {
    // Prevent simultaneous requests from refreshing multiple times.
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    const refreshToken =
      this.getStorageItem('refresh_token');

    if (!refreshToken) {
      return throwError(
        () => new Error('Refresh token is unavailable.')
      );
    }

    this.refreshInFlight = this.http.post<any>(
      `${this.apiUrl}/auth/token/refresh/`,
      {
        refresh: refreshToken
      }
    ).pipe(
      tap((response: any) => {
        if (Swal.isVisible()) { void Swal.close(); }
        const newAccessToken = response?.access;

        if (
          typeof newAccessToken !== 'string' ||
          !newAccessToken.trim()
        ) {
          throw new Error(
            'Token refresh did not return a valid access token.'
          );
        }

        this.setStorageItem(
          'access_token',
          newAccessToken
        );

        // If the backend rotates refresh tokens, save the new one.
        // Otherwise keep the existing refresh token.
        if (
          typeof response?.refresh === 'string' &&
          response.refresh.trim()
        ) {
          this.setStorageItem(
            'refresh_token',
            response.refresh
          );
        }

        const expiresAt =
          this.getJwtExpiration(newAccessToken);

        if (expiresAt && expiresAt > Date.now()) {
          this.setStorageItem(
            this.sessionExpiryKey,
            String(expiresAt)
          );
        }
      }),

      map((response: any) => response.access as string),

      finalize(() => {
        this.refreshInFlight = null;
      }),

      shareReplay({
        bufferSize: 1,
        refCount: false
      })
    );

    return this.refreshInFlight;
  }

  // ----------------------------------------------------------
  // User
  // ----------------------------------------------------------

  getUser(): SmartOpsUser | null {
    const storedUser =
      this.getStorageItem('user');

    if (!storedUser) {
      return null;
    }

    try {
      const parsedUser: unknown =
        JSON.parse(storedUser);

      if (
        parsedUser !== null &&
        typeof parsedUser === 'object' &&
        !Array.isArray(parsedUser)
      ) {
        return parsedUser as SmartOpsUser;
      }
    } catch {
      // Invalid JSON cannot be used as a user session.
    }

    this.clearSession();

    return null;
  }

  getSessionContext(): 'SUPERUSER' | 'ADMIN' | 'TEAM_MEMBER' | 'REQUESTER' | null {
    const user = this.getUser() as any;
    const value =
      user?.session_context ??
      user?.sessionContext ??
      user?.['Session Context'] ??
      user?.['Session Information']?.['Session Context'] ??
      user?.['Session Information']?.session_context ??
      null;
    const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
    return ['SUPERUSER', 'ADMIN', 'TEAM_MEMBER', 'REQUESTER'].includes(normalized)
      ? normalized as 'SUPERUSER' | 'ADMIN' | 'TEAM_MEMBER' | 'REQUESTER'
      : null;
  }

  getUserRole(): string | null {
    const user = this.getUser();

    const role =
      user?.Role ??
      user?.role ??
      null;

    if (
      typeof role !== 'string' ||
      !role.trim()
    ) {
      return null;
    }

    return role.trim();
  }

  isAdmin(): boolean {
    return this.getUserRole()?.toLowerCase() === 'admin';
  }

  isTeamMember(): boolean {
    return this.getUserRole()?.toLowerCase() === 'team member';
  }

  isRequester(): boolean {
    return this.getUserRole()?.toLowerCase() === 'requester';
  }

  // ----------------------------------------------------------
  // Login status
  // ----------------------------------------------------------

  isLoggedIn(): boolean {
    const user =
      this.getStorageItem('user');

    const accessToken =
      this.getStorageItem('access_token');

    const refreshToken =
      this.getStorageItem('refresh_token');

    // Do not reject an expired access token here.
    // A valid refresh token can restore the session.
    return !!user && (!!accessToken || !!refreshToken);
  }

  // ----------------------------------------------------------
  // Clear session
  // ----------------------------------------------------------

  clearSession(): void {
    this.sessionWebsocket.disconnect();
    this.removeStorageItem('access_token');
    this.removeStorageItem('refresh_token');
    this.removeStorageItem('user');
    this.removeStorageItem(this.sessionExpiryKey);

    this.sessionEndedSubject.next();
  }

  // ----------------------------------------------------------
  // Logout
  // ----------------------------------------------------------

  logoutApi(): Observable<any> {
    // A repeated click or competing component cannot send another logout POST.
    if (this.logoutRequestInFlight) {
      return EMPTY;
    }

    const accessToken = localStorage.getItem('access_token');
    const refreshToken = localStorage.getItem('refresh_token');

    // No active credentials means the user is already locally logged out.
    if (!accessToken && !refreshToken) {
      return EMPTY;
    }

    this.logoutRequestInFlight = true;
    this.clearSession();

    return this.http.post(
      `${this.apiUrl}/auth/logout/`,
      { refresh: refreshToken ?? '' },
      {
        headers: accessToken
          ? { Authorization: `Bearer ${accessToken}` }
          : {}
      }
    ).pipe(
      finalize(() => {
        this.logoutRequestInFlight = false;
      })
    );
  }

  logout(): void {
    this.logoutApi().subscribe({
      next: () => {
        void this.router.navigateByUrl(
          '/login',
          {
            replaceUrl: true
          }
        );
      },

      error: (error: unknown) => {
        console.error('Logout API error:', error);

        void this.router.navigateByUrl(
          '/login',
          {
            replaceUrl: true
          }
        );
      }
    });
  }
}