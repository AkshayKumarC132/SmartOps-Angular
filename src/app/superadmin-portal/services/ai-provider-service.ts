
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';

export type ProviderRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED';

export type ProviderConfigurationStatus =
  | 'NOT_REQUESTED'
  | 'REQUESTED'
  | 'CONFIGURED';

export interface AIProviderRequest {
  id: number;

  organization: number;
  organization_name: string;

  requested_provider: string;
  requested_model: string;
  reason: string;

  status: ProviderRequestStatus;

  requested_by: number;
  requested_by_username: string;

  reviewed_by: number | null;
  reviewed_by_username: string | null;
  reviewed_at: string | null;

  superuser_notes: string | null;

  configuration_status: ProviderConfigurationStatus;
  configuration_requested_by: number | null;
  configuration_requested_by_username: string | null;
  configuration_requested_at: string | null;

  configured_by: number | null;
  configured_by_username: string | null;
  configured_at: string | null;

  created_at: string;
  updated_at: string;
}

export interface ReviewProviderRequest {
  status: 'APPROVED' | 'REJECTED';
  superuser_notes: string;
}

export interface ConfigureProviderRequest {
  api_key?: string;
  base_url?: string;
  is_active: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class AIProviderService {

  private readonly apiUrl = `${environment.apiUrl}/ai`;

  constructor(
    private readonly http: HttpClient
  ) {}

  // Get all AI provider requests for Super Admin
  getProviderRequests(): Observable<AIProviderRequest[]> {

    return this.http.get<AIProviderRequest[]>(
      `${this.apiUrl}/manage-provider-requests/`,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Approve or reject a provider request
  reviewProviderRequest(
    requestId: number,
    data: ReviewProviderRequest
  ): Observable<AIProviderRequest> {

    return this.http.patch<AIProviderRequest>(
      `${this.apiUrl}/provider-request-review/${requestId}/`,
      data,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Configure an approved provider request
  configureProviderRequest(
    requestId: number,
    data: ConfigureProviderRequest
  ): Observable<any> {

    return this.http.post(
      `${this.apiUrl}/manage-provider-requests/${requestId}/configure/`,
      data,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Authentication headers
  private getHeaders(): HttpHeaders {

    const token = localStorage.getItem('access_token');

    if (!token) {
      console.error(
        'Access token not found. Please login again.'
      );

      return new HttpHeaders();
    }

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }
}
