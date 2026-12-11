import { environment } from '../../../environments/environment';

import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

// Organization Interface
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

// User Interface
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

// Ticket Interface
export interface OrganizationTicket {
  id: number;
  ticket_id: string;
  ticket_name: string;
  description: string;
  summary: string | null;
  category: string;
  priority: string;
  status: string;
  assigned_to: number | null;
  team: string | null;
  organization_id: number;
  created_by_id: number | null;
}

// Organization Ticket Summary Interface
export interface OrganizationTicketSummary {
  'Organization ID': number;
  'Organization Name': string;
  'Total Tickets': number;
  'Status Breakdown': Record<string, number>;
}

// Superuser Tickets API Response
export interface SuperuserTicketsResponse {
  Message: string;

  Summary: {
    'Total Organizations': number;
    'Total Tickets': number;
  };

  'Organization Breakdown': OrganizationTicketSummary[];

  Data: OrganizationTicket[];
}

// Paginated Users Response
export interface PaginatedUsersResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: OrganizationUser[];
}

// Team Member Interface
export interface TeamMember {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  role: string;
}

// Organization Team Interface
export interface OrganizationTeam {
  id: number;
  team_name: string;
  description: string;
  team_members: number[];
  team_member_details: TeamMember[];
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
  tags: string[];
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
  tags: string[];
  status: string;
  changed_by: number;
  created_at: string;
}


@Injectable({
  providedIn: 'root'
})
export class OrganizationService {

  private baseUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  // Authorization Headers
  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('access_token');

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }

  // Get All Organizations + Counts (SINGLE API)
  getOrganizations(): Observable<Organization[]> {
    return this.http.get<Organization[]>(
      `${this.baseUrl}/super_admin_dashboard/organizations/summary/`,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Get All Users
  getUsers(): Observable<
    OrganizationUser[] | PaginatedUsersResponse
  > {
    return this.http.get<
      OrganizationUser[] | PaginatedUsersResponse
    >(
      `${this.baseUrl}/auth/users/`,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Get All Organization Tickets
  getAllTickets(): Observable<SuperuserTicketsResponse> {
    return this.http.get<SuperuserTicketsResponse>(
      `${this.baseUrl}/superuser/tickets/`,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Get Teams By Organization
  getOrganizationTeams(
    organizationId: number
  ): Observable<OrganizationTeam[]> {
    return this.http.get<OrganizationTeam[]>(
      `${this.baseUrl}/super_admin_dashboard/organizations/${organizationId}/teams/`,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Get KB Articles By Organization
  getKBArticles(
    organizationId: number
  ): Observable<KBArticle[] | { results: KBArticle[] }> {
    return this.http.get<KBArticle[] | { results: KBArticle[] }>(
      `${this.baseUrl}/kb/articles/?organization_id=${organizationId}`,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Get Single KB Article Details
  getKBArticle(
    articleId: number,
    organizationId: number
  ): Observable<KBArticle> {
    return this.http.get<KBArticle>(
      `${this.baseUrl}/kb/articles/${articleId}/?organization_id=${organizationId}`,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Get KB Article Version History
  getKBVersions(
    articleId: number,
    organizationId: number
  ): Observable<KBArticleVersion[] | { results: KBArticleVersion[] }> {
    return this.http.get<KBArticleVersion[] | { results: KBArticleVersion[] }>(
      `${this.baseUrl}/kb/articles/${articleId}/versions/?organization_id=${organizationId}`,
      {
        headers: this.getHeaders()
      }
    );
  }

  // Update Organization Name and AI Access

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
    {
      headers: this.getHeaders()
    }
  );
}
  // Delete Organization
  deleteOrganization(id: number): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/organization/${id}/`,
      {
        headers: this.getHeaders()
      }
    );
  }
}
