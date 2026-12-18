import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TicketService } from '../../services/ticket.service';
import { environment } from '../../../../environments/environment';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-requester-ticket-detail',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './requester-ticket-detail.html',
  styleUrl: './requester-ticket-detail.css'
})
export class RequesterTicketDetail implements OnInit {
  id = 0;
  ticket: any = null;
  activities: any[] = [];

  get previousComments(): any[] {
    return this.activities.filter((item: any) =>
      String(item?.action || item?.event_type || '').toUpperCase() === 'COMMENT_ADDED'
    );
  }
  selectedAttachment: any | null = null;
  availableTags: any[] = [];

  loading = true;
  tagsLoading = false;
  error = '';
  comment = '';
  sending = false;
  updating = false;
  uploading = false;
  editing = false;

  editName = '';
  editDescription = '';
  editCategory = '';
  editPriority = 'Medium';
  selectedTags: string[] = [];
  selectedTagsToAdd: string[] = [];
  managingTags = false;

  readonly categories = ['Bug', 'Feature', 'Infrastructure', 'Documentation', 'Other'];
  readonly priorities = ['Low', 'Medium', 'High', 'Critical'];
  readonly maxFilesPerUpload = 3;
  readonly maxFileSize = 10 * 1024 * 1024;
  readonly maxAttachmentsPerTicket = 5;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: TicketService,
    private cdr: ChangeDetectorRef,
    private sanitizer: DomSanitizer
  ) {}

  ngOnInit(): void {
    this.id = Number(this.route.snapshot.paramMap.get('id'));

    if (!Number.isInteger(this.id) || this.id <= 0) {
      this.error = 'Ticket ID is invalid.';
      this.loading = false;
      return;
    }

    this.load();
    this.loadTags();
  }

  load(): void {
    this.loading = true;
    this.error = '';

    this.api.getTicket(this.id).subscribe({
      next: ticket => {
        this.ticket = ticket;
        this.loading = false;
        this.loadActivities();
        this.applyNotificationTarget();
        this.cdr.detectChanges();
      },
      error: error => {
        this.loading = false;
        this.error = error?.status === 403 || error?.status === 404
          ? 'This ticket is not available in your requester account.'
          : this.apiError(error, 'Unable to load ticket details.');
        this.cdr.detectChanges();
      }
    });
  }

  private applyNotificationTarget(): void {
    const fragment = String(this.route.snapshot.fragment || '').toLowerCase();
    const targetId = fragment === 'comments'
      ? 'notification-target-comments'
      : fragment === 'files' || fragment === 'attachments'
        ? 'notification-target-files'
        : fragment === 'details' || fragment === 'activity'
          ? 'notification-target-details'
          : '';
    if (!targetId) return;

    setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }, 100);
  }

  loadTags(): void {
    this.tagsLoading = true;

    this.api.getTags().subscribe({
      
        next: response => {
  const payload = response as any;

  const list = Array.isArray(payload)
    ? payload
    : payload?.results || payload?.data || payload?.tags || [];

        this.availableTags = (Array.isArray(list) ? list : [])
          .map((tag: any) => typeof tag === 'string' ? { tag_name: tag } : tag)
          .filter((tag: any) => this.tagName(tag).length > 0);

        this.tagsLoading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.availableTags = [];
        this.tagsLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  loadActivities(): void {
    this.api.getTicketComments(this.id).subscribe({
      next: (response: any) => {
        const list = Array.isArray(response)
          ? response
          : response?.Data || response?.results || response?.activities || response?.data || [];
        this.activities = Array.isArray(list) ? list : [];
        this.cdr.detectChanges();
      },
      error: () => {
        this.activities = [];
        this.cdr.detectChanges();
      }
    });
  }

  addComment(): void {
    const text = this.comment.trim();
    if (!text || this.sending) return;

    this.sending = true;
    this.error = '';

    this.api.addTicketComment(this.id, text).subscribe({
      next: () => {
        this.comment = '';
        this.sending = false;
        void Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Comment added', showConfirmButton: false, timer: 2000, timerProgressBar: true });
        this.loadActivities();
      },
      error: error => {
        this.sending = false;
        this.error = this.apiError(error, 'Could not add comment.');
        this.cdr.detectChanges();
      }
    });
  }

  upload(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    if (!files.length) return;

    if (!this.canUploadAttachments) {
      this.error = 'Attachments can only be added while the ticket is Open, Assigned or ReOpened.';
      input.value = '';
      return;
    }

    const currentCount = Array.isArray(this.ticket?.attachments)
      ? this.ticket.attachments.length
      : 0;

    if (
      files.length > this.maxFilesPerUpload ||
      files.some(file => file.size > this.maxFileSize) ||
      currentCount + files.length > this.maxAttachmentsPerTicket
    ) {
      this.error = 'Upload up to 3 files per request, each 10 MB or less, and no more than 5 attachments per ticket.';
      input.value = '';
      return;
    }

    this.uploading = true;
    this.error = '';

    this.api.uploadTicketAttachments(this.id, files).subscribe({
      next: () => {
        this.uploading = false;
        input.value = '';
        void Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Attachment added', showConfirmButton: false, timer: 2000, timerProgressBar: true });
        this.load();
      },
      error: error => {
        this.uploading = false;
        this.error = this.apiError(error, 'Unable to upload attachment.');
        input.value = '';
        this.cdr.detectChanges();
      }
    });
  }

  get canUploadAttachments(): boolean {
    return ['open', 'assigned', 'reopened'].includes(this.normalizedStatus);
  }

  // Backend permits Requesters to add/remove tags only on their own
  // tickets while the ticket is Open, Assigned or ReOpened.
  get canManageTags(): boolean {
    return ['open', 'assigned', 'reopened'].includes(this.normalizedStatus);
  }

  get tagsAvailableToAdd(): any[] {
    const current = new Set(
      (Array.isArray(this.ticket?.tags) ? this.ticket.tags : [])
        .map((tag: any) => this.tagName(tag).toLowerCase())
    );

    return this.availableTags.filter(
      (tag: any) => !current.has(this.tagName(tag).toLowerCase())
    );
  }

  toggleTagToAdd(tagName: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;

    if (checked) {
      if (!this.selectedTagsToAdd.includes(tagName)) {
        this.selectedTagsToAdd = [...this.selectedTagsToAdd, tagName];
      }
    } else {
      this.selectedTagsToAdd = this.selectedTagsToAdd.filter(
        name => name !== tagName
      );
    }
  }

  addSelectedTags(): void {
    if (!this.canManageTags || this.updating || !this.selectedTagsToAdd.length) {
      return;
    }

    const validNames = this.selectedTagsToAdd.filter(name =>
      this.availableTags.some(tag => this.tagName(tag) === name) &&
      this.tagsAvailableToAdd.some(tag => this.tagName(tag) === name)
    );

    if (!validNames.length) {
      this.error = 'Select available organization tags that are not already attached.';
      return;
    }

    this.updating = true;
    this.error = '';

    this.api.addTicketTags(this.id, validNames).subscribe({
      next: () => {
        this.updating = false;
        this.selectedTagsToAdd = [];
        this.managingTags = false;
        void Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Tag added', showConfirmButton: false, timer: 2000, timerProgressBar: true });
        this.load();
      },
      error: error => {
        this.updating = false;
        this.error = this.apiError(error, 'Unable to add tags to this ticket.');
        this.cdr.detectChanges();
      }
    });
  }

  removeTicketTag(tag: any): void {
    const name = this.tagName(tag);

    if (!name || !this.canManageTags || this.updating) return;

    this.updating = true;
    this.error = '';

    this.api.removeTicketTag(this.id, name).subscribe({
      next: () => {
        this.updating = false;
        this.selectedTagsToAdd = this.selectedTagsToAdd.filter(
          selected => selected !== name
        );
        void Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Tag removed', showConfirmButton: false, timer: 2000, timerProgressBar: true });
        this.load();
      },
      error: error => {
        this.updating = false;
        this.error = this.apiError(error, `Unable to remove the "${name}" tag.`);
        this.cdr.detectChanges();
      }
    });
  }

  // Requester edit policy: editing is disabled while the ticket is In Progress.
  get canEdit(): boolean {
    return this.normalizedStatus !== 'inprogress';
  }

  get canClose(): boolean {
    return this.normalizedStatus === 'resolved';
  }

  get canReopen(): boolean {
    return ['resolved', 'closed'].includes(this.normalizedStatus);
  }

  private get normalizedStatus(): string {
    return String(this.ticket?.status || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z]/g, '');
  }

  startEdit(): void {
    if (!this.canEdit) return;

    this.editName = this.ticket?.ticket_name || '';
    this.editDescription = this.ticket?.description || '';
    this.editCategory = this.ticket?.category || '';
    this.editPriority = this.ticket?.priority || 'Medium';

    this.editing = true;
    this.error = '';
  }

  saveEdit(): void {
    const name = this.editName.trim();
    const description = this.editDescription.trim();
    const category = this.editCategory.trim();

    if (!name || !description || !category) {
      this.error = 'Ticket name, description and category are required.';
      return;
    }

    if (name.length > 100) {
      this.error = 'Ticket name must be 100 characters or fewer.';
      return;
    }

    if (!this.priorities.includes(this.editPriority)) {
      this.error = 'Please select a valid priority.';
      return;
    }

    this.updating = true;
    this.error = '';

    this.api.updateTicket(this.id, {
      ticket_name: name,
      description,
      category,
      priority: this.editPriority
    }).subscribe({
      next: () => {
        this.updating = false;
        this.editing = false;
        void Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Ticket updated', showConfirmButton: false, timer: 2000, timerProgressBar: true });
        this.load();
      },
      error: error => {
        this.updating = false;
        this.error = this.apiError(error, 'Ticket could not be updated.');
        this.cdr.detectChanges();
      }
    });
  }

  changeStatus(status: 'Closed' | 'ReOpened'): void {
    if (this.updating || !this.ticket) return;

    this.updating = true;
    this.error = '';

    this.api.updateTicket(this.id, { status }).subscribe({
      next: () => {
        this.updating = false;
        void Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: `Ticket ${status.toLowerCase()} successfully`, showConfirmButton: false, timer: 2000, timerProgressBar: true });
        this.load();
      },
      error: error => {
        this.updating = false;
        this.error = this.apiError(error, 'Status could not be changed. The backend may not allow this transition.');
        this.cdr.detectChanges();
      }
    });
  }

  back(): void {
    void this.router.navigate(['/requester/tickets']);
  }

  fmt(value: any): string {
    return String(value || 'Not set').replace(/_/g, ' ');
  }

  tagName(tag: any): string {
    if (typeof tag === 'string') return tag.trim();
    return String(tag?.tag_name || tag?.name || tag?.slug || '').trim();
  }

  attachmentUrl(attachment: any): string {
    const value = String(attachment?.file || attachment?.file_url || attachment?.url || '').trim();
    if (!value) return '';
    if (/^https?:\/\//i.test(value)) return value;

    try {
      const base = environment.apiUrl;
      return new URL(value, base).toString();
    } catch {
      return value;
    }
  }

  openAttachment(attachment: any): void {
    this.selectedAttachment = attachment;
  }

  closeAttachmentPreview(): void {
    this.selectedAttachment = null;
  }

  isImageAttachment(attachment: any): boolean {
    const type = String(attachment?.content_type || attachment?.mime_type || attachment?.file_type || '').toLowerCase();
    const name = String(attachment?.original_filename || attachment?.file_name || attachment?.name || attachment?.file || '').toLowerCase();
    return type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name);
  }

  isPdfAttachment(attachment: any): boolean {
    const type = String(attachment?.content_type || attachment?.mime_type || attachment?.file_type || '').toLowerCase();
    const name = String(attachment?.original_filename || attachment?.file_name || attachment?.name || attachment?.file || '').toLowerCase();
    return type === 'application/pdf' || name.endsWith('.pdf');
  }

  safeAttachmentUrl(attachment: any): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(this.attachmentUrl(attachment));
  }

  private apiError(error: any, fallback: string): string {
    const payload = error?.error;
    if (typeof payload === 'string' && payload.trim()) return payload;

    const detail = payload?.detail || payload?.Error || payload?.message;
    if (typeof detail === 'string' && detail.trim()) return detail;

    if (payload && typeof payload === 'object') {
      const first = Object.values(payload).find(value => value !== null && value !== undefined);
      if (Array.isArray(first) && first.length) return String(first[0]);
      if (typeof first === 'string' && first.trim()) return first;
    }

    return fallback;
  }
}
