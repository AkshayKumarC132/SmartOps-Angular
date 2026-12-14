import { environment } from '../../../environments/environment';

import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from './auth';

@Injectable({
  providedIn: 'root'
})
export class SettingsService {

  private readonly apiUrl = environment.apiUrl + '/auth';

  constructor(
    private http: HttpClient,
    private authService: AuthService
  ) {}

  private getHeaders(): HttpHeaders {
    const token = this.authService.getAccessToken();

    return new HttpHeaders({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    });
  }

  // Get logged-in user's profile
  getProfile(userId: number): Observable<any> {
    return this.http.get(
      `${this.apiUrl}/users/${userId}/`,
      { headers: this.getHeaders() }
    );
  }

  // Update email and notification preferences
  updateProfile(userId: number, data: any): Observable<any> {
    return this.http.patch(
      `${this.apiUrl}/users/${userId}/`,
      data,
      { headers: this.getHeaders() }
    );
  }

  // Change password
  changePassword(data: {
    old_password: string;
    new_password: string;
  }): Observable<any> {
    return this.http.post(
      `${this.apiUrl}/change-password/`,
      data,
      { headers: this.getHeaders() }
    );
  }

  // Get active sessions
  getActiveSessions(): Observable<any> {
    return this.http.get(
      `${this.apiUrl}/sessions/active/`,
      { headers: this.getHeaders() }
    );
  }

  // Revoke individual session
  revokeSession(sessionId: number): Observable<any> {
    return this.http.post(
      `${this.apiUrl}/sessions/${sessionId}/revoke/`,
      {},
      { headers: this.getHeaders() }
    );
  }
  revokeAllSessions(): Observable<any> {
  return this.http.post(
    `${this.apiUrl}/sessions/revoke-all/`,
    {},
    { headers: this.getHeaders() }
  );
}

// Revoke current session
revokeCurrentSession(sessionId: number): Observable<any> {
  return this.http.post(
    `${this.apiUrl}/sessions/${sessionId}/revoke/`,
    {},
    { headers: this.getHeaders() }
  );
}
}