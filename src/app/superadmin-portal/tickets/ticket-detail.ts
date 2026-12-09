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

          <!-- TICKET CARD -->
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

          <!-- TABS -->
          <div class="detail-tabs" role="group"
               aria-label="Ticket information">

            <button type="button"
              [class.active]="activeTab === 'comments'"
              [attr.aria-pressed]="activeTab === 'comments'"
              (click)="activeTab = 'comments'">

              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z"/>
              </svg>

              Comments ({{ item.comments.length }})
            </button>

            <button type="button"
              [class.active]="activeTab === 'files'"
              [attr.aria-pressed]="activeTab === 'files'"
              (click)="activeTab = 'files'">

              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m21.4 11.1-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5"/>
              </svg>

              Files ({{ item.files.length }})
            </button>

            <button type="button"
              [class.active]="activeTab === 'ai'"
              [attr.aria-pressed]="activeTab === 'ai'"
              (click)="activeTab = 'ai'">

              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3a3 3 0 0 0-3 3v1a3 3 0 0 0-3 3 3 3 0 0 0 0 6 3 3 0 0 0 3 3v1a3 3 0 0 0 6 0v-1a3 3 0 0 0 3-3 3 3 0 0 0 0-6 3 3 0 0 0-3-3V6a3 3 0 0 0-3-3z"/>
                <path d="M9 8h.01M15 8h.01M9 16h.01M15 16h.01M12 10v4"/>
              </svg>

              AI ({{ item.ai_results.length }})
            </button>

            <button type="button"
              [class.active]="activeTab === 'activity'"
              [attr.aria-pressed]="activeTab === 'activity'"
              (click)="activeTab = 'activity'">

              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 12h3l3-8 4 16 3-8h5"/>
              </svg>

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
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                    <path d="M14 2v6h6M8 13h8M8 17h8"/>
                  </svg>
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
                   class="download-link"
                   title="Download file"
                   [attr.aria-label]="'Download ' + file.original_filename">

                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <path d="m7 10 5 5 5-5"/>
                    <path d="M12 15V3"/>
                  </svg>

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

                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m21.4 11.1-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5"/>
                </svg>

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
<section *ngIf="activeTab === 'ai'" class="content-section">

  <ng-container *ngIf="item.ai_results?.length; else noAiResults">

    <article
      *ngFor="let result of item.ai_results; let i = index"
      class="ai-result-card">

      <div class="ai-result-heading">
        <h3>AI Result {{ i + 1 }}</h3>
      </div>

      <div class="ai-result-content">

        <div
          *ngFor="let field of asRecord(result) | keyvalue"
          class="ai-result-row">

          <span class="ai-field-name">
            {{ field.key | titlecase }}
          </span>

          <span class="ai-field-value">
            {{ field.value | json }}
          </span>

        </div>

      </div>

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

    /* BASE */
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

    .back-link span {
      font-size: 17px;
    }

    .loading-text {
      color: #64748b;
      font-size: 13px;
    }

    .error-message {
      margin: 6px 0;
      color: #b91c1c;
      font-size: 12px;
    }

    /* MAIN GRID */
    .detail-grid {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(270px, 0.95fr);
      align-items: start;
      gap: 22px;
      margin-top: 9px;
    }

    .detail-main {
      min-width: 0;
    }

    /* TICKET CARD */
    .ticket-card {
      padding: 19px 22px;
      border: 1px solid #e0e4e9;
      border-radius: 10px;
      background: #ffffff;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
    }

    .ticket-card h1 {
      margin: 0 0 10px;
      color: #111827;
      font-size: 21px;
      line-height: 1.35;
      font-weight: 600;
      letter-spacing: -0.3px;
    }

    .badges {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 17px;
    }

    .badges span {
      padding: 4px 10px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 500;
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
      color: #111827;
      font-size: 14px;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    /* TABS */
    .detail-tabs {
      display: flex;
      align-items: center;
      flex-wrap: nowrap;
      gap: 2px;
      width: fit-content;
      max-width: 100%;
      min-height: 48px;
      margin: 19px 0 15px;
      padding: 4px;
      border-radius: 8px;
      background: #e9ebef;
    }

    .detail-tabs button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 40px;
      padding: 0 11px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: #64748b;
      font-size: 14px;
      font-weight: 400;
      white-space: nowrap;
      cursor: pointer;
      transition: background 0.15s ease;
    }

    .detail-tabs button svg {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .detail-tabs button.active {
      background: #ffffff;
      color: #111827;
      font-weight: 500;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
    }

    /* FILE CARDS */
    .files-section,
    .file-list {
      display: grid;
      gap: 10px;
    }

    .file-item {
      display: flex;
      align-items: center;
      gap: 11px;
      width: 100%;
      min-width: 0;
      min-height: 68px;
      padding: 9px 12px;
      border: 1px solid #dfe4e9;
      border-radius: 9px;
      background: #ffffff;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
    }

    .file-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 38px;
      height: 38px;
      flex-shrink: 0;
      border-radius: 8px;
      background: #f0f2f5;
      color: #64748b;
    }

    .file-icon svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.7;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .file-info {
      flex: 1;
      min-width: 0;
    }

    .file-info strong {
      display: block;
      color: #111827;
      font-size: 13px;
      font-weight: 600;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }

    .file-info p {
      margin: 3px 0 0;
      color: #64748b;
      font-size: 11px;
      line-height: 1.4;
    }

    .download-link {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      flex-shrink: 0;
      border-radius: 7px;
      color: #111827;
      text-decoration: none;
    }

    .download-link svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .download-link:hover {
      background: #f1f5f9;
    }

    /* ATTACH FILE */
    .upload-area {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 1px;
    }

    .file-input {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      opacity: 0;
    }

    .attach-file-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      min-height: 39px;
      padding: 7px 12px;
      border: 1px solid #dce1e7;
      border-radius: 7px;
      background: #ffffff;
      color: #111827;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .attach-file-button svg {
      width: 17px;
      height: 17px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .attach-file-button:hover {
      background: #f8fafc;
    }

    .selected-files {
      width: 100%;
      margin: 0;
      padding-left: 18px;
      color: #475569;
      font-size: 11px;
    }

    .upload-button {
      padding: 8px 12px;
      border: 0;
      border-radius: 7px;
      background: #137c73;
      color: #ffffff;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }

    .upload-button:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .empty-state {
      margin: 0;
      padding: 12px;
      border: 1px solid #e1e5ea;
      border-radius: 8px;
      background: #ffffff;
      color: #64748b;
      font-size: 12px;
    }

    /* DETAILS CARD */
    .details-card {
      padding: 18px 21px;
      border: 1px solid #e0e4e9;
      border-radius: 10px;
      background: #ffffff;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
    }

    .details-card h2 {
      margin: 0 0 7px;
      color: #111827;
      font-size: 16px;
      font-weight: 600;
    }

    .details-card dl {
      margin: 0;
    }

    .details-card dl div {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 9px;
      padding: 10px 0;
      border-bottom: 1px solid #e1e5e9;
    }

    .details-card dl div:last-child {
      border-bottom: 0;
    }

    .details-card dt {
      color: #64748b;
      font-size: 13px;
      font-weight: 400;
    }

    .details-card dd {
      margin: 0;
      color: #111827;
      font-size: 13px;
      font-weight: 500;
      text-align: right;
      overflow-wrap: anywhere;
    }

    /* COMMENTS AND ACTIVITY */
    .content-section {
      display: grid;
      gap: 9px;
    }

    /* DYNAMIC AI RESULTS */
    .ai-result-card {
      padding: 14px;
      border: 1px solid #e1e5ea;
      border-radius: 9px;
      background: #ffffff;
    }

    .ai-result-heading h3 {
      margin: 0 0 12px;
      font-size: 14px;
      font-weight: 600;
      color: #111827;
    }

    .ai-result-content {
      display: grid;
      gap: 10px;
    }

    .ai-result-row {
      display: grid;
      grid-template-columns: 130px minmax(0, 1fr);
      gap: 12px;
      padding-bottom: 9px;
      border-bottom: 1px solid #edf0f2;
    }

    .ai-field-name {
      color: #64748b;
      font-size: 12px;
      font-weight: 500;
    }

    .ai-field-value {
      color: #111827;
      font-size: 13px;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    .event-card {
      padding: 11px 13px;
      border: 1px solid #e1e5ea;
      border-radius: 8px;
      background: #ffffff;
    }

    .event-heading {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 7px;
    }

    .event-heading strong {
      color: #111827;
      font-size: 12px;
      font-weight: 600;
    }

    .event-heading time {
      color: #64748b;
      font-size: 11px;
    }

    .event-card p {
      margin: 6px 0 0;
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

    /* COMMENT FORM */
    .comment-form {
      display: grid;
      gap: 8px;
      padding: 12px;
      border: 1px solid #e1e5ea;
      border-radius: 8px;
      background: #ffffff;
    }

    .comment-form textarea {
      width: 100%;
      min-height: 70px;
      padding: 9px 10px;
      border: 1px solid #dce1e7;
      border-radius: 7px;
      outline: none;
      background: #ffffff;
      color: #111827;
      font-size: 12px;
      resize: vertical;
    }

    .comment-form textarea:focus {
      border-color: #78bdb5;
      box-shadow: 0 0 0 2px rgba(19, 124, 115, 0.1);
    }

    .comment-form button {
      justify-self: end;
      padding: 8px 12px;
      border: 0;
      border-radius: 7px;
      background: #137c73;
      color: #ffffff;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }

    .comment-form button:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    /* RESPONSIVE */
    @media (max-width: 1000px) {
      .detail-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    @media (max-width: 600px) {
      .detail-page {
        padding: 10px;
      }

      .ticket-card,
      .details-card {
        padding: 14px;
      }

      .ticket-card h1 {
        font-size: 18px;
      }

      .description {
        font-size: 13px;
      }

      .detail-tabs {
        width: 100%;
        overflow-x: auto;
        margin: 16px 0 12px;
      }

      .detail-tabs button {
        height: 36px;
        padding: 0 8px;
        font-size: 11px;
      }

      .detail-tabs button svg {
        width: 14px;
        height: 14px;
      }

      .file-item {
        gap: 8px;
        padding: 8px;
      }

      .file-info strong {
        font-size: 12px;
      }

      .file-info p {
        font-size: 10px;
      }

      .details-card dt,
      .details-card dd {
        font-size: 12px;
      }
    }

  `]
})

export class TicketDetail implements OnInit {
    // Convert AI result into an object for dynamic display
  asRecord(value: unknown): Record<string, unknown> {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }

    return { result: value };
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
          return of(null);
        }

        if (!token) {
          this.error = 'Please log in again.';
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
            ai_results: Array.isArray(ticket.ai_results) ? ticket.ai_results : [],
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

  // Refresh activity automatically every 10 seconds without reloading the page.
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
      if (!updatedTicket || !this.ticket || this.route.snapshot.paramMap.get('id') !== id) {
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
      this.alertService.error(this.commentError, 'Authentication Required');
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
          this.ticket = updatedTicket;
          this.cdr.markForCheck();
        }
      },

      error: (error: HttpErrorResponse) => {
        if (this.ticket === ticket) {
          this.commentError =
            error.error?.Error ||
            error.error?.detail ||
            'Unable to post the comment. Please try again.';

          this.alertService.error(this.commentError, 'Comment Failed!');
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

    if (!ticket || !id || !this.selectedFiles.length || this.uploadingFiles) {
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

        this.alertService.error(this.fileError, 'Upload Failed!');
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
