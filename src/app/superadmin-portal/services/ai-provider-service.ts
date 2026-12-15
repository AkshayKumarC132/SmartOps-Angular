
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';

export type ProviderRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED';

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
  created_at: string;
  updated_at: string;
}

export interface ReviewProviderRequest {
  status: 'APPROVED' | 'REJECTED';
  superuser_notes: string;
}

@Injectable({
  providedIn: 'root'
})
export class AIProviderService {

  private readonly apiUrl = `${environment.apiUrl}/ai`;

  constructor(private readonly http: HttpClient) {}

  // Get all AI provider requests
  getProviderRequests(): Observable<AIProviderRequest[]> {
    return this.http.get<AIProviderRequest[]>(
      `${this.apiUrl}/request-provider/`,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Approve or reject provider request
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

  // Get authentication headers
  private getHeaders(): HttpHeaders {

    const token = localStorage.getItem('access_token');

    if (!token) {
      console.error('Access token not found. Please login again.');
      return new HttpHeaders();
    }

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }
}
