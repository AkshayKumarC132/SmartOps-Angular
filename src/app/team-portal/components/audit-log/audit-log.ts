
import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Router } from '@angular/router';

import { environment } from '../../../../environments/environment';
import { ApiErrorService } from '../../services/api-error.service';

interface AuditActivity {
  id: number;
  ticket: string | number | null;
  ticket_identifier?: string | null;
  performed_by: string | null;
  action: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  description: string;
  result: string | null;
  created_at: string;
}

@Component({
  selector: 'app-audit-log',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './audit-log.html',
  styleUrl: './audit-log.css'
})
export class AuditLog implements OnInit {
  activities: AuditActivity[] = [];
  currentPage = 1;
  pageSize = 10;
  totalActivities = 0;
  totalPages = 1;
  loading = true;
  errorMessage = '';
  refreshing = false;
  searchText = '';

  get filteredActivities(): AuditActivity[] {
    const q = this.searchText.trim().toLowerCase();
    if (!q) return this.activities;
    return this.activities.filter(a => [this.formatDate(a.created_at), this.getTicket(a), this.getActor(a), this.formatEvent(a.action), this.getDetails(a), this.formatResult(a.result)].join(' ').toLowerCase().includes(q));
  }

  clearSearch(): void { this.searchText = ''; }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) return;
    this.currentPage = page;
    this.loadAuditLogs(false);
  }

  previousPage(): void { this.goToPage(this.currentPage - 1); }
  nextPage(): void { this.goToPage(this.currentPage + 1); }

  constructor(
    private http: HttpClient,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private apiErrorService: ApiErrorService
  ) {}

  ngOnInit(): void {
    this.loadAuditLogs();
  }

  // LOAD AUDIT LOGS
  loadAuditLogs(showInitialLoader = true): void {
    // Prevent duplicate requests while a load or refresh is already running.
    if (this.refreshing) {
      return;
    }

    this.refreshing = true;

    if (showInitialLoader) {
      this.loading = true;
    }

    // Clear a previous error when a new request starts.
    this.errorMessage = '';

    const startedAt = performance.now();

    forkJoin({
      tickets: this.http.get<any>(`${environment.apiUrl}/tickets/`).pipe(catchError(() => of([]))),
      activities: this.http.get<any>(`${environment.apiUrl}/tickets-activity/`, {
        params: { page: String(this.currentPage), page_size: String(this.pageSize) }
      })
    }).subscribe({
      next: (response) => {
        const ticketRows = this.toRows(response.tickets, ['tickets', 'Tickets', 'data', 'Data']);
        const allowed = new Set<string>();
        for (const ticket of ticketRows) {
          for (const value of [ticket?.id, ticket?.pk, ticket?.ticket_id, ticket?.ticket_identifier]) {
            if (value !== null && value !== undefined && String(value).trim()) allowed.add(String(value));
          }
        }
        const activityRows = this.toRows(response.activities, ['activities', 'Activities', 'data', 'Data']);
        this.totalActivities = Number(response.activities?.count ?? activityRows.length);
        this.totalPages = Math.max(1, Math.ceil(this.totalActivities / this.pageSize));
        this.currentPage = Number(response.activities?.page ?? this.currentPage);
        this.activities = activityRows.filter((activity: any) => {
          const ticketValue = activity?.ticket;
          const ticketId = ticketValue && typeof ticketValue === 'object'
            ? (ticketValue.id ?? ticketValue.pk ?? ticketValue.ticket_id)
            : ticketValue;
          return (ticketId !== null && ticketId !== undefined && allowed.has(String(ticketId))) ||
            (activity?.ticket_identifier && allowed.has(String(activity.ticket_identifier)));
        });

        this.loading = false;
        this.refreshing = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('[Audit Log] Request failed:', error);

        const duration = Math.round(performance.now() - startedAt);
        console.warn(`[Audit Log] Failed after ${duration} ms`);

        // Keep previously loaded records visible when a refresh fails.
        this.loading = false;
        this.refreshing = false;

        if (error.status === 401) {
          this.errorMessage =
            'Authentication failed. Please login again.';
        } else if (error.status === 403) {
          this.errorMessage =
            'You do not have permission to view the audit log.';
        } else if (error.status === 0) {
          this.errorMessage =
            'Unable to connect to the backend server.';
        } else {
          this.errorMessage =
            this.apiErrorService.getErrorMessage(error) ||
            'Unable to load audit log.';
        }

        this.cdr.detectChanges();
      }
    });
  }

  private toRows(value: any, keys: string[] = []): any[] {
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.results)) return value.results;
    for (const key of keys) {
      if (Array.isArray(value?.[key])) return value[key];
      if (Array.isArray(value?.[key]?.results)) return value[key].results;
    }
    return [];
  }

  // NORMALIZE EVENT ACTION
  private normalizeAction(action: string | null | undefined): string {
    return String(action || '')
      .replace(/[()'",]/g, '')
      .trim()
      .toUpperCase();
  }

  // EVENT NAME
  formatEvent(action: string): string {
    const cleanAction = this.normalizeAction(action);

    if (!cleanAction) {
      return 'Activity';
    }

    switch (cleanAction) {
      case 'CREATED':
        return 'Created';

      case 'ASSIGNED':
        return 'Assignment';

      case 'STATUS_CHANGED':
        return 'Status Change';

      case 'ATTACHMENT_ADDED':
        return 'Attachment Added';

      case 'ATTACHMENT_DELETED':
        return 'Attachment Deleted';

      case 'TAG_ADDED':
        return 'Tag Added';

      case 'TAG_REMOVED':
        return 'Tag Removed';

      case 'DELETED':
        return 'Deleted';

      case 'ACCESS_DENIED':
        return 'Access Denied';

      case 'KB_GENERATED':
        return 'Kb Generated';

      case 'COMMENT_ADDED':
        return 'Comment Added';

      case 'UPDATED':
        return 'Updated';

      default:
        return cleanAction
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/\b\w/g, char => char.toUpperCase());
    }
  }

  // EVENT CSS CLASS
  getEventClass(action: string): string {
    switch (this.normalizeAction(action)) {
      case 'STATUS_CHANGED':
        return 'event-status';

      case 'ATTACHMENT_ADDED':
      case 'ATTACHMENT_DELETED':
        return 'event-attachment';

      case 'ASSIGNED':
        return 'event-assignment';

      case 'CREATED':
        return 'event-created';

      case 'KB_GENERATED':
        return 'event-kb';

      case 'COMMENT_ADDED':
        return 'event-comment';

      case 'DELETED':
        return 'event-deleted';

      case 'ACCESS_DENIED':
        return 'event-denied';

      default:
        return 'event-default';
    }
  }

  // DISPLAY TICKET IDENTIFIER
  getTicket(activity: AuditActivity): string {
    const ticket = activity.ticket_identifier || activity.ticket;

    return ticket !== null &&
      ticket !== undefined &&
      String(ticket).trim() !== ''
      ? String(ticket)
      : '-';
  }

  // EXTRACT NUMERIC TICKET ID FOR ROUTING
  getTicketId(activity: AuditActivity): number | null {
    const ticket = activity.ticket;

    if (typeof ticket === 'number') {
      return Number.isSafeInteger(ticket) && ticket > 0
        ? ticket
        : null;
    }

    if (typeof ticket !== 'string' || !ticket.trim()) {
      return null;
    }

    const match = ticket.trim().match(/(\d+)$/);

    if (!match) {
      return null;
    }

    const ticketId = Number(match[1]);

    return Number.isSafeInteger(ticketId) && ticketId > 0
      ? ticketId
      : null;
  }

  // OPEN TICKET USING ANGULAR ROUTER
  openTicket(activity: AuditActivity): void {
    const ticketId = this.getTicketId(activity);

    if (ticketId === null) {
      // console.warn(
      //   'Cannot navigate: invalid ticket identifier.',
      //   activity.ticket
      // );
      return;
    }

    void this.router.navigate(['/ticket', ticketId]);
  }

  // ACTOR
  getActor(activity: AuditActivity): string {
    return activity.performed_by?.trim() || 'System';
  }

  // ACTOR INITIAL
  getActorInitial(activity: AuditActivity): string {
    const actor = this.getActor(activity).trim();

    return actor ? actor.charAt(0).toUpperCase() : '?';
  }

  // DETAILED AUDIT INFORMATION
  getDetails(activity: AuditActivity): string {
    const details: string[] = [];
    const field = activity.field?.trim();
    const oldValue = activity.old_value?.trim();
    const newValue = activity.new_value?.trim();
    const description = activity.description?.trim();

    if (field) {
      details.push(`Field: ${field}`);
    }

    if (oldValue || newValue) {
      details.push(`${oldValue || '—'} → ${newValue || '—'}`);
    }

    if (description) {
      details.push(description);
    }

    return details.length > 0 ? details.join(' | ') : '—';
  }

  // RESULT CSS CLASS
  getResultClass(result: string | null | undefined): string {
    const status = String(result || '').trim().toUpperCase();

    switch (status) {
      case 'SUCCESS':
        return 'result-success';
      case 'DENIED':
      case 'ACCESS_DENIED':
        return 'result-denied';
      case 'FAILED':
      case 'ERROR':
        return 'result-failed';
      default:
        return 'result-default';
    }
  }

  // FORMAT RESULT LABEL
  formatResult(result: string | null | undefined): string {
    const status = String(result || '').trim().toUpperCase();

    if (!status) {
      return 'Unknown';
    }

    switch (status) {
      case 'SUCCESS':
        return 'Success';
      case 'DENIED':
      case 'ACCESS_DENIED':
        return 'Denied';
      case 'FAILED':
        return 'Failed';
      case 'ERROR':
        return 'Error';
      default:
        return status
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/\b\w/g, char => char.toUpperCase());
    }
  }

  // DATE FORMATTING
  formatDate(date: string): string {
    if (!date) {
      return '-';
    }

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return '-';
    }

    return parsedDate.toLocaleString('en-US', {
      month: 'numeric',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  // REFRESH WITHOUT HIDING THE CURRENT TABLE
  refresh(): void {
    if (this.loading || this.refreshing) {
      return;
    }

    // loadAuditLogs() sets refreshing itself; do not set it before this call.
    this.loadAuditLogs(false);
  }
}
