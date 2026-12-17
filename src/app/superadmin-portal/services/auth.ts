
import { environment } from '../../../environments/environment';
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  Observable,
  map,
  switchMap,
  tap,
  throwError
} from 'rxjs';

export interface UserInformation {
  'User Id': number;
  Username: string;
  Role: string;
  'Is SuperUser'?: boolean;
  'Is Superuser'?: boolean;
  'Session Id'?: number;
  'Organization Id'?: number | null;
  Organization?: {
    'Organization Id': number;
    'Organization Name': string;
    Slug: string;
    Is_Active?: boolean;
    AI_Enabled?: boolean;
  } | null;
}

interface CredentialsResponse {
  Message: string;
  'User Information': UserInformation;
  'Confirmation Token': string;
}

export interface LoginResponse {
  Message?: string;
  'User Information': UserInformation;
  Access: string;
  Refresh?: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {

  private readonly apiUrl = environment.apiUrl + '/auth';

  constructor(private http: HttpClient) {}

  // LOGIN
  login(
    username: string,
    password: string
  ): Observable<LoginResponse> {

    return this.http.post<CredentialsResponse>(
      `${this.apiUrl}/login/`,
      { username, password }
    ).pipe(

      switchMap((credentials) => {

        const confirmationToken =
          credentials['Confirmation Token'];

        if (!confirmationToken) {
          throw new Error('Login confirmation token is missing.');
        }

        return this.http.post<LoginResponse>(
          `${this.apiUrl}/session/confirm/`,
          { confirmation_token: confirmationToken }
        ).pipe(

          map((response): LoginResponse => ({
            ...response,
            'User Information': {
              ...credentials['User Information'],
              ...response['User Information'],
              Organization:
                response['User Information'].Organization ??
                credentials['User Information'].Organization
            }
          }))
        );
      }),

      tap((response) => {

        if (!response.Access) {
          throw new Error('Access token is missing.');
        }

        localStorage.setItem('access_token', response.Access);

        if (response.Refresh) {
          localStorage.setItem('refresh_token', response.Refresh);
        } else {
          localStorage.removeItem('refresh_token');
        }

        localStorage.setItem(
          'user',
          JSON.stringify(response['User Information'])
        );
      })
    );
  }

  // GET ACCESS TOKEN
  getAccessToken(): string | null {

    const token = localStorage.getItem('access_token');

    if (
      !token ||
      token === 'undefined' ||
      token === 'null'
    ) {
      return null;
    }

    return token;
  }

  // GET USER INFORMATION
  getUser(): UserInformation | null {

    const user = localStorage.getItem('user');

    if (!user) {
      return null;
    }

    try {
      return JSON.parse(user) as UserInformation;
    } catch {
      return null;
    }
  }

  // GET CURRENT ROLE
  getCurrentRole(): string {
    return this.getUser()?.Role ?? '';
  }

  // CHECK SUPERUSER
  isSuperUser(): boolean {

    const user = this.getUser();

    return (
      user?.['Is SuperUser'] === true ||
      user?.['Is Superuser'] === true
    );
  }

  // SUPER ADMIN ACCESS
  hasSuperAdminAccess(): boolean {
  return this.isSuperUser();
}

  // ADMIN ACCESS
  hasAdminAccess(): boolean {

    return this.getCurrentRole() === 'Admin';
  }

  // GET SESSION CONTEXT FROM ACCESS TOKEN
  getSessionContext(): string | null {

    const token = this.getAccessToken();

    if (!token) {
      return null;
    }

    try {
      const payload = token.split('.')[1];
      const decoded = JSON.parse(atob(payload));

      return decoded.session_context ?? null;

    } catch {
      return null;
    }
  }

  // CHECK SUPER ADMIN CONTEXT
  isSuperAdminContext(): boolean {
    return this.getSessionContext() === 'SUPERUSER';
  }

  // CHECK ADMIN CONTEXT
  isAdminContext(): boolean {
    return this.getSessionContext() === 'ADMIN';
  }

  // SWITCH CURRENT SESSION CONTEXT
  
switchSessionContext(
  context: 'SUPERUSER' | 'ADMIN'
): Observable<{
  Message: string;
  Access: string;
  Refresh: string;
}> {
  const token = this.getAccessToken();

  if (!token) {
    return throwError(
      () => new Error('Session expired. Please log in again.')
    );
  }

  return this.http.post<{
    Message: string;
    Access: string;
    Refresh: string;
  }>(
    `${this.apiUrl}/session/switch-context/`,
    { session_context: context },
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  ).pipe(
    tap(response => {
      if (!response.Access || !response.Refresh) {
        throw new Error('New session tokens were not returned.');
      }

      // Save new tokens
      localStorage.setItem('access_token', response.Access);
      localStorage.setItem('refresh_token', response.Refresh);

      // Update stored user session context
      const storedUser = localStorage.getItem('user');

      if (storedUser) {
        const user = JSON.parse(storedUser);

        user.session_context = context;

        localStorage.setItem('user', JSON.stringify(user));
      }
    })
  );
}

  // LOGOUT SESSION
  logoutSession(): Observable<{ Message: string }> {

    const accessToken = this.getAccessToken();
    const refreshToken = localStorage.getItem('refresh_token');

    if (!accessToken || !refreshToken) {
      return throwError(() => new Error(
        'Session tokens are missing. Please sign in again.'
      ));
    }

    return this.http.post<{ Message: string }>(
      `${this.apiUrl}/logout/`,
      { refresh: refreshToken },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    ).pipe(
      tap(() => this.logout())
    );
  }

  // LOGOUT
  logout(): void {

    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
  }

  // CHECK LOGIN STATUS
  isLoggedIn(): boolean {
    return !!this.getAccessToken();
  }
}
