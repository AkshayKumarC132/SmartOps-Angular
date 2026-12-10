import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export type AIProviderName = 'OPENAI' | 'OLLAMA';

export interface AIProviderConfig {
  id: number;
  provider: AIProviderName;
  model_name: string;
  is_active: boolean;
  is_default: boolean;
  base_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface AIProviderPayload {
  provider: AIProviderName;
  model_name: string;
  is_active: boolean;
  is_default: boolean;
  base_url: string | null;
  api_key?: string | null;
}

@Injectable({ providedIn: 'root' })
export class AIProviderService {
  private readonly endpoint = `${environment.apiUrl.replace(/\/+$/, '')}/ai/provider-config/`;

  constructor(private readonly http: HttpClient) {}

  getConfigurations(): Observable<AIProviderConfig[]> {
    return this.http.get<AIProviderConfig[]>(this.endpoint);
  }

  createConfiguration(payload: AIProviderPayload): Observable<AIProviderConfig> {
    return this.http.post<AIProviderConfig>(this.endpoint, payload);
  }

  updateConfiguration(id: number, payload: AIProviderPayload): Observable<AIProviderConfig> {
    return this.http.put<AIProviderConfig>(`${this.endpoint}${id}/`, payload);
  }
}
