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
  tags = '';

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

    this.api.getTickets().subscribe({
      next: (data: any) => {
        this.tickets = Array.isArray(data) ? data : data?.results || [];
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: e => {
        this.error = e?.status === 403
          ? 'You can only view your own support requests.'
          : 'Could not load your tickets.';
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  get filtered(): any[] {
    const q = this.search.trim().toLowerCase();
    return this.tickets.filter(t =>
      !q || [t.ticket_id, t.ticket_name, t.category, t.status, t.priority]
        .some(v => String(v || '').toLowerCase().includes(q))
    );
  }

  selectFiles(event: Event): void {
    const files = Array.from((event.target as HTMLInputElement).files || []);

    if (files.length > 3) {
      this.error = 'Choose no more than 3 files at a time.';
      this.selectedFiles = [];
      return;
    }

    if (files.some(file => file.size > 10 * 1024 * 1024)) {
      this.error = 'Each attachment must be 10 MB or smaller.';
      this.selectedFiles = [];
      return;
    }

    this.error = '';
    this.selectedFiles = files;
  }

  create(): void {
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

    this.saving = true;
    this.error = '';

    const payload: any = {
      ticket_name: this.ticketName.trim(),
      summary: this.summary.trim(),
      description: this.description.trim(),
      category: this.category.trim(),
      priority: this.priority
    };

    const tagList = this.tags.split(',').map(x => x.trim()).filter(Boolean);
    if (tagList.length) {
      payload.tags = tagList;
    }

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

        const ticketIdText = rawTicketId !== undefined && rawTicketId !== null && rawTicketId !== ''
          ? String(rawTicketId).startsWith('TKT-')
            ? String(rawTicketId)
            : `Ticket #${rawTicketId}`
          : 'your new ticket';

        await Swal.fire({
          icon: 'success',
          title: 'Ticket Created Successfully!',
          text: `Your ${ticketIdText} has been created.`,
          confirmButtonText: 'View My Tickets',
          confirmButtonColor: '#16877a'
        });

        const finish = (): void => {
          this.saving = false;
          this.ticketName = '';
          this.summary = '';
          this.description = '';
          this.category = '';
          this.priority = 'Medium';
          this.tags = '';
          this.selectedFiles = [];

          if (this.isCreatePage) {
            void this.router.navigateByUrl('/requester/tickets');
          } else {
            this.load();
          }
        };

        const databaseId = Number(
          created?.Data?.id ??
          created?.data?.id ??
          created?.id ??
          created?.ticket?.id
        );

        if (this.selectedFiles.length && databaseId) {
          this.api.uploadTicketAttachments(databaseId, this.selectedFiles).subscribe({
            next: finish,
            error: () => {
              this.saving = false;
              this.error = 'Ticket was created, but attachment upload failed. Open the ticket and add the files there.';
              this.load();
              this.cdr.detectChanges();
            }
          });
        } else {
          finish();
        }
      },
      error: e => {
        this.saving = false;
        this.error = e?.error?.detail || 'Unable to create ticket. Please check the required fields.';
        this.cdr.detectChanges();
      }
    });
  }

  open(ticket: any): void {
    void this.router.navigate(['/requester/tickets', ticket.id]);
  }

  status(s: any): string {
    return String(s || '').replace(/_/g, ' ');
  }
}
