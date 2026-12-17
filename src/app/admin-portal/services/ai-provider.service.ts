import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface PlatformAIProvider {
  id: number; provider: string; model_name: string; is_active: boolean;
  is_platform_default: boolean; is_platform_wide: boolean; base_url?: string | null;
  created_at?: string; updated_at?: string;
}

export interface AvailableAIProvider {
  id: number;
  provider: string;
  model_name: string;
  is_platform_default: boolean;
  is_active?: boolean;
  is_platform_wide?: boolean;
  organization_id?: number | null;
}

export type ProviderRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AIProviderRequest {
  id: number;
  organization: number;
  organization_name: string;
  requested_provider: string;
  requested_model: string;
  reason: string;
  status: ProviderRequestStatus;
  configuration_status?: 'NOT_REQUESTED' | 'REQUESTED' | 'CONFIGURED' | string;
  requested_by: number | null;
  requested_by_username: string | null;
  reviewed_by: number | null;
  reviewed_by_username: string | null;
  reviewed_at: string | null;
  superuser_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AvailableProvidersResponse {
  available_providers: AvailableAIProvider[];
  platform_wide_providers?: AvailableAIProvider[];
  organization_providers?: AvailableAIProvider[];
  provider_requests: AIProviderRequest[];
}

export interface OrganizationProviderSelection {
  id: number;
  provider_config: number;
  provider: string;
  model_name: string;
  created_at: string;
  updated_at: string;
}

export interface OrganizationProviderState {
  selection: OrganizationProviderSelection | null;
  effective_provider: AvailableAIProvider | null;
  uses_platform_default: boolean;
  effective_provider_available: boolean;
  // Matches OrganizationAIProviderSelectionView response.
  fallback_status: string;
  Message?: string;
}

@Injectable({ providedIn: 'root' })
export class AIProviderService {
  private readonly api = environment.apiUrl.replace(/\/+$/, '');
  private readonly platformConfigEndpoint = `${this.api}/ai/provider-config/`;
  private readonly reviewEndpoint = `${this.api}/ai/provider-request-review/`;
  private readonly availableEndpoint = `${this.api}/ai/org-available-providers/`;
  private readonly requestEndpoint = `${this.api}/ai/request-provider/`;
  private readonly selectionEndpoint = `${this.api}/organization/ai-provider/`;

  constructor(private readonly http: HttpClient) {}

  getPlatformProviders(): Observable<PlatformAIProvider[]> {
    return this.http.get<PlatformAIProvider[]>(this.platformConfigEndpoint);
  }

  createPlatformProvider(payload: Partial<PlatformAIProvider> & { api_key?: string }): Observable<PlatformAIProvider> {
    return this.http.post<PlatformAIProvider>(this.platformConfigEndpoint, payload);
  }

  updatePlatformProvider(id: number, payload: Partial<PlatformAIProvider> & { api_key?: string }): Observable<PlatformAIProvider> {
    return this.http.patch<PlatformAIProvider>(`${this.platformConfigEndpoint}${id}/`, payload);
  }

  deletePlatformProvider(id: number): Observable<{ Message: string }> {
    return this.http.delete<{ Message: string }>(`${this.platformConfigEndpoint}${id}/`);
  }

  reviewProviderRequest(id: number, status: 'APPROVED' | 'REJECTED', superuser_notes: string): Observable<AIProviderRequest> {
    return this.http.patch<AIProviderRequest>(`${this.reviewEndpoint}${id}/`, { status, superuser_notes });
  }

  getAvailableProviders(): Observable<AvailableProvidersResponse> {
    return this.http.get<AvailableProvidersResponse>(this.availableEndpoint);
  }

  getOrganizationSelection(): Observable<OrganizationProviderState> {
    return this.http.get<OrganizationProviderState>(this.selectionEndpoint);
  }

  selectOrganizationProvider(providerConfigId: number): Observable<{
    Message: string;
    selection: OrganizationProviderSelection;
    uses_platform_default: boolean;
  }> {
    return this.http.post<any>(this.selectionEndpoint, {
      provider_config: providerConfigId
    });
  }

  requestProviderConfiguration(id: number): Observable<any> {
    return this.http.post(`${this.api}/ai/provider-requests/${id}/request-configuration/`, {});
  }

  getProviderRequests(): Observable<AIProviderRequest[]> {
    return this.http.get<AIProviderRequest[]>(this.requestEndpoint);
  }

  getAllProviderRequests(): Observable<AIProviderRequest[]> {
    return this.http.get<AIProviderRequest[]>(`${this.api}/ai/manage-provider-requests/`);
  }

  configureApprovedRequest(id: number, payload: { api_key?: string; base_url?: string; is_active?: boolean }): Observable<any> {
    return this.http.post(`${this.api}/ai/manage-provider-requests/${id}/configure/`, payload);
  }

  submitProviderRequest(payload: {
    requested_provider: string;
    requested_model: string;
    reason: string;
  }): Observable<AIProviderRequest> {
    return this.http.post<AIProviderRequest>(this.requestEndpoint, payload);
  }
}
