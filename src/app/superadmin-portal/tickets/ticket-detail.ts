
import { environment } from '../../../environments/environment';

import { CommonModule } from '@angular/common';
import {HttpClient,HttpErrorResponse,HttpHeaders} from '@angular/common/http';
import { OrganizationService, OrganizationTicket } from '../services/organization';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  ViewChild,
  inject
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  DomSanitizer,
  SafeResourceUrl
} from '@angular/platform-browser';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AlertService } from '../services/alert.service';
import { renderAsync } from 'docx-preview';
import { toMarkdown } from '@mdgate/doc';

import {
  catchError,
  finalize,
  of,
  switchMap,
  tap
} from 'rxjs';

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
  team_name?: string | null;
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
  templateUrl: './ticket-detail.html',
  styleUrls: ['./ticket-detail.css']
})
export class TicketDetail implements OnInit {

  @ViewChild('docxPreview')
  docxPreview?: ElementRef<HTMLElement>;

  private readonly sanitizer = inject(DomSanitizer);

  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly alertService = inject(AlertService);
  private readonly organizationService = inject(OrganizationService);

  showPreview = false;
  previewLoading = false;
  previewError = '';
  previewFileName = '';
  previewType = '';

  previewUrl: SafeResourceUrl | null = null;
  previewObjectUrl = '';
  previewText = '';

  private previewBlob: Blob | null = null;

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
  teamName: string | null = null;

private loadTeamName(ticketId: number): void {
  this.organizationService.getAllTickets().pipe(
    takeUntilDestroyed(this.destroyRef)
  ).subscribe({
    next: (response: any) => {
      const tickets: OrganizationTicket[] = response?.Data ?? [];

      const matchingTicket = tickets.find(
        (item: OrganizationTicket) => Number(item.id) === Number(ticketId)
      );

      this.teamName = matchingTicket?.team_name ?? null;
      this.cdr.markForCheck();
    },
    error: (err: any) => {
      console.error('TEAM NAME FETCH ERROR:', err);
      this.teamName = null;
      this.cdr.markForCheck();
    }
  });
}

  ngOnInit(): void {

    this.route.paramMap.pipe(

      switchMap(params => {

        this.closeAttachmentPreview();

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
      console.log('ATTACHMENTS FROM BACKEND:', ticket?.files);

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
        this.teamName = null;

        if (this.ticket?.id) {
        this.loadTeamName(this.ticket.id);
        }

      this.loading = false;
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

    const allowedExtensions = [
      'pdf', 'png', 'jpg', 'jpeg',
      'gif', 'webp', 'doc', 'docx', 'txt', 'csv'
    ];

    const invalidFile = files.find(file => {
      const extension = file.name.split('.').pop()?.toLowerCase();
      return !extension || !allowedExtensions.includes(extension);
    });

    if (invalidFile) {
      this.fileError = `${invalidFile.name} is not a supported file type.`;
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
        } else if (this.ticket === ticket) {
          // Refresh ticket details when upload response has no attachment list.
          this.refreshTicketDetails(id);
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

  // REFRESH TICKET DETAILS

  private refreshTicketDetails(id: string): void {

    const token = localStorage.getItem('access_token');

    if (!token) {
      return;
    }

    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    this.http.get<TicketDetails>(
      `${environment.apiUrl}/super_admin_dashboard/tickets/${id}/`,
      { headers }
    ).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: updatedTicket => {
        if (this.ticket) {
          this.ticket = {
            ...this.ticket,
            ...updatedTicket,
            comments: updatedTicket.comments ?? [],
            files: updatedTicket.files ?? [],
            ai_results: updatedTicket.ai_results ?? [],
            activity: updatedTicket.activity ?? []
          };
          this.cdr.markForCheck();
        }
      },
      error: error => {
        console.error('TICKET REFRESH ERROR:', error);
      }
    });

  }

  // BUILD ATTACHMENT URL

  private getAttachmentUrl(fileUrl: string): string {

    if (/^https?:\/\//i.test(fileUrl)) {
      return fileUrl;
    }

    const apiUrl = new URL(environment.apiUrl);
    const path = fileUrl.startsWith('/')
      ? fileUrl
      : `/${fileUrl}`;

    return `${apiUrl.origin}${path}`;
  }

  // OPEN ATTACHMENT PREVIEW

  openAttachmentPreview(file: TicketAttachment): void {

    const token = localStorage.getItem('access_token');

    if (!token) {
      this.alertService.error('Please log in again.');
      return;
    }

    this.closeAttachmentPreview();

    this.showPreview = true;
    this.previewLoading = true;
    this.previewFileName = file.original_filename;
    this.previewError = '';

    const extension = file.original_filename
      .split('.')
      .pop()
      ?.toLowerCase();

    if (extension === 'pdf') {
      this.previewType = 'pdf';
    } else if (
      ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(extension || '')
    ) {
      this.previewType = 'image';
    } else if (extension === 'docx') {
      this.previewType = 'docx';
    } else if (['csv', 'txt'].includes(extension || '')) {
      this.previewType = 'text';
    } else if (extension === 'doc') {
      this.previewType = 'doc';
    } else {
      this.previewType = 'unsupported';
      this.previewLoading = false;
      return;
    }

    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    this.http.get(this.getAttachmentUrl(file.file), {
      headers,
      responseType: 'blob'
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
  if (this.previewType !== 'doc') {
    this.previewLoading = false;
  }

  this.cdr.detectChanges();
})
    ).subscribe({

      next: blob => {

        this.previewBlob = blob;
        this.previewObjectUrl = URL.createObjectURL(blob);
        if (this.previewType === 'doc') {
          blob.arrayBuffer()
      .then(buffer => toMarkdown(new Uint8Array(buffer)))
       .then(markdown => {
       if (!this.showPreview || this.previewType !== 'doc') {
        return;
       }

      this.previewText = markdown || 'No readable content found.';
      this.previewLoading = false;
      this.cdr.detectChanges();
    })
    .catch(error => {
      console.error('DOC PREVIEW ERROR:', error);

      if (this.showPreview && this.previewType === 'doc') {
        this.previewError = 'Unable to preview this DOC document.';
        this.previewLoading = false;
        this.cdr.detectChanges();
      }
    });

  return;
}

        if (this.previewType === 'pdf') {
          this.previewUrl =
            this.sanitizer.bypassSecurityTrustResourceUrl(
              this.previewObjectUrl
            );
        }

        if (this.previewType === 'text') {
          blob.text().then(text => {
            this.previewText = text;
            this.cdr.detectChanges();
          }).catch(() => {
            this.previewError = 'Unable to read this file.';
            this.cdr.detectChanges();
          });
        }

        this.cdr.detectChanges();

        if (this.previewType === 'docx') {
          setTimeout(() => {
            const element = this.docxPreview?.nativeElement;

            if (element) {
              renderAsync(blob, element).catch(error => {
                console.error('DOCX PREVIEW ERROR:', error);
                this.previewError = 'Unable to preview this document.';
                this.cdr.markForCheck();
              });
            }
          });
        }

      },

      error: error => {
        console.error('ATTACHMENT PREVIEW ERROR:', error);
        this.previewError = 'Unable to load attachment.';
        this.cdr.markForCheck();
      }

    });

  }

  // DOWNLOAD ATTACHMENT

  downloadAttachment(file: TicketAttachment): void {

    const token = localStorage.getItem('access_token');

    if (!token) {
      this.alertService.error('Please log in again.');
      return;
    }

    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    this.http.get(this.getAttachmentUrl(file.file), {
      headers,
      responseType: 'blob'
    }).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({

      next: blob => {
        this.downloadBlob(blob, file.original_filename);
      },

      error: error => {
        console.error('DOWNLOAD ERROR:', error);
        this.alertService.error('Unable to download attachment.');
      }

    });

  }

  // DOWNLOAD PREVIEW FILE

  downloadPreviewFile(): void {

    if (this.previewBlob) {
      this.downloadBlob(
        this.previewBlob,
        this.previewFileName
      );
    }

  }

  // COMMON DOWNLOAD

  private downloadBlob(blob: Blob, fileName: string): void {

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = fileName;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

  }

  // CLOSE PREVIEW

  closeAttachmentPreview(): void {

    this.showPreview = false;
    this.previewLoading = false;
    this.previewError = '';

    if (this.previewObjectUrl) {
      URL.revokeObjectURL(this.previewObjectUrl);
    }

    this.previewObjectUrl = '';
    this.previewUrl = null;
    this.previewBlob = null;
    this.previewFileName = '';
    this.previewType = '';
    this.previewText = '';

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
