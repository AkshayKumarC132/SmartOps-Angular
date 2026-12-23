import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { TicketService } from '../../services/ticket.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-requester-tickets',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './requester-tickets.html',
  styleUrl: './requester-tickets.css'
})
export class RequesterTickets implements OnInit {
  tickets: any[] = [];
  currentPage = 1;
  pageSize = 10;
  totalTickets = 0;
  totalPages = 1;
  loading = true;
  saving = false;
  error = '';
  search = '';

  selectedFiles: File[] = [];
  ticketName = '';
  summary = '';
  description = '';
  category = '';
  priority = 'Medium';

  // Tags returned by GET /tags/ for the signed-in user's organization.
  availableTags: any[] = [];
  selectedTags: string[] = [];
  tagsLoading = false;
  tagsError = '';

  readonly priorities = ['Low', 'Medium', 'High', 'Critical'];

  constructor(
    private api: TicketService,
    private router: Router,
    private route: ActivatedRoute,
    private cdr: ChangeDetectorRef
  ) {}

  get isCreatePage(): boolean {
    return this.route.snapshot.routeConfig?.path === 'create-ticket';
  }

  ngOnInit(): void {
    if (this.route.snapshot.queryParamMap.get('new') === '1' && !this.isCreatePage) {
      void this.router.navigateByUrl('/requester/create-ticket');
      return;
    }

    if (!this.isCreatePage) {
      this.load();
    } else {
      this.loading = false;
      this.loadTags();
    }
  }

  goToCreateTicket(): void {
    void this.router.navigateByUrl('/requester/create-ticket');
  }

  backToTickets(): void {
    void this.router.navigateByUrl('/requester/tickets');
  }

  load(): void {
    this.loading = true;
    this.error = '';

    this.api.getTickets(this.currentPage, this.pageSize, { search: this.search, ordering: '-id' }).subscribe({
      next: (data: any) => {
        const rows = Array.isArray(data) ? data : data?.results || data?.Data || [];
        this.tickets = [...rows].sort((a: any, b: any) => Number(b.id ?? 0) - Number(a.id ?? 0));
        this.totalTickets = Number(data?.count ?? this.tickets.length);
        this.totalPages = Math.max(1, Math.ceil(this.totalTickets / this.pageSize));
        this.currentPage = Number(data?.page ?? this.currentPage);
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (e: any) => {
        this.error = e?.status === 403
          ? 'You can only view your own support requests.'
          : 'Could not load your tickets.';
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  loadTags(): void {
    this.tagsLoading = true;
    this.tagsError = '';

    this.api.getTags().subscribe({
      next: (response: any) => {
        const tags = Array.isArray(response)
          ? response
          : response?.results || response?.Data || response?.data || [];

        this.availableTags = tags.filter(
          (tag: any) => typeof tag?.tag_name === 'string' && tag.tag_name.trim().length > 0
        );
        this.tagsLoading = false;
        this.cdr.detectChanges();
      },
      error: (e: any) => {
        this.availableTags = [];
        this.tagsLoading = false;
        this.tagsError = e?.status === 403
          ? 'You do not have permission to view organization tags.'
          : 'Unable to load organization tags. Please try again.';
        this.cdr.detectChanges();
      }
    });
  }

  toggleTag(tagName: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;

    if (checked) {
      if (!this.selectedTags.includes(tagName)) {
        this.selectedTags = [...this.selectedTags, tagName];
      }
    } else {
      this.removeTag(tagName);
    }
  }

  removeTag(tagName: string): void {
    this.selectedTags = this.selectedTags.filter(tag => tag !== tagName);
  }

  clearSearch(): void {
    this.search = '';
    this.currentPage = 1;
    this.load();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) return;
    this.currentPage = page;
    this.load();
  }

  previousPage(): void { this.goToPage(this.currentPage - 1); }
  nextPage(): void { this.goToPage(this.currentPage + 1); }

  get filtered(): any[] {
    // The requester API already scopes to this user and applies search before pagination.
    return this.tickets;
  }

  applySearch(): void {
    this.currentPage = 1;
    this.load();
  }

  selectFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);

    if (files.length > 3) {
      this.error = 'Choose no more than 3 files at a time.';
      this.selectedFiles = [];
      input.value = '';
      return;
    }

    if (files.some(file => file.size > 10 * 1024 * 1024)) {
      this.error = 'Each attachment must be 10 MB or smaller.';
      this.selectedFiles = [];
      input.value = '';
      return;
    }

    this.error = '';
    this.selectedFiles = files;
  }

  create(): void {
    if (this.saving) {
      return;
    }

    if (
      this.selectedFiles.length > 3 ||
      this.selectedFiles.some(file => file.size > 10 * 1024 * 1024)
    ) {
      this.error = 'Please check the attachment count and file size.';
      return;
    }

    if (
      !this.ticketName.trim() ||
      !this.summary.trim() ||
      !this.description.trim() ||
      !this.category.trim()
    ) {
      this.error = 'Enter a ticket name, summary, description and category.';
      return;
    }

    if (this.summary.trim().length > 200) {
      this.error = 'Summary must be 200 characters or fewer.';
      return;
    }

    // Keep a copy because the form is reset only after attachment upload completes.
    const filesToUpload = [...this.selectedFiles];

    const payload: any = {
      ticket_name: this.ticketName.trim(),
      summary: this.summary.trim(),
      description: this.description.trim(),
      category: this.category.trim(),
      priority: this.priority
    };

    if (this.selectedTags.length > 0) {
      // TicketSerializer accepts tag names through SlugRelatedField(slug_field="tag_name").
      payload.tags = [...this.selectedTags];
    }

    this.saving = true;
    this.error = '';

    this.api.createTicket(payload).subscribe({
      next: async (created: any) => {
        const rawTicketId =
          created?.Data?.ticket_id ??
          created?.data?.ticket_id ??
          created?.ticket_id ??
          created?.ticket?.ticket_id ??
          created?.Data?.id ??
          created?.data?.id ??
          created?.id ??
          created?.ticket?.id;

        const databaseId = Number(
          created?.Data?.id ??
          created?.data?.id ??
          created?.id ??
          created?.ticket?.id
        );

        let attachmentUploadFailed = false;

        const showResult = async (): Promise<void> => {
          this.saving = false;

          if (attachmentUploadFailed) {
            await Swal.fire({
              icon: 'warning',
              title: 'Ticket Created, Attachment Upload Failed',
              text: 'Your ticket was created successfully, but the attachments could not be uploaded. Open the ticket and add the files there.',
              confirmButtonText: 'View My Tickets',
              confirmButtonColor: '#16877a'
            });
          } else {
            const ticketLabel = rawTicketId !== undefined && rawTicketId !== null && rawTicketId !== ''
              ? (String(rawTicketId).startsWith('TKT-') ? String(rawTicketId) : `Ticket #${rawTicketId}`)
              : 'Your new ticket';

            await Swal.fire({
              icon: 'success',
              title: 'Ticket Created Successfully!',
              text: `${ticketLabel} has been created.`,
              confirmButtonText: 'View My Tickets',
              confirmButtonColor: '#16877a'
            });
          }

          this.resetCreateForm();
          if (this.isCreatePage) {
            void this.router.navigateByUrl('/requester/tickets');
          } else {
            this.load();
          }
        };

        if (filesToUpload.length > 0 && Number.isFinite(databaseId) && databaseId > 0) {
          this.api.uploadTicketAttachments(databaseId, filesToUpload).subscribe({
            next: () => { void showResult(); },
            error: () => {
              attachmentUploadFailed = true;
              void showResult();
            }
          });
        } else {
          if (filesToUpload.length > 0) {
            attachmentUploadFailed = true;
          }
          await showResult();
        }
      },
      error: (e: any) => {
        this.saving = false;
        this.error = e?.error?.detail || e?.error?.Message || e?.error?.Error ||
          'Unable to create ticket. Please check the required fields.';
        this.cdr.detectChanges();
      }
    });
  }

  private resetCreateForm(): void {
    this.ticketName = '';
    this.summary = '';
    this.description = '';
    this.category = '';
    this.priority = 'Medium';
    this.selectedTags = [];
    this.selectedFiles = [];
    this.error = '';
  }

  open(ticket: any): void {
    void this.router.navigate(['/requester/tickets', ticket.id]);
  }

  status(s: any): string {
    return String(s || '').replace(/_/g, ' ');
  }
}
