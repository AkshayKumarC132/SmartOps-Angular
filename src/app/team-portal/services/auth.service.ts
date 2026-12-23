
import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, finalize, map, throwError, Subject, EMPTY } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SessionWebsocketService } from '../../session-websocket.service';
import Swal from 'sweetalert2';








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
  private logoutRequestInFlight = false;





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








  // ==========================================================
  // CONFIRM LOGIN SESSION
  // ==========================================================




 
confirmSession(
  confirmationToken: string,
  user:any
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
        response['User Information'];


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


      // Store confirmed user information.
      localStorage.setItem(
        'user',
        JSON.stringify(userInformation)
      );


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

    // Refresh shortly before access-token expiry. A temporary server outage
    // must not clear the user's session or redirect away from the dashboard.
    const remainingTime = expiresAt - Date.now();
    const refreshDelay = Math.max(1000, remainingTime - 60000);

    this.sessionTimer = setTimeout(() => {
      this.refreshAccessToken().subscribe({
        next: () => {
          if (Swal.isVisible()) {
            void Swal.close();
          }
        },
        error: error => {
          const statusCode = error instanceof HttpErrorResponse ? error.status : -1;

          if (statusCode === 0 || statusCode >= 500 || statusCode === -1) {
            if (!Swal.isVisible()) {
              void Swal.fire({
                icon: 'error',
                title: 'Page Not Found',
                text: 'Server is currently unavailable. Please try again later.',
                showConfirmButton: false,
                allowOutsideClick: false,
                allowEscapeKey: false
              });
            }
            this.sessionTimer = setTimeout(
              () => this.scheduleSessionExpiry(Date.now() + 10000),
              10000
            );
            return;
          }

          this.expireSession();
        }
      });
    }, refreshDelay);
  }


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




    if (!expiresAt || expiresAt <= Date.now()) {
      this.refreshAccessToken().subscribe({
        error: error => {
          const statusCode = error instanceof HttpErrorResponse ? error.status : -1;
          if (statusCode === 0 || statusCode >= 500 || statusCode === -1) {
            if (!Swal.isVisible()) {
              void Swal.fire({
                icon: 'error',
                title: 'Page Not Found',
                text: 'Server is currently unavailable. Please try again later.',
                showConfirmButton: false,
                allowOutsideClick: false,
                allowEscapeKey: false
              });
            }
            this.sessionTimer = setTimeout(() => this.restoreSessionTimer(), 10000);
            return;
          }
          this.expireSession();
        }
      });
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
    // Return even an expired access token so the interceptor can use the
    // refresh token instead of clearing the session during a server outage.
    return localStorage.getItem('access_token');
  }


  // ==========================================================
  // GET REFRESH TOKEN
  // ==========================================================




  getRefreshToken(): string | null {
    return localStorage.getItem('refresh_token');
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
        if (Swal.isVisible()) { void Swal.close(); }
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
    this.sessionWebsocket.disconnect();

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