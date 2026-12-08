
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface TeamMemberDashboardOverview {
  [key: string]: unknown;
}

@Injectable({ providedIn: 'root' })
export class TeamMemberDashboardService {
  private readonly baseUrl =
    environment.apiUrl.replace(/\/+$/, '');

  private readonly overviewUrl =
    `${this.baseUrl}/teammember_dashboard/overview/`;

  private readonly teamsUrl =
    `${this.baseUrl}/teams/`;

  constructor(private readonly http: HttpClient) {}

  getOverview(): Observable<any> {
    return this.http.get<TeamMemberDashboardOverview>(
      this.overviewUrl
    );
  }

  getTeams(): Observable<any> {
    return this.http.get<any>(this.teamsUrl);
  }
}
