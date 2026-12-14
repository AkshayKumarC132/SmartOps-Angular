import { environment } from '../../../environments/environment';

import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, catchError, exhaustMap, finalize, interval, of, switchMap, tap } from 'rxjs';
import { AlertService } from '../services/alert.service';

interface TicketEvent {
  id: number;
  performed_by: string | null;
  action: string;
  description: string | null;
  created_at: string;
}

interface TicketAttachment {
  id: number;
  ticket: string;
  file: string;
  original_filename: string;
  uploaded_by: string | null;
  created_at: string;
}

interface TicketDetails {
  id?: number;
  ticket_id: string;
  ticket_name: string;
  description: string | null;
  status: string;
  priority: string;
  category: string | null;
  created_at: string | null;
  updated_at: string | null;
  sla_resolution_due_date: string | null;
  requester: string | null;
  organization_name: string | null;
  team: string | number | null;
  comments: TicketEvent[];
  files: TicketAttachment[];
  ai_results: unknown[];
  activity: TicketEvent[];
}

type DetailTab = 'comments' | 'files' | 'ai' | 'activity';

@Component({
  selector: 'app-ticket-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],

  template: `
    <main class="detail-page">

      <a class="back-link" routerLink="/super-admin/tickets">
        <span>←</span>
        Back to All Tickets
      </a>

      <p *ngIf="loading" class="loading-text">Loading ticket...</p>
      <p *ngIf="error" class="error-message">{{ error }}</p>

      <div *ngIf="ticket as item" class="detail-grid">

        <div class="detail-main">

          <section class="ticket-card">
            <h1>{{ item.ticket_name }}</h1>

            <div class="badges">
              <span class="status-badge">
                {{ item.status | uppercase }}
              </span>

              <span class="priority-badge">
                {{ item.priority | uppercase }}
              </span>
            </div>

            <p class="description">
              {{ item.description || 'No description provided.' }}
            </p>
          </section>

          <div class="detail-tabs" role="group"
               aria-label="Ticket information">

            <button type="button"
              [class.active]="activeTab === 'comments'"
              (click)="activeTab = 'comments'">
              Comments ({{ item.comments.length }})
            </button>

            <button type="button"
              [class.active]="activeTab === 'files'"
              (click)="activeTab = 'files'">
              Files ({{ item.files.length }})
            </button>

            <button type="button"
              [class.active]="activeTab === 'ai'"
              (click)="activeTab = 'ai'">
              AI ({{ item.ai_results.length }})
            </button>

            <button type="button"
              [class.active]="activeTab === 'activity'"
              (click)="activeTab = 'activity'">
              Activity ({{ item.activity.length }})
            </button>

          </div>

          <!-- COMMENTS -->
          <section *ngIf="activeTab === 'comments'"
                   class="content-section">

            <p *ngIf="!item.comments.length" class="empty-state">
              No comments yet.
            </p>

            <article *ngFor="let comment of item.comments"
                     class="event-card">

              <div class="event-heading">
                <strong>
                  {{ comment.performed_by || 'Unknown author' }}
                </strong>

                <time>{{ comment.created_at | date:'medium' }}</time>
              </div>

              <p>{{ comment.description }}</p>
            </article>

            <form class="comment-form" (ngSubmit)="postComment()">

              <textarea
                name="comment"
                [(ngModel)]="commentText"
                placeholder="Add a comment..."
                rows="3"
                required
                [disabled]="postingComment">
              </textarea>

              <p *ngIf="commentError" class="error-message">
                {{ commentError }}
              </p>

              <button type="submit"
                [disabled]="postingComment || !commentText.trim()">
                {{ postingComment ? 'Posting...' : 'Post Comment' }}
              </button>

            </form>
          </section>

          <!-- FILES -->
          <section *ngIf="activeTab === 'files'"
                   class="files-section">

            <div class="file-list">

              <article *ngFor="let file of item.files"
                       class="file-item">

                <div class="file-icon">
                  <span>📄</span>
                </div>

                <div class="file-info">
                  <strong>{{ file.original_filename }}</strong>

                  <p>
                    Uploaded by {{ file.uploaded_by || 'Unknown user' }}
                    · {{ file.created_at | date:'short' }}
                  </p>
                </div>

                <a *ngIf="file.file"
                   [href]="file.file"
                   target="_blank"
                   rel="noopener noreferrer"
                   class="download-link">
                  Download
                </a>

              </article>

            </div>

            <p *ngIf="!item.files.length" class="empty-state">
              No files attached.
            </p>

            <div class="upload-area">

              <input
                id="ticketFiles"
                class="file-input"
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.txt"
                (change)="onFilesSelected($event)"
                [disabled]="uploadingFiles">

              <label for="ticketFiles" class="attach-file-button">
                Attach File
              </label>

              <ul *ngIf="selectedFiles.length" class="selected-files">
                <li *ngFor="let file of selectedFiles">
                  {{ file.name }}
                </li>
              </ul>

              <p *ngIf="fileError" class="error-message">
                {{ fileError }}
              </p>

              <button *ngIf="selectedFiles.length"
                type="button"
                class="upload-button"
                (click)="uploadAttachments()"
                [disabled]="uploadingFiles">
                {{ uploadingFiles ? 'Uploading...' : 'Upload Files' }}
              </button>

            </div>
          </section>

          <!-- DYNAMIC AI RESULTS -->
          <section *ngIf="activeTab === 'ai'"
                   class="content-section ai-section">

            <ng-container *ngIf="item.ai_results?.length; else noAiResults">

              <article
                *ngFor="let ai of item.ai_results; let i = index"
                class="ai-result-card">

                <div class="ai-result-heading">
                  <h3>AI Result {{ i + 1 }}</h3>

                  <span class="ai-status"
                    [attr.data-status]="aiRecord(ai).processing_status">
                    {{ aiRecord(ai).processing_status || 'Status unavailable' }}
                  </span>
                </div>

                <!-- AI SUMMARY -->
                <div class="ai-info-block"
                  *ngIf="aiRecord(aiRecord(ai).result).summary as summary">

                  <h4>AI Summary</h4>
                  <p>{{ summary }}</p>
                </div>

                <!-- SUGGESTED TAGS -->
                <div class="ai-info-block"
                  *ngIf="aiRecord(aiRecord(ai).result).suggested_tags as tags">

                  <h4>Suggested Tags</h4>

                  <div class="ai-tags">
                    <span *ngFor="let tag of asArray(tags)">
                      {{ tag }}
                    </span>
                  </div>
                </div>

                <!-- GENERATION DETAILS -->
                <ng-container
                  *ngIf="aiRecord(aiRecord(ai).metadata).generation as generation">

                  <div class="ai-info-block">
                    <h4>Generation Details</h4>

                    <div class="ai-details-grid">

                      <div>
                        <small>Provider</small>
                        <strong>
                          {{ aiRecord(generation).provider || '—' }}
                        </strong>
                      </div>

                      <div>
                        <small>Model</small>
                        <strong>
                          {{ aiRecord(generation).model_name || '—' }}
                        </strong>
                      </div>

                      <div>
                        <small>Status</small>
                        <strong>
                          {{ aiRecord(generation).status || '—' }}
                        </strong>
                      </div>

                      <div>
                        <small>Duration</small>
                        <strong>
                          {{ aiRecord(generation).duration_seconds != null
                            ? (aiRecord(generation).duration_seconds + ' seconds')
                            : '—' }}
                        </strong>
                      </div>

                    </div>
                  </div>
                </ng-container>

                <!-- EVALUATION DETAILS -->
                <ng-container
                  *ngIf="aiRecord(aiRecord(ai).metadata).evaluation as evaluation">

                  <div class="ai-info-block">
                    <h4>Evaluation</h4>

                    <span class="ai-status"
                      [attr.data-status]="aiRecord(evaluation).status">
                      {{ aiRecord(evaluation).status || '—' }}
                    </span>

                    <p *ngIf="aiRecord(evaluation).error_message"
                       class="ai-error-text">
                      {{ aiRecord(evaluation).error_message }}
                    </p>
                  </div>
                </ng-container>

                <!-- RESULT INFORMATION -->
                <div class="ai-info-block">
                  <h4>Result Information</h4>

                  <div class="ai-details-grid">

                    <div>
                      <small>Review Status</small>
                      <strong>
                        {{ aiRecord(ai).review_status || '—' }}
                      </strong>
                    </div>

                    <div>
                      <small>Retest Count</small>
                      <strong>
                        {{ aiRecord(ai).retest_count ?? '—' }}
                      </strong>
                    </div>

                    <div>
                      <small>Generated Date</small>
                      <strong>
                        {{ aiRecord(ai).created_at
                          ? (aiRecord(ai).created_at | date:'medium')
                          : '—' }}
                      </strong>
                    </div>

                  </div>
                </div>

                <p *ngIf="aiRecord(ai).error_message"
                   class="ai-error-text">
                  {{ aiRecord(ai).error_message }}
                </p>

              </article>
            </ng-container>

            <ng-template #noAiResults>
              <p class="empty-state">
                No AI results available for this ticket.
              </p>
            </ng-template>

          </section>

          <!-- ACTIVITY -->
          <section *ngIf="activeTab === 'activity'"
                   class="content-section">

            <p *ngIf="!item.activity.length" class="empty-state">
              No activity yet.
            </p>

            <article *ngFor="let event of item.activity"
                     class="event-card">

              <div class="event-heading">
                <strong>{{ event.action }}</strong>
                <time>{{ event.created_at | date:'medium' }}</time>
              </div>

              <p>{{ event.description }}</p>

              <small *ngIf="event.performed_by">
                By {{ event.performed_by }}
              </small>

            </article>
          </section>

        </div>

        <!-- DETAILS -->
        <aside class="details-card">

          <h2>Details</h2>

          <dl>
            <div>
              <dt>Requester</dt>
              <dd>{{ item.requester || '—' }}</dd>
            </div>

            <div>
              <dt>Organization</dt>
              <dd>{{ item.organization_name || '—' }}</dd>
            </div>

            <div>
              <dt>Team</dt>
              <dd>{{ item.team ?? '—' }}</dd>
            </div>

            <div>
              <dt>Category</dt>
              <dd>{{ item.category || '—' }}</dd>
            </div>

            <div>
              <dt>Created</dt>
              <dd>{{ (item.created_at | date:'shortDate') || '—' }}</dd>
            </div>

            <div>
              <dt>Updated</dt>
              <dd>{{ (item.updated_at | date:'shortDate') || '—' }}</dd>
            </div>

            <div>
              <dt>SLA Due</dt>
              <dd>
                {{ (item.sla_resolution_due_date | date:'medium') || '—' }}
              </dd>
            </div>
          </dl>

        </aside>

      </div>
    </main>
  `,
    styles: [`
    .detail-page,
    .detail-page * {
      font-family: 'Inter', sans-serif !important;
      box-sizing: border-box;
    }

    .detail-page {
      width: 100%;
      min-height: 100%;
      padding: 14px 18px;
      background: #f5f6f8;
      color: #111827;
      font-size: 13px;
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 7px;
      color: #137c73;
      font-size: 13px;
      font-weight: 500;
      text-decoration: none;
    }

    .loading-text { color: #64748b; }
    .error-message { margin: 6px 0; color: #b91c1c; font-size: 12px; }

    .detail-grid {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(270px, .95fr);
      align-items: start;
      gap: 22px;
      margin-top: 9px;
    }

    .detail-main { min-width: 0; }

    .ticket-card,
    .details-card {
      padding: 19px 22px;
      border: 1px solid #e0e4e9;
      border-radius: 10px;
      background: #fff;
      box-shadow: 0 1px 2px rgba(15,23,42,.03);
    }

    .ticket-card h1 {
      margin: 0 0 10px;
      font-size: 21px;
      font-weight: 600;
    }

    .badges {
      display: flex;
      gap: 8px;
      margin-bottom: 17px;
    }

    .badges span {
      padding: 4px 10px;
      border-radius: 20px;
      font-size: 12px;
    }

    .status-badge {
      border: 1px solid #b7d9f7;
      background: #e6f3ff;
      color: #1681ca;
    }

    .priority-badge {
      border: 1px solid #f4dca7;
      background: #fff4df;
      color: #d4931b;
    }

    .description {
      margin: 0;
      font-size: 14px;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .detail-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 3px;
      margin: 19px 0 15px;
      padding: 4px;
      border-radius: 8px;
      background: #e9ebef;
    }

    .detail-tabs button {
      padding: 10px 13px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: #64748b;
      font-size: 13px;
      cursor: pointer;
    }

    .detail-tabs button.active {
      background: #fff;
      color: #111827;
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(0,0,0,.05);
    }

    .content-section,
    .files-section,
    .file-list {
      display: grid;
      gap: 10px;
    }

    .file-item,
    .event-card,
    .ai-result-card {
      padding: 13px;
      border: 1px solid #e1e5ea;
      border-radius: 9px;
      background: #fff;
    }

    .file-item {
      display: flex;
      align-items: center;
      gap: 11px;
    }

    .file-info { flex: 1; min-width: 0; }
    .file-info strong { font-size: 13px; overflow-wrap: anywhere; }
    .file-info p { margin: 3px 0 0; color: #64748b; font-size: 11px; }

    .download-link {
      color: #137c73;
      font-size: 12px;
      text-decoration: none;
    }

    .upload-area {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .file-input {
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
    }

    .attach-file-button,
    .upload-button,
    .comment-form button {
      display: inline-flex;
      align-items: center;
      padding: 9px 13px;
      border: 0;
      border-radius: 7px;
      background: #137c73;
      color: #fff;
      font-size: 12px;
      cursor: pointer;
    }

    .attach-file-button { background: #fff; border: 1px solid #dce1e7; color: #111827; }
    .selected-files { width: 100%; font-size: 11px; }
    button:disabled { opacity: .55; cursor: not-allowed; }

    .empty-state {
      margin: 0;
      padding: 13px;
      border: 1px solid #e1e5ea;
      border-radius: 8px;
      background: #fff;
      color: #64748b;
      font-size: 12px;
    }

    .details-card h2 { margin: 0 0 7px; font-size: 16px; }

    .details-card dl { margin: 0; }

    .details-card dl div {
      display: flex;
      justify-content: space-between;
      gap: 9px;
      padding: 10px 0;
      border-bottom: 1px solid #e1e5e9;
    }

    .details-card dl div:last-child { border-bottom: 0; }
    .details-card dt { color: #64748b; font-size: 12px; }
    .details-card dd { margin: 0; font-size: 12px; font-weight: 500; text-align: right; overflow-wrap: anywhere; }

    /* AI RESULTS */
    .ai-result-card { padding: 16px; }

    .ai-result-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 14px;
    }

    .ai-result-heading h3 {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
    }

    .ai-info-block {
      margin-top: 12px;
      padding: 13px;
      border: 1px solid #edf0f2;
      border-radius: 8px;
      background: #fafbfc;
    }

    .ai-info-block h4 {
      margin: 0 0 9px;
      color: #475569;
      font-size: 12px;
      font-weight: 600;
    }

    .ai-info-block p {
      margin: 0;
      color: #334155;
      font-size: 13px;
      line-height: 1.6;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .ai-status {
      display: inline-block;
      padding: 5px 9px;
      border-radius: 20px;
      background: #e8f1ff;
      color: #2563a6;
      font-size: 11px;
      font-weight: 600;
    }

    .ai-status[data-status="COMPLETED"],
    .ai-status[data-status="SUCCESS"] {
      background: #e7f7ed;
      color: #168044;
    }

    .ai-status[data-status="FAILED"],
    .ai-status[data-status="ERROR"] {
      background: #feecec;
      color: #b42318;
    }

    .ai-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
    }

    .ai-tags span {
      padding: 5px 10px;
      border-radius: 15px;
      background: #e8f1ff;
      color: #245b91;
      font-size: 11px;
    }

    .ai-details-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    .ai-details-grid div {
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }

    .ai-details-grid small {
      color: #64748b;
      font-size: 11px;
    }

    .ai-details-grid strong {
      color: #111827;
      font-size: 12px;
      overflow-wrap: anywhere;
    }

    .ai-error-text {
      margin-top: 9px !important;
      padding: 9px;
      border-radius: 6px;
      background: #fff1f0;
      color: #b42318 !important;
      font-size: 12px !important;
      overflow-wrap: anywhere;
    }

    /* COMMENTS AND ACTIVITY */
    .event-heading {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 7px;
    }

    .event-heading strong { font-size: 12px; }
    .event-heading time { color: #64748b; font-size: 11px; }

    .event-card p {
      margin: 7px 0 0;
      color: #334155;
      font-size: 12px;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .event-card small {
      display: block;
      margin-top: 5px;
      color: #64748b;
      font-size: 10px;
    }

    .comment-form {
      display: grid;
      gap: 8px;
      padding: 12px;
      border: 1px solid #e1e5ea;
      border-radius: 8px;
      background: #fff;
    }

    .comment-form textarea {
      width: 100%;
      min-height: 70px;
      padding: 9px 10px;
      border: 1px solid #dce1e7;
      border-radius: 7px;
      font-size: 12px;
      resize: vertical;
    }

    .comment-form button { justify-self: end; }

    @media (max-width: 1000px) {
      .detail-grid { grid-template-columns: minmax(0, 1fr); }
    }

    @media (max-width: 600px) {
      .detail-page { padding: 10px; }
      .ticket-card, .details-card { padding: 14px; }
      .ticket-card h1 { font-size: 18px; }
      .detail-tabs { overflow-x: auto; flex-wrap: nowrap; }
      .detail-tabs button { white-space: nowrap; padding: 9px; }
      .ai-details-grid { grid-template-columns: 1fr; }
    }
  `]
  })

export class TicketDetail implements OnInit {

  // AI result helper methods
  asRecord(value: unknown): any {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value;
    }
    return {};
  }

  aiRecord(value: unknown): any {
    return this.asRecord(value);
  }

  asArray(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
  }

  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly alertService = inject(AlertService);

  ticket: TicketDetails | null = null;

  loading = true;
  error = '';

  activeTab: DetailTab = 'comments';

  commentText = '';
  postingComment = false;
  commentError = '';

  selectedFiles: File[] = [];
  uploadingFiles = false;
  fileError = '';

  private activityPolling?: Subscription;

  // LOAD TICKET DETAILS
  ngOnInit(): void {

    this.route.paramMap.pipe(

      switchMap(params => {

        this.activityPolling?.unsubscribe();
        this.activityPolling = undefined;

        this.ticket = null;
        this.activeTab = 'comments';
        this.commentText = '';
        this.commentError = '';
        this.selectedFiles = [];
        this.fileError = '';
        this.loading = true;
        this.error = '';

        const id = params.get('id');
        const token = localStorage.getItem('access_token');

        if (!id || !/^[1-9]\d*$/.test(id)) {
          this.error = 'Invalid ticket ID.';
          this.loading = false;
          return of(null);
        }

        if (!token) {
          this.error = 'Please log in again.';
          this.loading = false;
          return of(null);
        }

        const headers = new HttpHeaders({
          Authorization: `Bearer ${token}`
        });

        return this.http.get<TicketDetails>(
          `${environment.apiUrl}/super_admin_dashboard/tickets/${id}/`,
          { headers }
        ).pipe(
          catchError((error: HttpErrorResponse) => {
            this.error = this.getErrorMessage(error);
            return of(null);
          })
        );

      }),

      takeUntilDestroyed(this.destroyRef)

    ).subscribe((ticket: TicketDetails | null) => {

      console.log('FULL TICKET API RESPONSE:', ticket);
      console.log('AI RESULTS FROM BACKEND:', ticket?.ai_results);

      this.ticket = ticket
        ? {
            ...ticket,
            comments: ticket.comments ?? [],
            files: ticket.files ?? [],
            ai_results: Array.isArray(ticket.ai_results)
              ? ticket.ai_results
              : [],
            activity: ticket.activity ?? []
          }
        : null;

      this.loading = false;
      this.cdr.markForCheck();

      if (ticket) {
        this.startActivityPolling();
      } else {
        this.activityPolling?.unsubscribe();
        this.activityPolling = undefined;
      }

    });

  }

  // REFRESH ACTIVITY AND AI RESULTS EVERY 10 SECONDS
  private startActivityPolling(): void {

    const id = this.route.snapshot.paramMap.get('id');
    const token = localStorage.getItem('access_token');

    if (!id || !token) {
      return;
    }

    this.activityPolling?.unsubscribe();

    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    this.activityPolling = interval(10000).pipe(

      exhaustMap(() =>
        this.http.get<TicketDetails>(
          `${environment.apiUrl}/super_admin_dashboard/tickets/${id}/`,
          { headers }
        ).pipe(
          catchError(error => {
            console.error('ACTIVITY AUTO-REFRESH ERROR:', error);
            return of(null);
          })
        )
      ),

      takeUntilDestroyed(this.destroyRef)

    ).subscribe((updatedTicket: TicketDetails | null) => {

      if (
        !updatedTicket ||
        !this.ticket ||
        this.route.snapshot.paramMap.get('id') !== id
      ) {
        return;
      }

      this.ticket = {
        ...this.ticket,
        activity: updatedTicket.activity ?? [],
        ai_results: Array.isArray(updatedTicket.ai_results)
          ? updatedTicket.ai_results
          : this.ticket.ai_results
      };

      this.cdr.markForCheck();

    });

  }

  // POST COMMENT
  postComment(): void {

    const ticket = this.ticket;
    const id = this.route.snapshot.paramMap.get('id');
    const comment = this.commentText.trim();

    if (!ticket || !id || !comment || this.postingComment) {
      return;
    }

    const token = localStorage.getItem('access_token');

    if (!token) {
      this.commentError = 'Please log in again to post a comment.';
      this.alertService.error(
        this.commentError,
        'Authentication Required'
      );
      return;
    }

    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    const apiUrl = environment.apiUrl;

    this.commentError = '';
    this.postingComment = true;

    this.http.post(
      `${apiUrl}/tickets/${id}/comments/`,
      { comment },
      { headers }
    ).pipe(

      tap(() => {
        if (this.ticket === ticket) {
          this.commentText = '';

          this.alertService.success(
            'Your comment has been saved successfully.',
            'Comment Added!'
          );
        }
      }),

      switchMap(() =>
        this.http.get<TicketDetails>(
          `${apiUrl}/super_admin_dashboard/tickets/${id}/`,
          { headers }
        ).pipe(
          catchError(() => {
            if (this.ticket === ticket) {
              this.commentError =
                'Comment saved, but unable to refresh comments. Please reload.';
            }
            return of(null);
          })
        )
      ),

      takeUntilDestroyed(this.destroyRef),

      finalize(() => {
        if (this.ticket === ticket) {
          this.postingComment = false;
          this.cdr.markForCheck();
        }
      })

    ).subscribe({

      next: updatedTicket => {
        if (updatedTicket && this.ticket === ticket) {
          this.ticket = {
            ...updatedTicket,
            comments: updatedTicket.comments ?? [],
            files: updatedTicket.files ?? [],
            ai_results: updatedTicket.ai_results ?? [],
            activity: updatedTicket.activity ?? []
          };

          this.cdr.markForCheck();
        }
      },

      error: (error: HttpErrorResponse) => {

        if (this.ticket === ticket) {

          this.commentError =
            error.error?.Error ||
            error.error?.detail ||
            'Unable to post the comment. Please try again.';

          this.alertService.error(
            this.commentError,
            'Comment Failed!'
          );
        }

      }

    });

  }

  // SELECT FILES
  onFilesSelected(event: Event): void {

    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);

    this.fileError = '';

    if (files.length > 3) {
      this.fileError = 'You can select a maximum of 3 files at a time.';
      this.selectedFiles = [];
      input.value = '';
      return;
    }

    const oversizedFile = files.find(
      file => file.size > 10 * 1024 * 1024
    );

    if (oversizedFile) {
      this.fileError = `${oversizedFile.name} exceeds the 10 MB limit.`;
      this.selectedFiles = [];
      input.value = '';
      return;
    }

    this.selectedFiles = files;

  }

  // UPLOAD ATTACHMENTS
  uploadAttachments(): void {

    const ticket = this.ticket;
    const id = this.route.snapshot.paramMap.get('id');
    const token = localStorage.getItem('access_token');

    if (
      !ticket ||
      !id ||
      !this.selectedFiles.length ||
      this.uploadingFiles
    ) {
      return;
    }

    if (!token) {
      this.fileError = 'Please log in again.';
      return;
    }

    if ((ticket.files ?? []).length + this.selectedFiles.length > 5) {
      this.fileError = 'A ticket can have a maximum of 5 attachments.';
      return;
    }

    const formData = new FormData();

    this.selectedFiles.forEach(file => {
      formData.append('file', file, file.name);
    });

    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    const apiUrl = environment.apiUrl;

    this.uploadingFiles = true;
    this.fileError = '';

    this.http.post<any>(
      `${apiUrl}/ticket_detail/${id}/attachments/`,
      formData,
      { headers }
    ).pipe(

      finalize(() => {
        this.uploadingFiles = false;
        this.cdr.markForCheck();
      }),

      takeUntilDestroyed(this.destroyRef)

    ).subscribe({

      next: response => {

        console.log('UPLOAD API RESPONSE:', response);

        const attachments: TicketAttachment[] =
          response?.Data?.Attachments ??
          response?.data?.attachments ??
          response?.attachments ??
          [];

        if (this.ticket === ticket && attachments.length > 0) {
          this.ticket = {
            ...ticket,
            files: [...(ticket.files ?? []), ...attachments]
          };
        }

        this.selectedFiles = [];

        const input = document.getElementById(
          'ticketFiles'
        ) as HTMLInputElement | null;

        if (input) {
          input.value = '';
        }

        this.alertService.success(
          'Attachments uploaded successfully.',
          'Upload Successful!'
        );

        this.cdr.markForCheck();

      },

      error: (error: HttpErrorResponse) => {

        console.error('UPLOAD API ERROR:', error);

        this.fileError =
          error.error?.Error ||
          error.error?.file?.[0] ||
          error.error?.detail ||
          'Unable to upload attachments. Please try again.';

        this.alertService.error(
          this.fileError,
          'Upload Failed!'
        );

        this.cdr.markForCheck();

      }

    });

  }

  // ERROR MESSAGE
  private getErrorMessage(error: HttpErrorResponse): string {

    switch (error.status) {
      case 0:
        return 'Cannot connect to Django. Check that the backend is running.';

      case 401:
        return 'Please log in again.';

      case 403:
        return 'You do not have permission to view this ticket.';

      case 404:
        return 'Ticket not found.';

      default:
        return 'Unable to load ticket details.';
    }

  }

}