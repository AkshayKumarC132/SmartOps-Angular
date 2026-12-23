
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

  private apiUrl = `${environment.apiUrl}/tickets/`;

  constructor(private http: HttpClient) {}

  // ==============================
  // GET ALL TICKETS
  // ==============================

  getTickets(page = 1, pageSize = 10, filters: { search?: string; status?: string; priority?: string; category?: string; team?: string; assigned_to?: string; ordering?: string } = {}): Observable<any> {
    let params = new HttpParams()
      .set('page', String(page))
      .set('page_size', String(pageSize));
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value).trim() !== '' && String(value).toLowerCase() !== 'all') {
        params = params.set(key, String(value).trim());
      }
    });
    return this.http.get<any>(this.apiUrl, { params });
  }

  // ==============================
  // GET SINGLE TICKET
  // ==============================

  getTicket(ticketId: number): Observable<Ticket> {
    return this.http.get<Ticket>(
      `${environment.apiUrl}/ticket_detail/${ticketId}/`
    );
  }

  assignTicketToMe(ticketId: number): Observable<any> {
    return this.http.post(
      `${environment.apiUrl}/ticket/${ticketId}/assign-to-me/`,
      {}
    );
  }

  // ==============================
  // UPDATE TICKET
  // ==============================

  updateTicket(
    ticketId: number,
    data: any
  ): Observable<any> {

    return this.http.put(
      `${environment.apiUrl}/ticket_detail/${ticketId}/`,
      data
    );
  }

  // ==============================
  // DELETE TICKET
  // ==============================

  deleteTicket(ticketId: number): Observable<any> {
    return this.http.delete(
      `${environment.apiUrl}/ticket_detail/${ticketId}/`
    );
  }

  // ==============================
  // GET TEAMS
  // ==============================

  getTeams(): Observable<any[]> {
    return this.http.get<any[]>(
      `${environment.apiUrl}/teams/`
    );
  }

  // ==============================
  // TAGS: READ / ADD / REMOVE ON TICKET
  // ==============================

  getTags(): Observable<any[]> {
    return this.http.get<any[]>(
      `${environment.apiUrl}/tags/`
    );
  }

  addTicketTags(
    ticketId: number,
    tagNames: string[]
  ): Observable<any> {
    return this.http.post(
      `${environment.apiUrl}/ticket_detail/${ticketId}/add_tags/`,
      { tag_name: tagNames }
    );
  }

  removeTicketTag(
    ticketId: number,
    tagName: string
  ): Observable<any> {
    return this.http.delete(
      `${environment.apiUrl}/ticket_detail/${ticketId}/remove_tags/${encodeURIComponent(tagName)}/`
    );
  }

  // ==============================
  // ATTACHMENTS: UPLOAD / DELETE
  // ==============================

  uploadTicketAttachments(
    ticketId: number,
    files: File[]
  ): Observable<any> {

    const formData = new FormData();

    files.forEach(
      file => formData.append('file', file, file.name)
    );

    return this.http.post(
      `${environment.apiUrl}/ticket_detail/${ticketId}/attachments/`,
      formData
    );
  }

  deleteTicketAttachment(
    ticketId: number,
    attachmentId: number
  ): Observable<any> {
    return this.http.delete(
      `${environment.apiUrl}/ticket_detail/${ticketId}/attachments/${attachmentId}/`
    );
  }

  // ==============================
  // DOWNLOAD ATTACHMENT FOR PREVIEW
  // ==============================

  getAttachmentPreview(url: string): Observable<Blob> {
    return this.http.get(url, {
      responseType: 'blob'
    });
  }

  // ==============================
  // CREATE TEAM
  // ==============================

  createTeam(data: any): Observable<any> {
    return this.http.post(
      `${environment.apiUrl}/teams/`,
      data
    );
  }

  // ==============================
  // UPDATE TEAM
  // ==============================

  updateTeam(
    id: number,
    data: any
  ): Observable<any> {

    return this.http.put(
      `${environment.apiUrl}/team_detail/${id}/`,
      data
    );
  }

  // ==============================
  // DELETE TEAM
  // ==============================

  deleteTeam(id: number): Observable<any> {
    return this.http.delete(
      `${environment.apiUrl}/team_detail/${id}/`
    );
  }

  // ==============================
  // CREATE TICKET
  // ==============================

  createTicket(
    data: any
  ): Observable<Ticket> {

    return this.http.post<Ticket>(
      this.apiUrl,
      data
    );
  }

  // ==============================
  // AUDIT LOG / TICKET ACTIVITY
  // ==============================

  getAuditActivities(): Observable<any[]> {

    return this.http.get<any[]>(
      `${environment.apiUrl}/tickets-activity/`
    );
  }

  // ==============================
  // TICKET COMMENTS
  // ==============================

  getTicketComments(ticketId: number): Observable<any> {
    return this.http.get(
      `${environment.apiUrl}/ticket-activity/${ticketId}/activities/`
    );
  }

  addTicketComment(ticketId: number, comment: string): Observable<any> {
    return this.http.post(
      `${environment.apiUrl}/tickets/${ticketId}/comments/`,
      { comment }
    );
  }

}
