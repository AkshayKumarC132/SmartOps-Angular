import { environment } from '../../../../environments/environment';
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
import { SecurityContext } from '@angular/core';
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
import { AIResult, AIResultService } from '../../services/ai-result.service';
import { Subscription } from 'rxjs';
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
  activeTab: 'comments' | 'files' | 'ai' | 'activity' = 'comments';
  aiResults: AIResult[] = [];
  aiResultsLoading = false;
  aiResultsError = '';
  tagDropdownOpen = false;

  setActiveTab(tab: 'comments' | 'files' | 'ai' | 'activity'): void {
    this.activeTab = tab;
    if (tab === 'activity' && !this.ticketActivities.length) {
      this.loadTicketActivities();
    }
    if (tab === 'ai' && !this.aiResults.length && !this.aiResultsLoading) {
      this.loadTicketAIResults();
    }
    this.cdr.detectChanges();
  }

  ticketId: number | null = null;
  private routeParamsSubscription?: Subscription;

  // Ticket comments
  comments: any[] = [];
  commentsLoading = false;
  commentSubmitting = false;
  newComment = '';
  commentsError = '';

  // Individual ticket activity timeline
  ticketActivities: any[] = [];
  ticketActivitiesLoading = false;
  ticketActivitiesError = '';

  users: User[] = [];
  allOrganizationUsers: User[] = [];
  teams: any[] = [];
  teamsLoading = false;
  teamsLoadError = '';

  availableTags: any[] = [];
  tagsLoading = false;
  tagsLoadError = '';
  selectedTagsToAdd: string[] = [];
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
    private aiResultService: AIResultService,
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

    this.routeParamsSubscription = this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      const parsedId = Number(id);
      if (!id || !Number.isInteger(parsedId) || parsedId <= 0) {
        this.ticketId = null;
        this.ticket = null;
        this.loading = false;
        this.errorMessage = id ? 'Invalid ticket ID.' : 'Ticket ID was not found.';
        this.cdr.detectChanges();
        return;
      }

      if (this.ticketId !== parsedId) {
        this.releaseAttachmentPreviewUrl();
        this.ticketId = parsedId;
        this.ticket = null;
        this.comments = [];
        this.ticketActivities = [];
        this.aiResults = [];
        this.loadTicket(parsedId);
      }
    });
  }

  // ============================================
  // LOAD ASSIGNABLE TEAM MEMBERS
  // ============================================

  loadUsers(): void {
    this.userService.getUsers().subscribe({
      next: (response: any) => {
        let userList: User[] = [];

        if (Array.isArray(response)) {
          userList = response;
        } else if (Array.isArray(response?.results)) {
          userList = response.results;
        } else if (Array.isArray(response?.users)) {
          userList = response.users;
        } else if (Array.isArray(response?.data)) {
          userList = response.data;
        }

        const activeUsers = userList.filter(
          (user: User) => user.is_active !== false
        );

        const organizationUsers =
          this.organizationContext.filterRecords(activeUsers);

        // Keep all organization users for resolving requester names in the
        // Details panel. The assignable dropdown remains Team-Member-only.
        this.allOrganizationUsers = organizationUsers;
        this.users = organizationUsers.filter(
          (user: User) =>
            String(user.role || '')
              .trim()
              .toLowerCase() === 'team member'
        );

        // console.log(
        //   'Assignable Team Members:',
        //   this.users
        // );

        if (this.ticket) {
          this.setCurrentAssignee();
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

  toggleTagToAdd(tagName: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    if (checked) {
      if (!this.selectedTagsToAdd.includes(tagName)) {
        this.selectedTagsToAdd = [...this.selectedTagsToAdd, tagName];
      }
    } else {
      this.selectedTagsToAdd = this.selectedTagsToAdd.filter(name => name !== tagName);
    }
  }

  removePendingTag(tagName: string): void {
    this.selectedTagsToAdd = this.selectedTagsToAdd.filter(name => name !== tagName);
  }

  addSelectedTags(): void {
    if (!this.ticketId || this.tagSaving || !this.selectedTagsToAdd.length) {
      return;
    }

    const validNames = this.selectedTagsToAdd.filter(name =>
      this.getUnassignedTags().some((tag: any) => this.getTagName(tag) === name)
    );

    if (!validNames.length) {
      this.tagError = true;
      this.tagMessage = 'Select available tags that are not already assigned.';
      return;
    }

    this.tagSaving = true;
    this.tagError = false;
    this.tagMessage = '';

    this.ticketService.addTicketTags(this.ticketId, validNames).subscribe({
      next: () => {
        this.tagSaving = false;
        this.selectedTagsToAdd = [];
        this.tagMessage = `${validNames.length} tag(s) added successfully.`;
        this.loadTicket(this.ticketId!, true);
        this.cdr.detectChanges();
      },
      error: (error: any) => {
        console.error('Failed to add ticket tags:', error);
        this.tagSaving = false;
        this.tagError = true;
        this.tagMessage = this.readApiError(error, 'Unable to add selected tags.');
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

        this.loadTicket(this.ticketId!, true);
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

        this.loadTicket(this.ticketId!, true);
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
    const apiOrigin = /^https?:\/\//i.test(environment.apiUrl)
      ? new URL(environment.apiUrl).origin
      : '';
    return `${apiOrigin}${url.startsWith('/') ? url : '/' + url}`;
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

          } else if (extension === 'csv') {
            // CSV is plain text: never turn untrusted spreadsheet cells into HTML.
            this.previewAttachmentType = 'text';
            this.previewAttachmentText = await blob.text();

          } else if (['xls', 'xlsx'].includes(extension)) {
            // SheetJS 0.18.x has known security advisories. Do not parse untrusted
            // workbook uploads in the browser; offer the authenticated download.
            this.previewAttachmentType = 'other';
            this.previewAttachmentError =
              'Spreadsheet preview is disabled for security. Download the file to open it in a trusted spreadsheet application.';

          } else if (
            ['txt', 'log', 'md', 'json', 'xml', 'html', 'yaml', 'yml'].includes(extension)
          ) {
            this.previewAttachmentType = 'text';
            this.previewAttachmentText = await blob.text();

          } else if (extension === 'doc') {
            // Render legacy binary Word files entirely in the browser.
            this.previewAttachmentType = 'doc';
            this.cdr.detectChanges();
            await new Promise<void>(resolve => setTimeout(resolve, 50));

            const container = this.docxPreviewContainer?.nativeElement;
            if (!container) {
              throw new Error('Word document preview container is unavailable.');
            }

            container.innerHTML = '';
            const arrayBuffer = await blob.arrayBuffer();
            const { parseMsDoc, renderMsDoc } = await import('@file-viewer/doc');

            const parsedDocument = parseMsDoc(arrayBuffer);
            const renderedDocument = renderMsDoc(parsedDocument);

            // Sanitize renderer output before assigning it to the DOM. Renderer CSS
            // is intentionally omitted so uploaded documents cannot inject styles.
            const safeHtml = this.sanitizer.sanitize(
              SecurityContext.HTML,
              renderedDocument.html
            ) || '';
            container.innerHTML = `<div class="msdoc-root">${safeHtml}</div>`;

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
    if (!this.ticketId) return;

    this.commentsLoading = true;
    this.commentsError = '';

    this.ticketService.getTicketComments(this.ticketId).subscribe({
      next: (response: any) => {
        const activities = Array.isArray(response?.Data) ? response.Data : [];
        this.comments = activities
          .filter((activity: any) => activity?.action === 'COMMENT_ADDED')
          .sort((a: any, b: any) =>
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          );
        this.commentsLoading = false;
        this.cdr.detectChanges();
      },
      error: (error: any) => {
        console.error('Failed to load ticket comments:', error);
        this.commentsLoading = false;
        this.commentsError = this.readApiError(error, 'Unable to load comments.');
        this.cdr.detectChanges();
      }
    });
  }

  loadTicketActivities(): void {
    if (!this.ticketId) return;

    this.ticketActivitiesLoading = true;
    this.ticketActivitiesError = '';

    this.ticketService.getTicketActivities(this.ticketId).subscribe({
      next: (response: any) => {
        const rows = Array.isArray(response?.Data)
          ? response.Data
          : Array.isArray(response?.data)
            ? response.data
            : Array.isArray(response?.results)
              ? response.results
              : Array.isArray(response)
                ? response
                : [];

        // Show only the 5 most recent activities, newest first.
        this.ticketActivities = [...rows]
          .sort(
            (a: any, b: any) =>
              new Date(b.created_at || b.timestamp || 0).getTime() -
              new Date(a.created_at || a.timestamp || 0).getTime()
          )
          .slice(0, 5);

        this.ticketActivitiesLoading = false;
        this.cdr.detectChanges();
      },
      error: (error: any) => {
        console.error('Failed to load ticket activity:', error);
        this.ticketActivitiesLoading = false;
        this.ticketActivitiesError = this.readApiError(
          error,
          'Unable to load this ticket activity.'
        );
        this.cdr.detectChanges();
      }
    });
  }

  getActivityActor(activity: any): string {
    const actor =
      activity?.performed_by ??
      activity?.user ??
      activity?.created_by ??
      activity?.actor ??
      'System';

    if (typeof actor === 'string') return actor;

    return actor?.username ||
      actor?.name ||
      actor?.email ||
      'System';
  }

  getActivityDescription(activity: any): string {
    return String(
      activity?.description ??
      activity?.message ??
      activity?.details ??
      activity?.action_display ??
      activity?.action ??
      'Ticket activity'
    ).replace(/_/g, ' ');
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
        this.loadTicketActivities();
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
    this.routeParamsSubscription?.unsubscribe();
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

  // Resolve requester from fields exposed by the existing ticket API.
  // TicketSerializer exposes created_by_id; user details come from the
  // existing organization-scoped users endpoint.
  getRequesterName(): string {
    const direct = this.ticket?.requester_name ||
      this.ticket?.requester?.username ||
      (typeof this.ticket?.requester === 'string' ? this.ticket.requester : '') ||
      this.ticket?.created_by_name ||
      this.ticket?.created_by?.username;
    if (direct) return String(direct);

    const requesterId = this.ticket?.created_by_id ??
      this.ticket?.created_by ?? this.ticket?.requester_id;
    if (requesterId !== null && requesterId !== undefined) {
      const user = this.allOrganizationUsers.find(
        (item: any) => Number(item.id) === Number(requesterId)
      );
      if (user) {
        const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
        return fullName || user.username || user.email || '—';
      }
    }
    return '—';
  }

  getTicketTeamName(): string {
    const team = this.ticket?.team ?? this.ticket?.team_id;
    if (team === null || team === undefined || team === '') return '—';
    if (typeof team === 'object') return this.getTeamName(team);
    const match = this.teams.find((item: any) => Number(item.id) === Number(team));
    return match ? this.getTeamName(match) : String(team);
  }

  // ============================================
  // GET ASSIGNED USER NAME
  // ============================================

  getAssignedUserName(): string {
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
        'Unknown User'
      );
    }

    const user = this.users.find(
      item => String(item.id) === String(assigned)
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

    return this.getUserNameById(assigned) || 'Unknown User';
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
      item => Number(item.id) === Number(id)
    );

    return user
      ? this.getUserDisplayName(user)
      : '';
  }

  private getUserDisplayName(user: User): string {
    const fullName = [
      user.first_name,
      user.last_name
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    return (
      fullName ||
      user.username ||
      user.email ||
      'Unknown User'
    );
  }

  isTicketAssigned(): boolean {
    return this.getAssignedUserId() !== null;
  }

  // ============================================
  // LOAD TICKET
  // ============================================

  loadTicket(id: number, preserveEditState = false): void {
    const editorSnapshot = preserveEditState ? {
      isEditing: this.isEditing,
      editStatus: this.editStatus,
      editPriority: this.editPriority,
      editTicketName: this.editTicketName,
      editDescription: this.editDescription,
      editSummary: this.editSummary,
      editCategory: this.editCategory,
      selectedAssigneeId: this.selectedAssigneeId,
      selectedTeamId: this.selectedTeamId
    } : null;
    this.loading = true;
    this.errorMessage = '';

    this.ticketService.getTicket(id).subscribe({
      next: (response: any) => {
        // console.log('FULL TICKET RESPONSE:', response);

        this.ticket = response;
        this.loadTicketAIResults();
        this.loadComments();
        this.loadTicketActivities();

        this.setEditValuesFromTicket();
        this.setCurrentAssignee();
        this.setCurrentTeam();
        if (editorSnapshot) {
          this.isEditing = editorSnapshot.isEditing;
          this.editStatus = editorSnapshot.editStatus;
          this.editPriority = editorSnapshot.editPriority;
          this.editTicketName = editorSnapshot.editTicketName;
          this.editDescription = editorSnapshot.editDescription;
          this.editSummary = editorSnapshot.editSummary;
          this.editCategory = editorSnapshot.editCategory;
          this.selectedAssigneeId = editorSnapshot.selectedAssigneeId;
          this.selectedTeamId = editorSnapshot.selectedTeamId;
        }
        this.applyNotificationTarget();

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

  /** Select and scroll to the section requested by a notification link. */
  private applyNotificationTarget(): void {
    const fragment = String(this.route.snapshot.fragment || '').toLowerCase();
    const targetMap: Record<string, 'comments' | 'files' | 'activity'> = {
      comments: 'comments',
      files: 'files',
      attachments: 'files',
      activity: 'activity'
    };
    const target = targetMap[fragment];
    if (!target) return;

    this.setActiveTab(target);
    setTimeout(() => {
      const element = document.getElementById(`notification-target-${target}`);
      element?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }

  // ============================================
  // LOAD AI RESULTS ASSOCIATED WITH THIS TICKET
  // Uses the existing AI results list endpoint; no backend change required.
  // ============================================

  loadTicketAIResults(): void {
    if (this.ticketId === null) return;

    this.aiResultsLoading = true;
    this.aiResultsError = '';

    this.aiResultService.getResults().subscribe({
      next: (results: AIResult[]) => {
        const ticketNumericId = Number(this.ticketId);
        const ticketLabel = String(this.ticket?.ticket_id || '').trim().toLowerCase();

        this.aiResults = (results || []).filter((item: AIResult) => {
          const linkedTicket = item.ticket;
          const linkedNumericId = Number(linkedTicket);
          const linkedLabel = String(item.ticket_id || '').trim().toLowerCase();
          return linkedNumericId === ticketNumericId ||
            (!!ticketLabel && linkedLabel === ticketLabel);
        }).sort((a, b) =>
          new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
        );

        this.aiResultsLoading = false;
        this.cdr.detectChanges();
      },
      error: (error: any) => {
        console.error('Unable to load ticket AI results:', error);
        this.aiResults = [];
        this.aiResultsLoading = false;
        this.aiResultsError = 'Unable to retrieve AI results. Please check your access or try again.';
        this.cdr.detectChanges();
      }
    });
  }

  getAIResultText(result: AIResult): string {
    const value: any = result?.result;
    if (value === null || value === undefined || value === '') {
      return result?.error_message || 'The AI result has no generated content yet.';
    }
    if (typeof value === 'string') return value;
    try { return JSON.stringify(value, null, 2); }
    catch { return String(value); }
  }

  formatAIStatus(value: string | null | undefined): string {
    return String(value || 'UNKNOWN').replace(/_/g, ' ').toLowerCase()
      .replace(/\b\w/g, char => char.toUpperCase());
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
    if (!this.ticket) {
      return;
    }

    this.setEditValuesFromTicket();

    this.errorMessage = '';
    this.successMessage = '';
    this.isEditing = true;

    this.cdr.detectChanges();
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

    if (!this.editPriority) {
      this.errorMessage = 'Please select a priority.';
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
    this.router.navigate(['/tickets']);
  }
}
