
import { environment } from '../../../environments/environment';
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, throwError, map } from 'rxjs';

export interface Ticket {
  id: number;
  ticket_id: string;
  ticket_name: string;
  status: string;
  priority: string;
  created_at: string;
  organization_name: string | null;
  requester: string | null;
}

interface SuperAdminTicketsResponse {
  Message: string;
  status_options: {
    value: string;
    label: string;
  }[];
  Summary: {
    'Total Organizations': number;
    'Total Tickets': number;
  };
  Data: Ticket[];
}

@Injectable({ providedIn: 'root' })
export class TicketService {
  private readonly apiBaseUrl = environment.apiUrl;

  constructor(private readonly http: HttpClient) {}

  getTickets(): Observable<Ticket[]> {
    return this.fetchTickets(`${this.apiBaseUrl}/tickets/`);
  }

  getSuperAdminTickets(): Observable<Ticket[]> {
    const token = localStorage.getItem('access_token');

    if (!token) {
      return throwError(
        () => new Error('Please log in again to view tickets.')
      );
    }

    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    return this.http.get<SuperAdminTicketsResponse>(
      `${this.apiBaseUrl}/super_admin_dashboard/tickets/`,
      { headers }
    ).pipe(
      map(response => response?.Data ?? [])
    );
  }

  private fetchTickets(url: string): Observable<Ticket[]> {
    const token = localStorage.getItem('access_token');

    if (!token) {
      return throwError(
        () => new Error('Please log in again to view tickets.')
      );
    }

    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    return this.http.get<Ticket[]>(url, { headers });
  }
}
