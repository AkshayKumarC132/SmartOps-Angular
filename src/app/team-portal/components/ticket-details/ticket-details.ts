import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  ViewChild,
  OnInit,
  OnDestroy,
  HostListener
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  ActivatedRoute,
  Router
} from '@angular/router';

import { TicketService } from '../../services/ticket.service';
import { ApiErrorService } from '../../services/api-error.service';
import {
  UserService,
  User
} from '../../services/user.service';
import {
  OrganizationContextService
} from '../../services/organization-context.service';
import Swal from 'sweetalert2';
@Component({
  selector: 'app-ticket-details',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './ticket-details.html',
  styleUrl: './ticket-details.css'
})
export class TicketDetails implements OnInit, OnDestroy {
  ticket: any = null;
  ticketId: number | null = null;

  // Ticket comments
  comments: any[] = [];
  commentsLoading = false;
  commentSubmitting = false;
  newComment = '';
  commentsError = '';
  private commentsEndpointUnavailable = false;

  users: User[] = [];
  teams: any[] = [];
  teamsLoading = false;
  teamsLoadError = '';

  availableTags: any[] = [];
  tagsLoading = false;
  tagsLoadError = '';
  selectedTagToAdd = '';
  tagSaving = false;
  tagMessage = '';
  tagError = false;

  selectedAttachmentFiles: File[] = [];
  attachmentsSaving = false;
  attachmentMessage = '';
  attachmentError = false;

  // Attachment preview state
  previewAttachmentUrl = '';
  previewAttachmentSafeUrl: SafeResourceUrl | null = null;
  previewAttachmentName = '';
  previewAttachmentType: 'image' | 'pdf' | 'docx' | 'doc' | 'spreadsheet' | 'text' | 'other' = 'other';
  previewAttachmentHtml = '';
  @ViewChild('docxPreviewContainer') docxPreviewContainer?: ElementRef<HTMLDivElement>;
  previewAttachmentText = '';
  previewAttachmentLoading = false;
  previewAttachmentError = '';
  showAttachmentPreview = false;
  previewAttachment: any = null;

  loading = true;
  saving = false;
  errorMessage = '';
  successMessage = '';

  isEditing = false;
  editStatus = '';
  editPriority = '';
  editTicketName = '';
  editDescription = '';
  editSummary = '';
  editCategory = '';
  categoryOptions: string[] = [
    'Bug',
    'Feature',
    'Infrastructure',
    'Documentation',
    'Other'
  ];

  selectedAssigneeId: number | null = null;
  selectedTeamId: number | null = null;
  assignedUserDisplayName = '';
  createdByDisplayName = '';

  assigning = false;
  assignmentMessage = '';
  assignmentError = false;

  statusOptions: string[] = [
    'Open',
    'Assigned',
    'In_Progress',
    'Resolved',
    'Closed',
    'ReOpened',
    'Invalid'
  ];

  priorityOptions: string[] = [
    'Low',
    'Medium',
    'High',
    'Critical'
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private ticketService: TicketService,
    private apiErrorService: ApiErrorService,
    private userService: UserService,
    private organizationContext: OrganizationContextService,
    private cdr: ChangeDetectorRef,
    private sanitizer: DomSanitizer
  ) {}

  // ============================================
  // INITIALIZE
  // ============================================

  ngOnInit(): void {
    this.loadUsers();
    this.loadTeams();
    this.loadTags();

    const id = this.route.snapshot.paramMap.get('id');

    if (!id || id.trim() === '') {
      this.loading = false;
      this.errorMessage = 'Ticket ID was not found.';
      return;
    }

    const parsedId = Number(id);

    if (isNaN(parsedId) || parsedId <= 0) {
      this.loading = false;
      this.errorMessage = 'Invalid ticket ID.';
      return;
    }

    this.ticketId = parsedId;
    this.loadTicket(parsedId);
  }

  // ============================================
  // LOAD ASSIGNABLE TEAM MEMBERS
  // ============================================

  loadUsers(): void {
    this.userService.getUsers().subscribe({
      next: (response: any) => {
        let userList: User[] = [];

        const payload =
          response?.Data ??
          response?.data ??
          response?.results ??
          response?.users ??
          response?.Results ??
          response;

        if (Array.isArray(payload)) {
          userList = payload;
        } else if (Array.isArray(payload?.results)) {
          userList = payload.results;
        } else if (Array.isArray(payload?.users)) {
          userList = payload.users;
        } else if (Array.isArray(payload?.Data)) {
          userList = payload.Data;
        } else if (Array.isArray(payload?.data)) {
          userList = payload.data;
        }

        const activeUsers = userList.filter(
          (user: User) => user.is_active !== false
        );

        const organizationUsers =
          this.organizationContext.filterRecords(activeUsers);

        // Keep all same-organization users available for name resolution.
        // The ticket API returns assigned_to as a numeric user ID, and the
        // assignee may not have the exact role casing/label used by the list.
        this.users = organizationUsers;

        // console.log(
        //   'Assignable Team Members:',
        //   this.users
        // );

        if (this.ticket) {
          this.setCurrentAssignee();
          this.resolveAssignedUserName();
          this.resolveCreatedByName();
        }

        this.cdr.detectChanges();
      },

      error: (error: any) => {
        console.error('Failed to load users:', error);
        this.users = [];
        this.cdr.detectChanges();
      }
    });
  }

  // ============================================
  // LOAD ORGANIZATION TEAMS
  // ============================================

  loadTeams(): void {
    this.teamsLoading = true;
    this.teamsLoadError = '';

    this.ticketService.getTeams().subscribe({
      next: (response: any) => {
        let teamList: any[] = [];

        if (Array.isArray(response)) {
          teamList = response;
        } else if (Array.isArray(response?.results)) {
          teamList = response.results;
        } else if (Array.isArray(response?.teams)) {
          teamList = response.teams;
        } else if (Array.isArray(response?.data)) {
          teamList = response.data;
        }

        const activeTeams = teamList.filter(
          team => team?.is_active !== false
        );

        this.teams =
          this.organizationContext.filterRecords(activeTeams);

        this.teamsLoading = false;

        if (this.ticket) {
          this.setCurrentTeam();
        }

        this.cdr.detectChanges();
      },

      error: (error: any) => {
        console.error('Failed to load teams:', error);

        this.teams = [];
        this.teamsLoading = false;

        this.teamsLoadError =
          error?.status === 403
            ? 'You do not have permission to view teams.'
            : 'Unable to load teams. Please refresh and try again.';

        this.cdr.detectChanges();
      }
    });
  }

  // ============================================
  // LOAD ORGANIZATION TAG DEFINITIONS
  // ============================================

  loadTags(): void {
    this.tagsLoading = true;
    this.tagsLoadError = '';

    this.ticketService.getTags().subscribe({
      next: (response: any) => {
        if (Array.isArray(response)) {
          this.availableTags = response;
        } else if (Array.isArray(response?.results)) {
          this.availableTags = response.results;
        } else if (Array.isArray(response?.data)) {
          this.availableTags = response.data;
        } else {
          this.availableTags = [];
        }

        this.tagsLoading = false;
        this.cdr.detectChanges();
      },

      error: (error: any) => {
        console.error('Failed to load tag definitions:', error);

        this.availableTags = [];
        this.tagsLoading = false;

        this.tagsLoadError = error?.status === 403
          ? 'Only organization Admins can load tag definitions.'
          : 'Unable to load available tags.';

        this.cdr.detectChanges();
      }
    });
  }

  getTagName(tag: any): string {
    if (typeof tag === 'string') {
      return tag;
    }

    return String(tag?.tag_name || tag?.name || '');
  }

  isTagAssigned(tagName: string): boolean {
    const currentTags = Array.isArray(this.ticket?.tags)
      ? this.ticket.tags
      : [];

    return currentTags.some((tag: any) =>
      this.getTagName(tag).trim().toLowerCase() ===
      tagName.trim().toLowerCase()
    );
  }

  getUnassignedTags(): any[] {
    return this.availableTags.filter((tag: any) => {
      const name = this.getTagName(tag);
      return !!name && !this.isTagAssigned(name);
    });
  }

  // ============================================
  // ADD TAG
  // ============================================

  addSelectedTag(): void {
    if (
      !this.ticketId ||
      !this.selectedTagToAdd ||
      this.tagSaving
    ) {
      return;
    }

    if (this.isTagAssigned(this.selectedTagToAdd)) {
      this.tagError = true;
      this.tagMessage =
        'This tag is already assigned to the ticket.';
      return;
    }

    this.tagSaving = true;
    this.tagError = false;
    this.tagMessage = '';

    this.ticketService.addTicketTags(
      this.ticketId,
      [this.selectedTagToAdd]
    ).subscribe({
      next: () => {
        this.tagSaving = false;
        this.selectedTagToAdd = '';
        this.tagMessage = 'Tag added successfully.';

        this.loadTicket(this.ticketId!);
        this.cdr.detectChanges();
      },

      error: (error: any) => {
        console.error('Failed to add ticket tag:', error);

        this.tagSaving = false;
        this.tagError = true;

        this.tagMessage = this.readApiError(
          error,
          'Unable to add this tag.'
        );

        this.cdr.detectChanges();
      }
    });
  }

  // ============================================
  // REMOVE TAG
  // ============================================

  removeTicketTag(tagName: string): void {
    if (
      !this.ticketId ||
      !tagName ||
      this.tagSaving
    ) {
      return;
    }

    const confirmed = window.confirm(
      `Remove the tag "${tagName}" from this ticket?`
    );

    if (!confirmed) {
      return;
    }

    this.tagSaving = true;
    this.tagError = false;
    this.tagMessage = '';

    this.ticketService.removeTicketTag(
      this.ticketId,
      tagName
    ).subscribe({
      next: () => {
        this.tagSaving = false;
        this.tagMessage = 'Tag removed successfully.';

        this.loadTicket(this.ticketId!);
        this.cdr.detectChanges();
      },

      error: (error: any) => {
        console.error('Failed to remove ticket tag:', error);

        this.tagSaving = false;
        this.tagError = true;

        this.tagMessage = this.readApiError(
          error,
          'Unable to remove this tag.'
        );

        this.cdr.detectChanges();
      }
    });
  }

  // ============================================
  // ATTACHMENT UPLOAD / DELETE
  // ============================================

  onAttachmentSelection(event: Event): void {
    const input = event.target as HTMLInputElement;

    this.selectedAttachmentFiles = input.files
      ? Array.from(input.files)
      : [];

    this.attachmentMessage = '';
    this.attachmentError = false;
  }

  uploadSelectedAttachments(input: HTMLInputElement): void {
    if (
      !this.ticketId ||
      !this.selectedAttachmentFiles.length ||
      this.attachmentsSaving
    ) {
      return;
    }

    this.attachmentsSaving = true;
    this.attachmentError = false;
    this.attachmentMessage = '';

    this.ticketService.uploadTicketAttachments(
      this.ticketId,
      this.selectedAttachmentFiles
    ).subscribe({
      next: () => {
        this.attachmentsSaving = false;
        this.selectedAttachmentFiles = [];
        input.value = '';

        this.attachmentMessage =
          'Attachment(s) uploaded successfully.';

        this.loadTicket(this.ticketId!);
        this.cdr.detectChanges();
      },

      error: (error: any) => {
        console.error('Attachment upload failed:', error);

        this.attachmentsSaving = false;
        this.attachmentError = true;

        this.attachmentMessage = this.readApiError(
          error,
          'Unable to upload attachment(s). Check file size and allowed file count.'
        );

        this.cdr.detectChanges();
      }
    });
  }

  deleteTicketAttachment(attachment: any): void {
  if (
    !this.ticketId ||
    !attachment?.id ||
    this.attachmentsSaving
  ) {
    this.attachmentError = true;
    this.attachmentMessage =
      'The attachment ID is missing; it cannot be deleted.';
    return;
  }

  const attachmentName = this.getAttachmentName(attachment);

  Swal.fire({
    title: 'Delete attachment?',
    text: `Are you sure you want to delete "${attachmentName}"?`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'Yes, delete it',
    cancelButtonText: 'Cancel',
    confirmButtonColor: '#dc3545',
    cancelButtonColor: '#6c757d',
    reverseButtons: true
  }).then((result) => {

    if (!result.isConfirmed) {
      return;
    }

    this.attachmentsSaving = true;
    this.attachmentError = false;
    this.attachmentMessage = '';

    this.ticketService.deleteTicketAttachment(
      this.ticketId!,
      Number(attachment.id)
    ).subscribe({
      next: () => {
        this.attachmentsSaving = false;

        this.attachmentMessage =
          'Attachment deleted successfully.';

        this.ticket.attachments =
          (this.ticket.attachments || []).filter(
            (item: any) =>
              Number(item.id) !== Number(attachment.id)
          );

        this.cdr.detectChanges();

        Swal.fire({
          title: 'Deleted!',
          text: 'The attachment has been deleted successfully.',
          icon: 'success',
          confirmButtonText: 'OK',
          confirmButtonColor: '#14b8a6'
        });
      },

      error: (error: any) => {
        console.error('Attachment deletion failed:', error);

        this.attachmentsSaving = false;
        this.attachmentError = true;

        this.attachmentMessage = this.readApiError(
          error,
          'Unable to delete this attachment.'
        );

        this.cdr.detectChanges();

        Swal.fire({
          title: 'Delete failed',
          text: this.attachmentMessage,
          icon: 'error',
          confirmButtonText: 'OK',
          confirmButtonColor: '#dc3545'
        });
      }
    });
  });
}
  getAttachmentName(attachment: any): string {
    if (typeof attachment === 'string') {
      return attachment.split('/').pop() || attachment;
    }

    const originalName = attachment?.original_filename;

    if (originalName) {
      return originalName;
    }

    const file = attachment?.file;

    if (typeof file === 'string') {
      return file.split('/').pop() || file;
    }

    return 'Attachment';
  }

  getAttachmentUrl(attachment: any): string | null {
  let url: string | null = null;

  if (typeof attachment === 'string') {
    url = attachment;
  } else if (typeof attachment?.file === 'string') {
    url = attachment.file;
  }

  if (!url) {
    return null;
  }

  // Already an absolute URL
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }

  // Relative media URL - point to Django backend
  return `http://127.0.0.1:8000${url.startsWith('/') ? url : '/' + url}`;
}

  // ============================================
  // ATTACHMENT PREVIEW (AUTHENTICATED)
  // ============================================

  private showAttachmentUnavailablePopup(): void {
    Swal.fire({
      icon: 'warning',
      title: 'File Not Available',
      text: 'This attachment is no longer available on the server. It may have been deleted or moved.',
      confirmButtonText: 'OK',
      confirmButtonColor: '#14b8a6'
    });
  }

  private isMissingAttachmentError(error: any): boolean {
    return error?.status === 404 || error?.status === 410;
  }

  openAttachmentPreview(attachment: any): void {
    const url = this.getAttachmentUrl(attachment);

    if (!url) {
      this.showAttachmentUnavailablePopup();
      return;
    }

    this.releaseAttachmentPreviewUrl();

    this.previewAttachment = attachment;
    this.previewAttachmentName = this.getAttachmentName(attachment);
    this.showAttachmentPreview = true;
    this.previewAttachmentUrl = '';
    this.previewAttachmentSafeUrl = null;
    this.previewAttachmentHtml = '';
    this.previewAttachmentText = '';

    if (this.docxPreviewContainer?.nativeElement) {
      this.docxPreviewContainer.nativeElement.innerHTML = '';
    }

    this.previewAttachmentError = '';
    this.previewAttachmentLoading = true;
    this.previewAttachmentType = 'other';
    this.cdr.detectChanges();

    const extension = this.previewAttachmentName
      .split('.')
      .pop()
      ?.toLowerCase() || '';

    this.ticketService.getAttachmentPreview(url).subscribe({
      next: async (blob: Blob) => {
        try {
          if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(extension)) {
            this.previewAttachmentType = 'image';
            this.previewAttachmentUrl = URL.createObjectURL(blob);

          } else if (extension === 'pdf') {
            this.previewAttachmentType = 'pdf';
            this.previewAttachmentUrl = URL.createObjectURL(blob);
            this.previewAttachmentSafeUrl =
              this.sanitizer.bypassSecurityTrustResourceUrl(
                this.previewAttachmentUrl
              );

          } else if (extension === 'docx') {
            this.previewAttachmentType = 'docx';
            this.cdr.detectChanges();

            await new Promise<void>(resolve => setTimeout(resolve, 50));

            const container = this.docxPreviewContainer?.nativeElement;

            if (!container) {
              throw new Error('DOCX preview container is unavailable.');
            }

            container.innerHTML = '';

            const { renderAsync: renderDocxAsync } = await import('docx-preview');

            await renderDocxAsync(blob, container, undefined, {
              className: 'docx-preview',
              inWrapper: true,
              ignoreWidth: false,
              ignoreHeight: false,
              ignoreFonts: false,
              breakPages: true,
              ignoreLastRenderedPageBreak: false,
              renderHeaders: true,
              renderFooters: true,
              renderFootnotes: true,
              renderEndnotes: true
            });

          } else if (['xls', 'xlsx', 'csv'].includes(extension)) {
            const XLSX = await import('xlsx');

            const workbook = XLSX.read(
              new Uint8Array(await blob.arrayBuffer()),
              { type: 'array' }
            );

            this.previewAttachmentType = 'spreadsheet';

            this.previewAttachmentHtml = workbook.SheetNames.map(
              (sheetName) => {
                const sheet = workbook.Sheets[sheetName];

                return `
                  <section class="spreadsheet-sheet">
                    <h3>${this.escapePreviewHtml(sheetName)}</h3>
                    ${XLSX.utils.sheet_to_html(sheet)}
                  </section>
                `;
              }
            ).join('');

          } else if (
            ['txt', 'log', 'md', 'json', 'xml', 'html', 'yaml', 'yml'].includes(extension)
          ) {
            this.previewAttachmentType = 'text';
            this.previewAttachmentText = await blob.text();

          } else if (extension === 'doc') {
            // Legacy .doc is not supported by the installed browser preview library.
            this.previewAttachmentType = 'other';
            this.previewAttachmentError = 'Preview is not supported for legacy .doc files. Download the attachment to open it.';

          } else {
            this.previewAttachmentType = 'other';
            this.previewAttachmentError =
              'Preview is not supported for this file type. You can still download the attachment.';
          }

        } catch (error) {
          console.error('Attachment rendering failed:', error);

          this.previewAttachmentType = 'other';
          this.previewAttachmentError =
            'This file could not be rendered in the preview. You can still download the attachment.';

        } finally {
          this.previewAttachmentLoading = false;
          this.cdr.detectChanges();
        }
      },

      error: (error: any) => {
        console.error('Attachment preview failed:', error);
        this.closeAttachmentPreview();

        if (this.isMissingAttachmentError(error)) {
          this.showAttachmentUnavailablePopup();
        } else {
          Swal.fire({
            icon: 'error',
            title: 'Preview Failed',
            text: error?.status === 401 || error?.status === 403
              ? 'You do not have permission to preview this attachment.'
              : 'Unable to load attachment preview. Please try again.',
            confirmButtonText: 'OK'
          });
        }

        this.cdr.detectChanges();
      }
    });
  }

  private escapePreviewHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => {
      const entities: { [key: string]: string } = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      };
      return entities[character];
    });
  }

  // Download an attachment through the authenticated attachment API.
  downloadAttachment(attachment: any): void {
    const url = this.getAttachmentUrl(attachment);

    if (!url) {
      this.showAttachmentUnavailablePopup();
      return;
    }

    this.attachmentMessage = '';
    this.attachmentError = false;

    this.ticketService.getAttachmentPreview(url).subscribe({
      next: (blob: Blob) => {
        const objectUrl = URL.createObjectURL(blob);
        const downloadLink = document.createElement('a');
        downloadLink.href = objectUrl;
        downloadLink.download = this.getAttachmentName(attachment);
        downloadLink.style.display = 'none';
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);

        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      },
      error: (error: any) => {
        console.error('Attachment download failed:', error);

        if (this.isMissingAttachmentError(error)) {
          this.showAttachmentUnavailablePopup();
        } else {
          Swal.fire({
            icon: 'error',
            title: 'Download Failed',
            text: error?.status === 401 || error?.status === 403
              ? 'You do not have permission to download this attachment.'
              : 'Unable to download attachment. Please try again.',
            confirmButtonText: 'OK'
          });
        }

        this.cdr.detectChanges();
      }
    });
  }
  @HostListener('document:keydown.escape', ['$event'])
onEscapeKey(event: Event): void {
  if (this.showAttachmentPreview) {
    event.preventDefault();
    this.closeAttachmentPreview();
  }
}
  closeAttachmentPreview(): void {
    this.showAttachmentPreview = false;
    this.releaseAttachmentPreviewUrl();
    this.previewAttachmentName = '';
    this.previewAttachmentSafeUrl = null;
    this.previewAttachmentType = 'other';
    this.previewAttachmentHtml = '';
    this.previewAttachmentText = '';
    if (this.docxPreviewContainer?.nativeElement) {
      this.docxPreviewContainer.nativeElement.innerHTML = '';
    }
    this.previewAttachmentLoading = false;
    this.previewAttachmentError = '';
    this.previewAttachment = null;
  }

  private releaseAttachmentPreviewUrl(): void {
    if (this.previewAttachmentUrl) {
      URL.revokeObjectURL(this.previewAttachmentUrl);
      this.previewAttachmentUrl = '';
    }
  }


  // ============================================
  // TICKET COMMENTS
  // ============================================

  loadComments(): void {
    if (!this.ticketId || this.commentsEndpointUnavailable) return;

    this.commentsLoading = true;
    this.commentsError = '';

    this.ticketService.getTicketComments(this.ticketId).subscribe({
      next: (response: any) => {
        const activities =
          Array.isArray(response?.Data) ? response.Data :
          Array.isArray(response?.data) ? response.data :
          Array.isArray(response?.results) ? response.results :
          Array.isArray(response) ? response : [];

        this.comments = activities
          .filter((activity: any) => activity?.action === 'COMMENT_ADDED')
          .sort((a: any, b: any) =>
            new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
          );
        this.commentsLoading = false;
        this.cdr.detectChanges();
      },
      error: (error: any) => {
        // This backend activity endpoint currently raises a 500 for team members.
        // Keep ticket details, SLA and attachments independent from that failure.
        this.commentsLoading = false;
        this.comments = [];
        if (error?.status === 500) {
          this.commentsEndpointUnavailable = true;
          this.commentsError = '';
        } else {
          this.commentsError = this.readApiError(error, 'Unable to load comments.');
        }
        this.cdr.detectChanges();
      }
    });
  }

  addComment(): void {
    if (!this.ticketId || !this.newComment.trim() || this.commentSubmitting) return;

    this.commentSubmitting = true;
    this.commentsError = '';
    const commentText = this.newComment.trim();

    this.ticketService.addTicketComment(this.ticketId, commentText).subscribe({
      next: () => {
        this.newComment = '';
        this.commentSubmitting = false;
        this.loadComments();
        this.cdr.detectChanges();
      },
      error: (error: any) => {
        console.error('Failed to add ticket comment:', error);
        this.commentSubmitting = false;
        this.commentsError = this.readApiError(error, 'Unable to add comment.');
        this.cdr.detectChanges();
      }
    });
  }

  ngOnDestroy(): void {
    this.releaseAttachmentPreviewUrl();
  }

  private readApiError(
    error: any,
    fallback: string
  ): string {
    const detail =
      error?.error?.Error ||
      error?.error?.error ||
      error?.error?.detail;

    if (typeof detail === 'string' && detail.trim()) {
      return detail;
    }

    if (error?.error && typeof error.error === 'object') {
      const firstValue = Object.values(error.error)[0];

      if (Array.isArray(firstValue) && firstValue.length) {
        return String(firstValue[0]);
      }

      if (typeof firstValue === 'string') {
        return firstValue;
      }
    }

    return fallback;
  }

  // ============================================
  // GET CURRENT ASSIGNEE ID
  // ============================================

  private getAssignedUserId(): number | null {
    const assigned =
      this.ticket?.assigned_to ??
      this.ticket?.assigned_to_id ??
      null;

    if (
      assigned === null ||
      assigned === undefined ||
      assigned === ''
    ) {
      return null;
    }

    if (typeof assigned === 'object') {
      const id = assigned.id ?? assigned.pk;

      return id !== null && id !== undefined
        ? Number(id)
        : null;
    }

    if (
      typeof assigned === 'number' ||
      /^\d+$/.test(String(assigned))
    ) {
      return Number(assigned);
    }

    const matchingUser = this.users.find(
      user =>
        user.username === assigned ||
        user.email === assigned
    );

    return matchingUser
      ? Number(matchingUser.id)
      : null;
  }

  setCurrentAssignee(): void {
    this.selectedAssigneeId = this.getAssignedUserId();
  }

  // ============================================
  // RESOLVE CURRENT TEAM ID
  // ============================================

  private getCurrentTeamId(): number | null {
    const currentTeam =
      this.ticket?.team_id ??
      this.ticket?.team ??
      null;

    if (
      currentTeam === null ||
      currentTeam === undefined ||
      currentTeam === ''
    ) {
      return null;
    }

    if (typeof currentTeam === 'object') {
      const id = currentTeam.id ?? currentTeam.pk;

      return id !== null && id !== undefined
        ? Number(id)
        : null;
    }

    if (
      typeof currentTeam === 'number' ||
      /^\d+$/.test(String(currentTeam))
    ) {
      return Number(currentTeam);
    }

    const matchingTeam = this.teams.find(team =>
      String(team.team_name || team.name || '')
        .trim()
        .toLowerCase() ===
      String(currentTeam).trim().toLowerCase()
    );

    return matchingTeam?.id !== undefined
      ? Number(matchingTeam.id)
      : null;
  }

  setCurrentTeam(): void {
    this.selectedTeamId = this.getCurrentTeamId();
  }

  getTeamName(team: any): string {
    return team?.team_name || team?.name || 'Unnamed team';
  }

  // Display the ticket's team safely in the read-only ticket details view.
  // Handles a team object, a team name, or an ID resolved from loaded teams.
  getTeamDisplayName(team: any): string {
    if (team === null || team === undefined || team === '') {
      return '—';
    }

    if (typeof team === 'object') {
      const name =
        team.team_name ||
        team.name ||
        team.display_name ||
        '';

      if (String(name).trim()) {
        return String(name).trim();
      }

      const id = team.id ?? team.pk ?? team.team_id;
      if (id !== null && id !== undefined && id !== '') {
        const match = this.teams.find(
          item => Number(item.id ?? item.pk) === Number(id)
        );
        const resolvedName = match?.team_name || match?.name;
        return resolvedName ? String(resolvedName).trim() : '—';
      }

      return '—';
    }

    const value = String(team).trim();
    if (!value || ['none', 'null', 'unassigned', '—', '-'].includes(value.toLowerCase())) {
      return '—';
    }

    if (/^\d+$/.test(value)) {
      const match = this.teams.find(
        item => Number(item.id ?? item.pk) === Number(value)
      );
      const resolvedName = match?.team_name || match?.name;
      return resolvedName ? String(resolvedName).trim() : '—';
    }

    return value;
  }

  // ============================================
  // AUTOMATIC LOCK STATUS
  // ============================================

  get isTicketLocked(): boolean {
    const assignedUser = this.isEditing
      ? this.selectedAssigneeId
      : (
          this.ticket?.assigned_to ??
          this.ticket?.assigned_to_id ??
          null
        );

    const assignedTeam = this.isEditing
      ? this.selectedTeamId
      : (
          this.ticket?.team_id ??
          this.ticket?.team ??
          null
        );

    return (
      this.hasAssignmentValue(assignedUser) ||
      this.hasAssignmentValue(assignedTeam)
    );
  }

  private hasAssignmentValue(value: any): boolean {
    if (
      value === null ||
      value === undefined ||
      value === ''
    ) {
      return false;
    }

    if (typeof value === 'object') {
      const identifier =
        value.id ??
        value.pk ??
        value.team_id;

      if (
        identifier !== undefined &&
        identifier !== null
      ) {
        return this.hasAssignmentValue(identifier);
      }

      const label =
        value.username ??
        value.email ??
        value.team_name ??
        value.name;

      return this.hasAssignmentValue(label);
    }

    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();

      return ![
        '',
        'none',
        'null',
        'unassigned',
        'no team',
        '—',
        '-'
      ].includes(normalized);
    }

    return Number(value) > 0;
  }

  // ============================================
  // GET ASSIGNED USER NAME
  // ============================================

  private resolveAssignedUserName(): void {
    const assignedId = this.getAssignedUserId();

    if (assignedId === null) {
      this.assignedUserDisplayName = 'Unassigned';
      return;
    }

    const cachedName = this.getUserNameById(assignedId);
    if (cachedName) {
      this.assignedUserDisplayName = cachedName;
      return;
    }

    // The users list may be paginated or omit a user. Fetch the assigned
    // user's detail endpoint directly instead of showing the numeric ID.
    this.userService.getUser(assignedId).subscribe({
      next: (response: any) => {
        const user =
          response?.user ?? response?.User ??
          response?.data?.user ?? response?.data?.User ??
          response?.Data?.user ?? response?.Data?.User ??
          response?.data ?? response?.Data ?? response;
        const name = this.getUserDisplayName(user);
        if (name && name !== 'Unknown User') {
          this.assignedUserDisplayName = name;
          this.cdr.detectChanges();
        }
      },
      error: (error: any) => {
        console.warn('Could not resolve ticket assignee name:', error);
      }
    });
  }

  private getCreatedByRaw(): any {
    return this.ticket?.created_by ??
      this.ticket?.created_by_id ??
      this.ticket?.requester ??
      this.ticket?.requester_id ??
      null;
  }

  getCreatedByName(): string {
    if (this.createdByDisplayName) {
      return this.createdByDisplayName;
    }

    const createdBy = this.getCreatedByRaw();
    if (createdBy === null || createdBy === undefined || createdBy === '') {
      return '—';
    }

    if (typeof createdBy === 'object') {
      const fullName = [
        createdBy.first_name ?? createdBy['firstName'] ?? createdBy['FirstName'],
        createdBy.last_name ?? createdBy['lastName'] ?? createdBy['LastName']
      ].filter(Boolean).join(' ').trim();

      return fullName ||
        createdBy.username ||
        createdBy['Username'] ||
        createdBy.name ||
        createdBy['Name'] ||
        createdBy.email ||
        createdBy['Email'] ||
        this.getUserNameById(createdBy.id ?? createdBy.pk) ||
        '—';
    }

    if (typeof createdBy === 'string' && !/^\d+$/.test(createdBy)) {
      return createdBy;
    }

    return this.getUserNameById(createdBy) || '—';
  }

  private resolveCreatedByName(): void {
    this.createdByDisplayName = '';
    const createdBy = this.getCreatedByRaw();

    if (createdBy === null || createdBy === undefined || createdBy === '') {
      return;
    }

    const id = typeof createdBy === 'object'
      ? (createdBy.id ?? createdBy.pk ?? createdBy['user_id'])
      : createdBy;

    if (id === null || id === undefined || id === '' || !/^\d+$/.test(String(id))) {
      this.createdByDisplayName = this.getCreatedByName();
      return;
    }

    const cachedName = this.getUserNameById(id);
    if (cachedName) {
      this.createdByDisplayName = cachedName;
      return;
    }

    this.userService.getUser(Number(id)).subscribe({
      next: (response: any) => {
        const user = response?.user ?? response?.User ??
          response?.data?.user ?? response?.data?.User ??
          response?.Data?.user ?? response?.Data?.User ??
          response?.data ?? response?.Data ?? response;
        const name = this.getUserDisplayName(user);
        if (name && name !== '—') {
          this.createdByDisplayName = name;
          this.cdr.detectChanges();
        }
      },
      error: (error: any) => {
        console.warn('Could not resolve ticket creator name:', error);
      }
    });
  }

  getAssignedUserName(): string {
    if (this.assignedUserDisplayName) {
      return this.assignedUserDisplayName;
    }

    const assigned =
      this.ticket?.assigned_to ??
      this.ticket?.assigned_to_id ??
      this.ticket?.assigned_to_username ??
      this.ticket?.assigned_to_name ??
      null;

    if (
      assigned === null ||
      assigned === undefined ||
      assigned === ''
    ) {
      return 'Unassigned';
    }

    if (typeof assigned === 'object') {
      const fullName = [
        assigned.first_name,
        assigned.last_name
      ]
        .filter(Boolean)
        .join(' ')
        .trim();

      return (
        fullName ||
        assigned.username ||
        assigned.name ||
        assigned.email ||
        this.getUserNameById(assigned.id ?? assigned.pk) ||
        '—'
      );
    }

    const user = this.users.find(
      item =>
        String(item.id ?? item['user_id'] ?? item['pk']) === String(assigned)
    );

    if (user) {
      return this.getUserDisplayName(user);
    }

    if (
      typeof assigned === 'string' &&
      !/^\d+$/.test(assigned)
    ) {
      return assigned;
    }

    return this.getUserNameById(assigned) || '—';
  }

  private getUserNameById(id: any): string {
    if (
      id === null ||
      id === undefined ||
      id === ''
    ) {
      return '';
    }

    const user = this.users.find(
      item => Number(item.id ?? item['user_id'] ?? item['pk']) === Number(id)
    );

    return user
      ? this.getUserDisplayName(user)
      : '';
  }

  private getUserDisplayName(user: User): string {
    const fullName = [
      user.first_name ?? user['firstName'] ?? user['FirstName'],
      user.last_name ?? user['lastName'] ?? user['LastName']
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    return (
      fullName ||
      user.username ||
      user.Username ||
      user['name'] ||
      user['Name'] ||
      user.email ||
      user['Email'] ||
      '—'
    );
  }

  isTicketAssigned(): boolean {
    return this.getAssignedUserId() !== null;
  }

  // ============================================
  // LOAD TICKET
  // ============================================

  loadTicket(id: number): void {
    this.loading = true;
    this.errorMessage = '';

    this.ticketService.getTicket(id).subscribe({
      next: (response: any) => {
        // console.log('FULL TICKET RESPONSE:', response);

        this.ticket = response;
        this.loadComments();
        this.assignedUserDisplayName = '';

        this.setEditValuesFromTicket();
        this.setCurrentAssignee();
        this.setCurrentTeam();
        this.resolveAssignedUserName();
        this.resolveCreatedByName();

        this.loading = false;
        this.cdr.detectChanges();
      },

      error: (error: any) => {
        console.error('TICKET DETAILS API ERROR:', error);

        this.ticket = null;
        this.loading = false;

        if (error.status === 401) {
          this.errorMessage =
            'Authentication is required to view this ticket.';
        } else if (error.status === 403) {
          this.errorMessage =
            'You are not allowed to view this ticket.';
        } else if (error.status === 404) {
          this.errorMessage = `Ticket ${id} was not found.`;
        } else if (error.status === 500) {
          this.errorMessage =
            'Server error while loading ticket details.';
        } else if (error.status === 0) {
          this.errorMessage =
            'Unable to connect to the backend server.';
        } else {
          this.errorMessage = this.getSharedErrorMessage(
            error,
            `Unable to load ticket details. Server returned ${error?.status ?? 'an unknown error'}.`
          );
        }

        this.cdr.detectChanges();
      }
    });
  }

  // ============================================
  // ASSIGN OR REASSIGN TICKET
  // ============================================

  assignTicket(): void {
    if (
      !this.ticket ||
      this.ticketId === null ||
      this.assigning
    ) {
      return;
    }

    if (this.selectedAssigneeId !== null) {
      const selectedUser = this.users.find(
        user =>
          Number(user.id) === Number(this.selectedAssigneeId)
      );

      if (
        !selectedUser ||
        selectedUser.is_active === false ||
        String(selectedUser.role || '')
          .trim()
          .toLowerCase() !== 'team member'
      ) {
        this.assignmentError = true;
        this.assignmentMessage =
          'Select an active Team Member from your organization.';
        return;
      }
    }

    this.assigning = true;
    this.assignmentMessage = '';
    this.assignmentError = false;
    this.errorMessage = '';

    const payload = {
      assigned_to: this.selectedAssigneeId
    };

    // console.log(
    //   'Updating ticket assignment:',
    //   this.ticketId,
    //   payload
    // );

    this.ticketService
      .updateTicket(this.ticketId, payload)
      .subscribe({
        next: () => {
          this.assigning = false;
          this.assignmentError = false;

          this.assignmentMessage =
            this.selectedAssigneeId === null
              ? 'Ticket is now unassigned.'
              : 'Ticket assignment updated successfully.';

          this.loadTicket(this.ticketId!);
          this.cdr.detectChanges();
        },

        error: (error: any) => {
          console.error('TICKET ASSIGNMENT ERROR:', error);

          this.assigning = false;
          this.assignmentError = true;

          if (error.status === 400) {
            this.assignmentMessage =
              error?.error?.assigned_to?.[0] ||
              error?.error?.detail ||
              'Invalid assignee. Check the selected user and API field.';
          } else if (error.status === 401) {
            this.assignmentMessage =
              'Your session has expired. Please log in again.';
          } else if (error.status === 403) {
            this.assignmentMessage =
              'You do not have permission to assign this ticket.';
          } else if (error.status === 404) {
            this.assignmentMessage =
              'Ticket or selected user was not found.';
          } else {
            this.assignmentMessage =
              this.apiErrorService.getErrorMessage(error) ||
              'Unable to update ticket assignment.';
          }

          this.cdr.detectChanges();
        }
      });
  }

  // ============================================
  // COPY CURRENT VALUES INTO THE EDITOR
  // ============================================

  private setEditValuesFromTicket(): void {
    if (!this.ticket) {
      return;
    }

    this.editTicketName = this.ticket.ticket_name || '';
    this.editDescription = this.ticket.description || '';
    this.editSummary = this.ticket.summary || '';
    this.editCategory = this.ticket.category || '';
    this.editStatus = this.ticket.status || '';
    this.editPriority = this.ticket.priority || '';

    this.setCurrentAssignee();
    this.setCurrentTeam();
  }

  // ============================================
  // START EDITING
  // ============================================

  startEditing(): void {
    // Team Member ticket details are intentionally read-only.
    this.isEditing = false;
  }

  // ============================================
  // CANCEL EDITING
  // ============================================

  cancelEditing(): void {
    this.setEditValuesFromTicket();

    this.isEditing = false;
    this.errorMessage = '';
    this.successMessage = '';

    this.cdr.detectChanges();
  }

  // ============================================
  // SAVE ALL ADMIN-EDITABLE TICKET FIELDS
  // ============================================

  saveChanges(): void {
    if (
      !this.ticket ||
      this.ticketId === null ||
      this.saving
    ) {
      return;
    }

    if (!this.editTicketName.trim()) {
      this.errorMessage = 'Ticket name cannot be empty.';
      return;
    }

    if (!this.editStatus || !this.editPriority) {
      this.errorMessage =
        'Please select both status and priority.';
      return;
    }

    if (this.teamsLoadError) {
      this.errorMessage = this.teamsLoadError;
      return;
    }

    if (this.teamsLoading) {
      this.errorMessage =
        'Teams are still loading. Please try again.';
      return;
    }

    if (this.selectedTeamId !== null) {
      const selectedTeam = this.teams.find(
        team => Number(team.id) === Number(this.selectedTeamId)
      );

      if (!selectedTeam) {
        this.errorMessage =
          'Select a team from your organization.';
        return;
      }
    }

    if (this.selectedAssigneeId !== null) {
      const selectedUser = this.users.find(
        user => Number(user.id) === Number(this.selectedAssigneeId)
      );

      if (
        !selectedUser ||
        selectedUser.is_active === false ||
        String(selectedUser.role || '')
          .trim()
          .toLowerCase() !== 'team member'
      ) {
        this.errorMessage =
          'Select an active Team Member from your organization.';
        return;
      }
    }

    this.saving = true;
    this.errorMessage = '';
    this.successMessage = '';

    const updateData = {
      ticket_name: this.editTicketName.trim(),
      description: this.editDescription,
      summary: this.editSummary,
      category: this.editCategory.trim(),
      status: this.editStatus,
      priority: this.editPriority,
      assigned_to: this.selectedAssigneeId,
      team: this.selectedTeamId
    };

    // is_locked is intentionally not sent.
    // The existing backend derives it from assigned_to and team.

    // console.log(
    //   'Updating ticket with Admin edit form:',
    //   updateData
    // );

    this.ticketService.updateTicket(
      this.ticketId,
      updateData
    ).subscribe({
      next: () => {
        this.saving = false;
        this.isEditing = false;
        this.successMessage = 'Ticket updated successfully.';

        this.loadTicket(this.ticketId!);
        this.cdr.detectChanges();
      },

      error: (error: any) => {
        console.error('TICKET UPDATE ERROR:', error);

        this.saving = false;

        if (error.status === 400) {
          this.errorMessage = this.getSharedErrorMessage(
            error,
            'Invalid ticket data. Check the selected status, priority, team and assignee.'
          );
        } else if (error.status === 401) {
          this.errorMessage =
            'Authentication is required to update this ticket.';
        } else if (error.status === 403) {
          this.errorMessage =
            'You do not have permission to update this ticket.';
        } else if (error.status === 404) {
          this.errorMessage =
            'Ticket or selected team/user was not found.';
        } else if (error.status === 500) {
          this.errorMessage =
            'Server error while updating ticket.';
        } else if (error.status === 0) {
          this.errorMessage =
            'Unable to connect to the backend server.';
        } else {
          this.errorMessage = this.getSharedErrorMessage(
            error,
            `Unable to update ticket. Server returned ${error?.status ?? 'an unknown error'}.`
          );
        }

        this.cdr.detectChanges();
      }
    });
  }

  // ============================================
  // SHARED API ERROR HANDLING
  // ============================================

  private getSharedErrorMessage(
    error: any,
    fallback: string
  ): string {
    const message =
      this.apiErrorService.getErrorMessage(error);

    return message &&
      message !== 'An unexpected error occurred.'
      ? message
      : fallback;
  }

  // ============================================
  // FORMAT STATUS
  // ============================================

  formatStatus(status: string): string {
    if (!status) {
      return '';
    }

    return status.replace(/_/g, ' ');
  }

  // ============================================
  // BACK TO TICKETS
  // ============================================

  goBack(): void {
    this.router.navigate(['/team-member', 'tickets']);
  }
}