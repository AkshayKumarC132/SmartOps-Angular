import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class IntegrationService {

  private readonly apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  getDeliveryHistory(
    page = 1,
    pageSize = 10,
    filter = 'ALL',
    organizationId?: number | string | null
  ): Observable<any> {
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize)
    });

    if (filter === 'EMAIL' || filter === 'WEBHOOK') {
      params.set('channel', filter);
    } else if (['SUCCESS', 'PENDING', 'PROCESSING', 'FAILED'].includes(filter)) {
      params.set('status', filter);
    }

    if (organizationId !== null && organizationId !== undefined && organizationId !== '') {
      params.set('organization_id', String(organizationId));
    }

    return this.http.get<any>(
      `${this.apiUrl}/delivery-history/?${params.toString()}`
    );
  }


  getOrganizations(): Observable<any> {
    return this.http.get<any>(
      `${this.apiUrl}/super_admin_dashboard/organizations/summary/`
    );
  }

  // ================================
  // EMAIL ENDPOINTS
  // ================================

  getEmailEndpoints(): Observable<any> {
    return this.http.get<any>(
      `${this.apiUrl}/email-endpoints/`
    );
  }

  createEmailEndpoint(data: any): Observable<any> {
    return this.http.post<any>(
      `${this.apiUrl}/email-endpoints/`,
      data
    );
  }

  updateEmailEndpoint(
    id: number,
    data: any
  ): Observable<any> {
    return this.http.patch<any>(
      `${this.apiUrl}/email-endpoints/${id}/`,
      data
    );
  }

  deleteEmailEndpoint(id: number): Observable<any> {
    return this.http.delete<any>(
      `${this.apiUrl}/email-endpoints/${id}/`
    );
  }

  // ================================
  // EMAIL DELIVERIES
  // ================================

  getEmailDeliveries(page = 1, pageSize = 10): Observable<any> {
    return this.http.get<any>(
      `${this.apiUrl}/email-deliveries/?page=${page}&page_size=${pageSize}`
    );
  }

  retryEmailDelivery(id: number): Observable<any> {
    const retryUrl = `${this.apiUrl}/email-deliveries/${id}/retry/`;
    return this.http.post<any>(retryUrl, {});
  }

  // ================================
  // WEBHOOK ENDPOINTS
  // ================================

  getWebhookEndpoints(): Observable<any> {
    return this.http.get<any>(
      `${this.apiUrl}/webhook-endpoints/`
    );
  }

  createWebhookEndpoint(data: any): Observable<any> {
    return this.http.post<any>(
      `${this.apiUrl}/webhook-endpoints/`,
      data
    );
  }

  updateWebhookEndpoint(
    id: number,
    data: any
  ): Observable<any> {
    return this.http.patch<any>(
      `${this.apiUrl}/webhook-endpoints/${id}/`,
      data
    );
  }

  deleteWebhookEndpoint(id: number): Observable<any> {
    return this.http.delete<any>(
      `${this.apiUrl}/webhook-endpoints/${id}/`
    );
  }

  // ================================
  // WEBHOOK DELIVERIES
  // ================================

  getWebhookDeliveries(page = 1, pageSize = 10): Observable<any> {
    return this.http.get<any>(
      `${this.apiUrl}/webhook-deliveries/?page=${page}&page_size=${pageSize}`
    );
  }

  retryWebhookDelivery(id: number): Observable<any> {
    const retryUrl = `${this.apiUrl}/webhook-deliveries/${id}/retry/`;
    return this.http.post<any>(retryUrl, {});
  }

}