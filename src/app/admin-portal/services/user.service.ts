import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';

// ============================================================
// USER INTERFACES
// ============================================================

export interface NotificationPreferences {
  email?: boolean;
  in_app?: boolean;
  [key: string]: any;
}

export interface User {
  id: number;
  username: string;

  first_name?: string;
  last_name?: string;

  email: string;
  role: string;

  is_ai_enabled?: boolean;
  ai_provider_config?: any;
  notification_preferences?: NotificationPreferences;

  is_active?: boolean;
  created_at?: string;
  updated_at?: string;

  organization_id?: number | string | null;
  organizationId?: number | string | null;

  organization?:
    | number
    | string
    | {
        id?: number | string;
        ID?: number | string;
        pk?: number | string;
      }
    | null;

  tenant_id?: number | string | null;
  tenantId?: number | string | null;
}

// ============================================================
// REGISTRATION ROLE
// ============================================================

export type RegistrationRole =
  | 'Requester'
  | 'Team Member'
  | 'Additional Admin';

// ============================================================
// USER SERVICE
// ============================================================

@Injectable({
  providedIn: 'root'
})
export class UserService {

  private readonly baseUrl =
    environment.apiUrl.replace(/\/+$/, '');

  private readonly apiUrl =
    `${this.baseUrl}/auth/users/`;

  private readonly registerUrl =
    `${this.baseUrl}/auth/register/`;

  // Organization Admin / platform superuser user-management endpoint.
  // POST /api/v1/auth/organization/users/
  private readonly organizationUsersUrl =
    `${this.baseUrl}/auth/organization/users/`;

  private readonly changePasswordUrl =
    `${this.baseUrl}/auth/change-password/`;

  constructor(
    private readonly http: HttpClient
  ) {}

  // ==========================================================
  // GET ALL USERS
  // ==========================================================

  getUsers(): Observable<User[]> {
    return this.http.get<User[]>(
      this.apiUrl
    );
  }

  // ==========================================================
  // GET USERS FROM CURRENT ORGANIZATION
  // ==========================================================

  getTeamUsers(): Observable<User[]> {
    return this.http.get<User[]>(
      `${this.apiUrl}?organization_only=true`
    );
  }

  // ==========================================================
  // GET USER BY ID
  // ==========================================================

  getUser(id: number): Observable<User> {
    return this.http.get<User>(
      `${this.apiUrl}${id}/`
    );
  }

  // ==========================================================
  // CREATE USER
  // POST /auth/register/
  // ==========================================================

  registerUser(data: {
    username: string;
    email: string;
    password: string;
    role: RegistrationRole;
    first_name?: string;
    last_name?: string;
    organization_id: number;
  }): Observable<any> {

    const payload = {
      username: data.username.trim(),
      email: data.email.trim(),
      password: data.password,
      role: data.role,
      first_name: data.first_name?.trim() || '',
      last_name: data.last_name?.trim() || '',
      organization_id: data.organization_id
    };

    return this.http.post<any>(
      this.registerUrl,
      payload
    );
  }

  // ==========================================================
  // CREATE USER FROM ADMIN USER MANAGEMENT
  // POST /auth/organization/users/
  //
  // Organization Admin: backend assigns the Admin's organization.
  // A superuser can use this only if they also satisfy the backend's
  // IsOrganizationAdmin permission and supply organization_id.
  // ==========================================================

  createOrganizationUser(data: {
    username: string;
    email: string;
    password: string;
    role: RegistrationRole;
    first_name?: string;
    last_name?: string;
    organization_id?: number;
  }): Observable<any> {
    const payload: Record<string, any> = {
      username: data.username.trim(),
      email: data.email.trim(),
      password: data.password,
      role: data.role,
      first_name: data.first_name?.trim() || '',
      last_name: data.last_name?.trim() || ''
    };

    if (data.organization_id !== undefined) {
      payload['organization_id'] = data.organization_id;
    }

    return this.http.post<any>(
      this.organizationUsersUrl,
      payload
    );
  }

  // ==========================================================
  // UPDATE USER PROFILE
  // Password is not sent through this endpoint.
  // ==========================================================

  updateUser(
    id: number,
    data: Partial<User>
  ): Observable<any> {

    return this.http.patch<any>(
      `${this.apiUrl}${id}/`,
      data
    );
  }

  // ==========================================================
  // DELETE USER
  // ==========================================================

  deleteUser(
    id: number,
    action: 'deactivate' | 'permanent_delete'
  ): Observable<any> {

    return this.http.delete<any>(
      `${this.apiUrl}${id}/`,
      {
        body: {
          action
        }
      }
    );
  }

  // ==========================================================
  // CHANGE PASSWORD FOR A SELECTED USER
  //
  // POST /auth/change-password/
  //
  // Expected request:
  // {
  //   user_id: number,
  //   new_password: string
  // }
  // ==========================================================

  changeUserPassword(
  userId: number,
  newPassword: string
): Observable<any> {
  return this.http.post(
    `${this.baseUrl}/auth/admin-reset-password/`,
    {
      user_id: userId,
      new_password: newPassword
    }
  );
}

  // ==========================================================
  // CHANGE CURRENT LOGGED-IN USER'S PASSWORD
  // ==========================================================

  changePassword(data: {
    old_password: string;
    new_password: string;
  }): Observable<any> {

    return this.http.post<any>(
      this.changePasswordUrl,
      {
        old_password: data.old_password,
        new_password: data.new_password
      }
    );
  }
}