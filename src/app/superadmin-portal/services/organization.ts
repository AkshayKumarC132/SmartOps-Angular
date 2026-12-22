
import { environment } from '../../../environments/environment';
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';

export interface Organization {
  id: number;
  name: string;
  slug: string;
  is_active: boolean;
  ai_enabled: boolean;
  user_count: number;
  ticket_count: number;
  team_count: number;
  kb_article_count: number;
}

export interface OrganizationUser {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  role: string;
  is_ai_enabled: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  organization_id: number | null;
}


export interface OrganizationTicket {
  id: number;
  ticket_id: string;
  ticket_name: string;
  description?: string;
  summary?: string | null;
  category?: string;
  priority: string;
  status: string;

  // Match exact backend API field names
  assigned_to_id: number | null;
  team_id: number | null;

  organization_id?: number;
  organization_name?: string | null;
  requester?: string | null;
  created_by_id: number | null;

  assigned_to_username?: string | null;
  team_name?: string | null;
}

export interface TicketStatusOption {
  value: string;
  label: string;
}
export interface OrganizationTicketSummary {
  'Organization ID': number;
  'Organization Name': string;
  'Total Tickets': number;
  'Status Breakdown': Record<string, number>;
}

export interface SuperuserTicketsResponse {
  Message: string;

  status_options: TicketStatusOption[];

  Summary: {
    'Total Organizations': number;
    'Total Tickets': number;
  };

  'Organization Breakdown'?: OrganizationTicketSummary[];

  Data: OrganizationTicket[];
}
export interface OrganizationTicketsResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: OrganizationTicket[];
  status_options: TicketStatusOption[];
  summary: {
    total_tickets: number;
    assigned_tickets: number;
    unassigned_tickets: number;
    open_tickets: number;
  };
}

export interface PaginatedUsersResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: OrganizationUser[];
}

export interface TeamMember {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  role: string;
}

export interface OrganizationTeam {
  id: number;
  team_name: string;
  description: string;
  team_members: number[];
  team_member_details: TeamMember[];
}
export interface PaginatedTeamsResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: OrganizationTeam[];
}
export interface KBCategory {
  value: string;
  label: string;
}
export interface KBArticle {
  id: number;
  organization: number;
  title: string;
  slug: string;
  content: string;
  rendered_content: string;
  summary: string;
  status: 'draft' | 'published' | 'archived';
  category: string;
  created_by: number;
  updated_by: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export interface KBArticleVersion {
  id: number;
  article: number;
  version_number: number;
  title: string;
  content: string;
  summary: string;
  category: string;
  status: string;
  changed_by: number;
  created_at: string;
}

export interface PaginatedKBResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

@Injectable({
  providedIn: 'root'
})
export class OrganizationService {
  private baseUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('access_token');

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }
  getOrganizationTickets(
  organizationId: number,
  page: number = 1,
  pageSize: number = 10
): Observable<OrganizationTicketsResponse> {
  return this.http.get<OrganizationTicketsResponse>(
    `${this.baseUrl}/super_admin_dashboard/organizations/${organizationId}/tickets/?page=${page}&page_size=${pageSize}`,
    { headers: this.getHeaders() }
  );
}

  getOrganizations(): Observable<Organization[]> {
    return this.http.get<Organization[]>(
      `${this.baseUrl}/super_admin_dashboard/organizations/summary/`,
      { headers: this.getHeaders() }
    );
  }

  getUsers(): Observable<OrganizationUser[] | PaginatedUsersResponse> {
    return this.http.get<OrganizationUser[] | PaginatedUsersResponse>(
      `${this.baseUrl}/auth/users/`,
      { headers: this.getHeaders() }
    );
  }

 getAllTickets(): Observable<SuperuserTicketsResponse> {
  return this.http.get<SuperuserTicketsResponse>(
    `${this.baseUrl}/super_admin_dashboard/tickets/`,
    { headers: this.getHeaders() }
  );
}

  getOrganizationTeams(
  organizationId: number,
  page: number = 1,
  pageSize: number = 10
): Observable<PaginatedTeamsResponse> {
  return this.http.get<PaginatedTeamsResponse>(
    `${this.baseUrl}/super_admin_dashboard/organizations/${organizationId}/teams/?page=${page}&page_size=${pageSize}`,
    { headers: this.getHeaders() }
  );
}
  getOrganizationUsers(
  organizationId: number
): Observable<OrganizationUser[]> {
  return this.http.get<OrganizationUser[]>(
    `${this.baseUrl}/super_admin_dashboard/organizations/${organizationId}/users/`,
    { headers: this.getHeaders() }
  );
}
getKBCategories(): Observable<KBCategory[]> {
  return this.http.get<KBCategory[]>(
    `${this.baseUrl}/kb/categories/`,
    { headers: this.getHeaders() }
  );
}

  // Always returns an array, whether API response is paginated or not.
  getKBArticles(organizationId: number): Observable<KBArticle[]> {
    return this.http.get<
      KBArticle[] | PaginatedKBResponse<KBArticle>
    >(
      `${this.baseUrl}/kb/articles/?organization_id=${organizationId}`,
      { headers: this.getHeaders() }
    ).pipe(
      map(response =>
        Array.isArray(response) ? response : response?.results ?? []
      )
    );
  }

  getKBArticle(
      articleId: number,
      organizationId: number
  ): Observable<KBArticle> {
    return this.http.get<KBArticle>(
      `${this.baseUrl}/kb/articles/${articleId}/?organization_id=${organizationId}`,
      { headers: this.getHeaders() }
    );
  }

  // Always returns an array.
  getKBVersions(
    articleId: number,
    organizationId: number
  ): Observable<KBArticleVersion[]> {
    return this.http.get<
      KBArticleVersion[] | PaginatedKBResponse<KBArticleVersion>
    >(
      `${this.baseUrl}/kb/articles/${articleId}/versions/?organization_id=${organizationId}`,
      { headers: this.getHeaders() }
    ).pipe(
      map(response =>
        Array.isArray(response) ? response : response?.results ?? []
      )
    );
  }

  updateOrganization(
    id: number,
    data: {
      name?: string;
      ai_enabled?: boolean;
      is_active?: boolean;
    }
  ): Observable<any> {
    return this.http.patch(
      `${this.baseUrl}/organization/${id}/`,
      data,
      { headers: this.getHeaders() }
    );
  }

  deleteOrganization(id: number): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/organization/${id}/`,
      { headers: this.getHeaders() }
    );
  }
}
