import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { HttpParams } from '@angular/common/http';

import { environment } from '../../../environments/environment';
import { Ticket } from '../models/tickets.model';

@Injectable({
  providedIn: 'root'
})
export class TicketService {

  private readonly apiUrl =
    environment.apiUrl.replace(/\/+$/, '');

  private readonly ticketsUrl =
    `${this.apiUrl}/tickets/`;

  constructor(
    private readonly http: HttpClient
  ) {}

  // ----------------------------------------------------------
  // Get Requester's tickets
  // Backend must return only tickets created by this user.
  // ----------------------------------------------------------

  getTickets(page = 1, pageSize = 10, filters: { search?: string; status?: string; priority?: string; category?: string; team?: string; assigned_to?: string; ordering?: string } = {}): Observable<any> {
    let params = new HttpParams()
      .set('page', String(page))
      .set('page_size', String(pageSize));
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value).trim() !== '' && String(value).toLowerCase() !== 'all') {
        params = params.set(key, String(value).trim());
      }
    });
    return this.http.get<any>(this.ticketsUrl, { params });
  }

  // ----------------------------------------------------------
  // Get one of Requester's tickets
  // ----------------------------------------------------------

  getTicket(ticketId: number): Observable<Ticket> {
    return this.http.get<Ticket>(
      `${this.apiUrl}/ticket_detail/${ticketId}/`
    );
  }

  // ----------------------------------------------------------
  // Update own ticket
  // Backend must enforce ownership and status restrictions.
  // ----------------------------------------------------------

  updateTicket(
    ticketId: number,
    data: any
  ): Observable<any> {
    return this.http.put(
      `${this.apiUrl}/ticket_detail/${ticketId}/`,
      data
    );
  }

  // ----------------------------------------------------------
  // Create Requester ticket
  // ----------------------------------------------------------

  createTicket(
    data: any
  ): Observable<Ticket> {
    return this.http.post<Ticket>(
      this.ticketsUrl,
      data
    );
  }

  // ----------------------------------------------------------
  // Get teams for ticket assignment/display
  // ----------------------------------------------------------

  getTeams(): Observable<any[]> {
    return this.http.get<any[]>(
      `${this.apiUrl}/teams/`
    );
  }

  // ----------------------------------------------------------
  // Tags
  // ----------------------------------------------------------

  getTags(): Observable<any[]> {
    return this.http.get<any[]>(
      `${this.apiUrl}/tags/`
    );
  }

  addTicketTags(
    ticketId: number,
    tagNames: string[]
  ): Observable<any> {
    return this.http.post(
      `${this.apiUrl}/ticket_detail/${ticketId}/add_tags/`,
      {
        tag_name: tagNames
      }
    );
  }

  removeTicketTag(
    ticketId: number,
    tagName: string
  ): Observable<any> {
    return this.http.delete(
      `${this.apiUrl}/ticket_detail/${ticketId}/remove_tags/${encodeURIComponent(tagName)}/`
    );
  }

  // ----------------------------------------------------------
  // Upload attachments to own ticket
  // ----------------------------------------------------------

  uploadTicketAttachments(
    ticketId: number,
    files: File[]
  ): Observable<any> {
    const formData = new FormData();

    files.forEach((file) => {
      formData.append(
        'file',
        file,
        file.name
      );
    });

    return this.http.post(
      `${this.apiUrl}/ticket_detail/${ticketId}/attachments/`,
      formData
    );
  }

  // ----------------------------------------------------------
  // Attachment preview
  // ----------------------------------------------------------

  getAttachmentPreview(
    url: string
  ): Observable<Blob> {
    return this.http.get(
      url,
      {
        responseType: 'blob'
      }
    );
  }

  // ----------------------------------------------------------
  // Ticket activities
  // ----------------------------------------------------------

  getAuditActivities(): Observable<any[]> {
    return this.http.get<any[]>(
      `${this.apiUrl}/tickets-activity/`
    );
  }

  getTicketComments(
    ticketId: number
  ): Observable<any> {
    return this.http.get(
      `${this.apiUrl}/ticket-activity/${ticketId}/activities/`
    );
  }

  addTicketComment(
    ticketId: number,
    comment: string
  ): Observable<any> {
    return this.http.post(
      `${this.apiUrl}/tickets/${ticketId}/comments/`,
      {
        comment
      }
    );
  }
}