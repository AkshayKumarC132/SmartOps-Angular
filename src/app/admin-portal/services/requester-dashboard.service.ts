import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface RequesterDashboardOverview {
  generated_at: string;
  tickets: {
    total: number;
    open: number;
    assigned: number;
    in_progress: number;
    resolved: number;
    closed: number;
    critical: number;
    status_breakdown: Array<{ status: string; count: number }>;
  };
  knowledge_base: { published: number };
  kb_articles: Array<{
    id: number;
    title: string;
    slug: string;
    summary?: string;
    category?: string;
    tags?: string[] | string;
    status?: string;
    updated_at?: string;
  }>;
  recent_tickets: any[];
  recent_activities: any[];
}

@Injectable({ providedIn: 'root' })
export class RequesterDashboardService {
  private readonly baseUrl = environment.apiUrl.replace(/\/+$/, '');
  private readonly overviewUrl =
    `${this.baseUrl}/req_dashboard/overview/`;

  constructor(private readonly http: HttpClient) {}

  getOverview(): Observable<RequesterDashboardOverview> {
    return this.http.get<RequesterDashboardOverview>(this.overviewUrl);
  }
}
