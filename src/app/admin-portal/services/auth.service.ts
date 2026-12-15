
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, finalize, map, throwError, Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SessionWebsocketService } from '../../session-websocket.service';

export type LoginContext = 'SUPERUSER' | 'ADMIN' | 'TEAM_MEMBER' | 'REQUESTER';








// ============================================================
// USER INTERFACE
// ============================================================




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








// ============================================================
// LOGIN RESPONSE INTERFACE
// ============================================================




export interface LoginResponse {
  Message?: string;
  'Confirmation Token'?: string;
  Access?: string;
  Refresh?: string;
  'User Information'?: SmartOpsUser;
  [key: string]: unknown;
}






// ============================================================
// CONFIRM SESSION RESPONSE INTERFACE
// ============================================================




export interface ConfirmSessionResponse {




  Message?: string;




  Access?: string;
  Refresh?: string;




  'User Information'?: SmartOpsUser;




  [key: string]: unknown;
}








// ============================================================
// AUTH SERVICE
// ============================================================




@Injectable({
  providedIn: 'root'
})




export class AuthService {




  private readonly apiUrl =
    environment.apiUrl.replace(/\/+$/, '');




  private readonly sessionExpiryKey =
    'session_expires_at';




  private sessionTimer: ReturnType<typeof setTimeout> | null = null;

  // Emits whenever the local authenticated session ends.
  private readonly sessionEndedSubject = new Subject<void>();

  readonly sessionEnded$ =
    this.sessionEndedSubject.asObservable();








  constructor(
    private readonly http: HttpClient,
    private readonly router: Router,
    private readonly sessionWebsocket: SessionWebsocketService
  ) {




    // Restore the expiry timer when the page is refreshed.
    this.restoreSessionTimer();
    if (typeof localStorage !== 'undefined' && localStorage.getItem('access_token')) this.sessionWebsocket.connect();




  }








  // ==========================================================
  // LOGIN
  // ==========================================================




  login(
    username: string,
    password: string
  ): Observable<LoginResponse> {




    // Clear any previous local session before a new login.
    this.clearSession();




    return this.http.post<LoginResponse>(
      `${this.apiUrl}/auth/login/`,
      {
        username,
        password
      }
    );




  }








  // ==========================================================
  // READ JWT EXPIRATION
  // ==========================================================




  private getJwtExpiration(
    token: string
  ): number | null {




    try {




      const parts = token.split('.');




      if (parts.length !== 3) {
        return null;
      }




      const base64 = parts[1]
        .replace(/-/g, '+')
        .replace(/_/g, '/');




      const paddedBase64 = base64.padEnd(
        base64.length +
        ((4 - base64.length % 4) % 4),
        '='
      );




      const payload = JSON.parse(
        atob(paddedBase64)
      );




      if (typeof payload.exp !== 'number') {
        return null;
      }




      // JWT exp is in seconds. JavaScript timestamps are milliseconds.
      return payload.exp * 1000;




    } catch (error) {




      console.error(
        'Unable to read JWT expiration:',
        error
      );




      return null;




    }




  }








  // Select a permitted login context before confirming a dual-context login.
  selectLoginContext(
    confirmationToken: string,
    sessionContext: LoginContext
  ): Observable<{ Message?: string; 'Session Context'?: string }> {
    return this.http.post<{ Message?: string; 'Session Context'?: string }>(
      `${this.apiUrl}/auth/login/select-context/`,
      { confirmation_token: confirmationToken, session_context: sessionContext }
    );
  }

  /**
   * Switch the authenticated session context. The backend validates access
   * and returns replacement access/refresh credentials for the new context.
   */
  switchSessionContext(
    sessionContext: LoginContext
  ): Observable<{
    Message?: string;
    Access?: string;
    Refresh?: string;
    'Session Information'?: { 'Session Context'?: string };
  }> {
    return this.http.post<{
      Message?: string;
      Access?: string;
      Refresh?: string;
      'Session Information'?: { 'Session Context'?: string };
    }>(
      `${this.apiUrl}/auth/session/switch-context/`,
      { session_context: sessionContext }
    ).pipe(
      tap((response) => {
        const accessToken = response?.Access;
        const refreshToken = response?.Refresh;

        if (
          typeof accessToken !== 'string' ||
          !accessToken.trim() ||
          typeof refreshToken !== 'string' ||
          !refreshToken.trim()
        ) {
          throw new Error('Session context switch did not return valid credentials.');
        }

        const expiresAt = this.getJwtExpiration(accessToken);
        if (!expiresAt || expiresAt <= Date.now()) {
          throw new Error('Session context switch returned an expired access token.');
        }

        localStorage.setItem('access_token', accessToken);
        window.dispatchEvent(new Event('smartops-session-authenticated'));
        localStorage.setItem('refresh_token', refreshToken);
        localStorage.setItem(this.sessionExpiryKey, String(expiresAt));

        const storedUser = localStorage.getItem('user');
        if (storedUser) {
          try {
            const user = JSON.parse(storedUser);
            if (user && typeof user === 'object') {
              user.session_context = sessionContext;
              localStorage.setItem('user', JSON.stringify(user));
            }
          } catch {
            // Keep the switch successful if cached profile JSON is invalid.
          }
        }

        this.scheduleSessionExpiry(expiresAt);
      })
    );
  }

  // ==========================================================
  // CONFIRM LOGIN SESSION
  // ==========================================================




 
confirmSession(
  confirmationToken: string,
  user: any,
  sessionContext?: LoginContext
): Observable<ConfirmSessionResponse> {


  return this.http.post<ConfirmSessionResponse>(
    `${this.apiUrl}/auth/session/confirm/`,
    {
      confirmation_token: confirmationToken
    }
  ).pipe(


    tap((response: ConfirmSessionResponse) => {


      // Validate backend confirmation response. The backend may omit Message.
      if (!response || typeof response !== 'object') {
        throw new Error(
          'Session confirmation returned an invalid response.'
        );
      }


      // Extract tokens generated by the backend.
      const accessToken = response.Access;
      const refreshToken = response.Refresh;


      // Extract confirmed user information.
      const userInformation =
        response['User Information'] ?? user;


      // Validate access token.
      if (
        typeof accessToken !== 'string' ||
        !accessToken.trim()
      ) {
        throw new Error(
          'Session confirmation did not return a valid access token.'
        );
      }


      // Validate user information.
      if (!userInformation) {
        throw new Error(
          'Session confirmation did not return user information.'
        );
      }


      // Validate access-token expiration.
      const expiresAt =
        this.getJwtExpiration(accessToken);


      if (
        !expiresAt ||
        expiresAt <= Date.now()
      ) {
        throw new Error(
          'Session confirmation returned an invalid or expired access token.'
        );
      }


      // Store confirmed access token.
      localStorage.setItem(
        'access_token',
        accessToken
      );
      window.dispatchEvent(new Event('smartops-session-authenticated'));


      // Store refresh token when returned by the backend.
      if (typeof refreshToken === 'string' && refreshToken.trim()) {
        localStorage.setItem('refresh_token', refreshToken);
      } else {
        localStorage.removeItem('refresh_token');
      }


      // Store confirmed user information together with the selected
      // application context. The context is session-specific, not a role.
      const storedUser = {
        ...userInformation,
        ...(sessionContext ? { session_context: sessionContext } : {})
      };
      localStorage.setItem('user', JSON.stringify(storedUser));


      // Store session expiry.
      localStorage.setItem(
        this.sessionExpiryKey,
        String(expiresAt)
      );


      // Schedule automatic logout.
      this.scheduleSessionExpiry(expiresAt);


      // console.log(
      //   'Login session confirmed successfully.'
      // );


      // console.log(
      //   'Session expires at:',
      //   new Date(expiresAt).toLocaleString()
      // );


    })


  );
}












  // ==========================================================
  // SCHEDULE AUTOMATIC SESSION EXPIRY
  // ==========================================================




  private scheduleSessionExpiry(
    expiresAt: number
  ): void {




    this.clearSessionTimer();




    const remainingTime =
      expiresAt - Date.now();




    if (remainingTime <= 0) {




      this.expireSession();
      return;




    }




    // console.log(
    //   `Automatic logout scheduled in ${Math.ceil(remainingTime / 60000)} minutes.`
    // );




    this.sessionTimer = setTimeout(() => {




      this.expireSession();




    }, remainingTime);




  }








  // ==========================================================
  // RESTORE SESSION TIMER AFTER PAGE REFRESH
  // ==========================================================




  private restoreSessionTimer(): void {




    const accessToken =
      localStorage.getItem('access_token');




    if (!accessToken) {
      return;
    }




    const expiresAt =
      this.getJwtExpiration(accessToken);




    if (
      !expiresAt ||
      expiresAt <= Date.now()
    ) {




      this.expireSession();
      return;




    }




    // JWT expiry is authoritative.
    localStorage.setItem(
      this.sessionExpiryKey,
      String(expiresAt)
    );




    this.scheduleSessionExpiry(expiresAt);




  }








  // ==========================================================
  // CLEAR SESSION TIMER
  // ==========================================================




  private clearSessionTimer(): void {




    if (this.sessionTimer !== null) {




      clearTimeout(this.sessionTimer);




      this.sessionTimer = null;




    }




  }








  // ==========================================================
  // AUTOMATIC SESSION EXPIRY
  // ==========================================================




  private expireSession(): void {




    const hadActiveSession =
      !!localStorage.getItem('access_token');




    // Remove all locally stored authentication data.
    this.clearSession();




    console.warn(
      'SmartOps session expired. Authentication data cleared.'
    );




    if (
      hadActiveSession &&
      !this.router.url.startsWith('/login')
    ) {




      void this.router.navigate(
        ['/login'],
        {
          queryParams: {
            error: 'session-expired'
          }
        }
      );




    }




  }








  // ==========================================================
  // GET ACCESS TOKEN
  // ==========================================================




  getAccessToken(): string | null {




    const token =
      localStorage.getItem('access_token');




    if (!token) {
      return null;
    }




    const expiresAt =
      this.getJwtExpiration(token);




    if (
      !expiresAt ||
      Date.now() >= expiresAt
    ) {




      this.expireSession();
      return null;




    }




    return token;




  }








  // ==========================================================
  // GET REFRESH TOKEN
  // ==========================================================




  getRefreshToken(): string | null {




    // Do not use refresh tokens after local session expiry.
    if (!this.getAccessToken()) {
      return null;
    }




    return localStorage.getItem(
      'refresh_token'
    );




  }








  // ==========================================================
  // REFRESH ACCESS TOKEN
  // ==========================================================

  refreshAccessToken(): Observable<string> {
    const refreshToken = localStorage.getItem('refresh_token');

    if (!refreshToken) {
      this.clearSession();
      return throwError(() => new Error('Refresh token is unavailable.'));
    }

    return this.http.post<any>(
      `${this.apiUrl}/auth/token/refresh/`,
      { refresh: refreshToken }
    ).pipe(
      tap((response) => {
        const newAccessToken = response?.access;

        if (typeof newAccessToken !== 'string' || !newAccessToken.trim()) {
          throw new Error('Token refresh did not return a valid access token.');
        }

        localStorage.setItem('access_token', newAccessToken);
        window.dispatchEvent(new Event('smartops-session-authenticated'));

        if (typeof response?.refresh === 'string' && response.refresh.trim()) {
          localStorage.setItem('refresh_token', response.refresh);
        }

        const expiresAt = this.getJwtExpiration(newAccessToken);
        if (expiresAt && expiresAt > Date.now()) {
          localStorage.setItem(this.sessionExpiryKey, String(expiresAt));
          this.scheduleSessionExpiry(expiresAt);
        }
      }),
      map((response) => response.access)
    );
  }


  // ==========================================================
  // GET USER
  // ==========================================================




  getUser(): SmartOpsUser | null {




    if (!this.getAccessToken()) {
      return null;
    }




    const storedUser =
      localStorage.getItem('user');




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




      // Invalid JSON must not be reused.




    }




    this.clearSession();




    return null;




  }








  // ==========================================================
  // GET USER ROLE
  // ==========================================================




  getSessionContext(): LoginContext | null {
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
      ? normalized as LoginContext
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








  // ==========================================================
  // ADMIN CHECK
  // ==========================================================




  isAdmin(): boolean {




    return (
      this.getUserRole()?.toLowerCase() === 'admin'
    );




  }








  // ==========================================================
  // TEAM MEMBER CHECK
  // ==========================================================




  isTeamMember(): boolean {




    return (
      this.getUserRole()?.toLowerCase() === 'team member'
    );




  }








  // ==========================================================
  // REQUESTER CHECK
  // ==========================================================




  isRequester(): boolean {




    return (
      this.getUserRole()?.toLowerCase() === 'requester'
    );




  }








  // ==========================================================
  // LOGIN STATUS
  // ==========================================================




  isLoggedIn(): boolean {




    return (
      !!this.getAccessToken() &&
      !!this.getUser()
    );




  }








  // ==========================================================
  // CLEAR SESSION
  // ==========================================================




  clearSession(): void {

    this.clearSessionTimer();

    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    localStorage.removeItem(this.sessionExpiryKey);

    // Immediately notify all services that the session has ended.
    // Notification polling and any pending notification requests stop here.
    this.sessionEndedSubject.next();

  }


  // ==========================================================
  // LOGOUT API
  // ==========================================================


  logoutApi(): Observable<any> {

    // Capture credentials before invalidating the local session.
    const accessToken = localStorage.getItem('access_token');
    const refreshToken = localStorage.getItem('refresh_token');

    // Stop all protected activity immediately. The interceptor explicitly
    // permits the logout endpoint, so this request can still reach Django.
    this.clearSession();

    return this.http.post(
      `${this.apiUrl}/auth/logout/`,
      {
        refresh: refreshToken ?? ''
      },
      {
        headers: accessToken
          ? {
              Authorization: `Bearer ${accessToken}`
            }
          : {}
      }
    );
  }

  // ==========================================================
  // LOGOUT
  // ==========================================================

  logout(): void {

    this.logoutApi().subscribe({
      next: () => {
        this.router.navigateByUrl('/login', { replaceUrl: true });
      },
      error: (error) => {
        console.error('Logout API error:', error);

        // Local logout has already happened; always leave the protected area.
        this.router.navigateByUrl('/login', { replaceUrl: true });
      }
    });

  }
}