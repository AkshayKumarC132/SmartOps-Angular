
import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import Swal from 'sweetalert2';

import { TicketService } from '../../services/ticket.service';
import { ApiErrorService } from '../../services/api-error.service';
import { Ticket } from '../../models/tickets.model';

@Component({
  selector: 'app-tickets',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './ticket.html',
  styleUrl: './ticket.css'
})
export class Tickets implements OnInit {

  tickets: Ticket[] = [];
  currentPage = 1;
  pageSize = 10;
  totalTickets = 0;
  totalPages = 1;

  loading = true;
  errorMessage = '';

  searchText = '';
  selectedStatus = 'All';
  selectedPriority = 'All';

  // Prevent multiple simultaneous ticket deletions.
  deletingTicketId: number | null = null;

  constructor(
    private ticketService: TicketService,
    private apiErrorService: ApiErrorService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadTickets();
  }

  // ============================================
  // LOAD TICKETS FROM BACKEND
  // ============================================

  loadTickets(): void {
    this.loading = true;
    this.errorMessage = '';

    this.ticketService.getTickets(this.currentPage, this.pageSize).subscribe({
      next: (response: any) => {
        // console.log('Admin Tickets Response:', response);

        const tickets: Ticket[] = Array.isArray(response)
          ? response
          : response?.results ?? [];

        // Use the actual values returned by the backend.
        // Do not generate or calculate SLA deadlines in the frontend.
        this.tickets = [...tickets].sort((a: any, b: any) => Number(b.id ?? 0) - Number(a.id ?? 0));
        this.totalTickets = Number(response?.count ?? this.tickets.length);
        this.totalPages = Math.max(1, Math.ceil(this.totalTickets / this.pageSize));
        this.currentPage = Number(response?.page ?? this.currentPage);

        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (error: any) => {
        console.error('Admin Tickets Error:', error);

        this.loading = false;

        if (error?.status === 401) {
          this.errorMessage =
            'Authentication failed. Please login again.';
        } else if (error?.status === 403) {
          this.errorMessage =
            'You do not have permission to view tickets.';
        } else {
          this.errorMessage =
            this.apiErrorService.getErrorMessage(error);
        }

        this.cdr.detectChanges();
      }
    });
  }

  // ============================================
  // FILTER TICKETS
  // ============================================

  get filteredTickets(): Ticket[] {
    let result = [...this.tickets];

    const search = this.searchText.trim().toLowerCase();

    if (search) {
      result = result.filter(ticket => {
        const ticketId =
          ticket.ticket_id?.toLowerCase() || '';

        const ticketName =
          ticket.ticket_name?.toLowerCase() || '';

        const category =
          String(ticket.category ?? '').toLowerCase();

        const status =
          ticket.status?.toLowerCase() || '';

        const priority =
          ticket.priority?.toLowerCase() || '';

        const team =
          this.getDisplayValue(ticket.team).toLowerCase();

        const assignedTo =
          this.getAssignedToDisplay(ticket).toLowerCase();

        const slaDueDate =
          this.getSlaDueDate(ticket)?.toLowerCase() || '';

        return (
          ticketId.includes(search) ||
          ticketName.includes(search) ||
          category.includes(search) ||
          status.includes(search) ||
          priority.includes(search) ||
          team.includes(search) ||
          assignedTo.includes(search) ||
          slaDueDate.includes(search)
        );
      });
    }

    if (this.selectedStatus !== 'All') {
      result = result.filter(
        ticket => ticket.status === this.selectedStatus
      );
    }

    if (this.selectedPriority !== 'All') {
      result = result.filter(
        ticket =>
          ticket.priority?.toLowerCase() ===
          this.selectedPriority.toLowerCase()
      );
    }

    return result;
  }

  // ============================================
  // GET ACTUAL SLA RESOLUTION DEADLINE
  // ============================================

  getSlaDueDate(ticket: Ticket): string | null {
    // Backend TicketSerializer exposes this exact field.
    const slaTicket = ticket as Ticket & {
      sla_resolution_due_date?: string | null;
    };

    const dueDate = slaTicket?.sla_resolution_due_date;

    if (
      dueDate === null ||
      dueDate === undefined ||
      dueDate === ''
    ) {
      return null;
    }

    // Display only a valid date returned by the API.
    const parsedDate = new Date(dueDate);

    if (Number.isNaN(parsedDate.getTime())) {
      return null;
    }

    return dueDate;
  }

  // ============================================
  // CHECK WHETHER SLA IS OVERDUE
  // ============================================

  isTicketInProgress(ticket: Ticket): boolean {
    // Backend Ticket.STATUS_CHOICES stores this as "In_Progress".
    return String(ticket.status || '').trim().toLowerCase() === 'in_progress';
  }

  isSlaOverdue(ticket: Ticket): boolean {
    const dueDate = this.getSlaDueDate(ticket);
    if (!dueDate) {
      return false;
    }

    const status = String(ticket.status || '').trim();
    if (status === 'Invalid') {
      // Backend excludes Invalid tickets from SLA breach monitoring.
      return false;
    }

    const deadline = new Date(dueDate).getTime();
    if (Number.isNaN(deadline)) {
      return false;
    }

    if (status === 'Resolved' || status === 'Closed') {
      // Backend compares the actual resolved_at timestamp for completed tickets.
      const resolvedAt = (ticket as Ticket & { resolved_at?: string | null }).resolved_at;
      if (!resolvedAt) {
        return false;
      }
      const resolvedTime = new Date(resolvedAt).getTime();
      return !Number.isNaN(resolvedTime) && resolvedTime > deadline;
    }

    // Open, Assigned, In_Progress and ReOpened are unresolved in the backend.
    return Date.now() > deadline;
  }

  // ============================================
  // SLA DISPLAY LABEL
  // ============================================

  getSlaLabel(ticket: Ticket): string {
    const dueDate = this.getSlaDueDate(ticket);

    if (!dueDate) {
      return 'Not set';
    }

    return this.isSlaOverdue(ticket)
      ? 'SLA Breached'
      : 'Within SLA';
  }

  // ============================================
  // DISPLAY ASSIGNED USER NAME
  // ============================================

  getAssignedToDisplay(ticket: any): string {
  const assigned =
    ticket?.assigned_to ??
    ticket?.assigned_to_id ??
    ticket?.assigned_to_username ??
    ticket?.assigned_to_name ??
    null;

  if (
    assigned === null ||
    assigned === undefined ||
    assigned === ''
  ) {
    return 'Not assigned';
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
      'Unknown User'
    );
  }

  // Display the assigned value directly.
  // No separate users API request is needed.
  return String(assigned);
}


  // ============================================
  // DISPLAY TEAM / OTHER VALUES
  // ============================================

  getDisplayValue(value: any): string {
    if (
      value === null ||
      value === undefined ||
      value === ''
    ) {
      return 'Not assigned';
    }

    if (typeof value === 'string') {
      return value;
    }

    if (typeof value === 'number') {
      return String(value);
    }

    return (
      value.team_name ||
      value.name ||
      value.username ||
      value.Username ||
      'Not assigned'
    );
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
  // CLEAR FILTERS
  // ============================================

  clearFilters(): void {
    this.searchText = '';
    this.selectedStatus = 'All';
    this.selectedPriority = 'All';
    this.currentPage = 1;
    this.loadTickets();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) return;
    this.currentPage = page;
    this.loadTickets();
  }

  previousPage(): void { this.goToPage(this.currentPage - 1); }
  nextPage(): void { this.goToPage(this.currentPage + 1); }

  // ============================================
  // OPEN TICKET DETAILS
  // ============================================

  openTicket(id: number): void {
    // Open the team-member ticket detail page (not the admin ticket page).
    this.router.navigate([
      '/team-member',
      'ticket',
      id
    ]);
  }

  // ============================================
  // DELETE TICKET
  // ============================================

  deleteTicket(ticket: Ticket): void {

    if (this.deletingTicketId !== null) {
      return;
    }

    Swal.fire({
      icon: 'warning',
      title: 'Delete Ticket?',
      text: `Are you sure you want to delete ${ticket.ticket_id}? This action cannot be undone.`,
      showCancelButton: true,
      confirmButtonText: 'Delete Ticket',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#6b7280',
      reverseButtons: true
    }).then((result) => {

      if (!result.isConfirmed) {
        return;
      }

      this.deletingTicketId = ticket.id;
      this.cdr.detectChanges();

      this.ticketService.deleteTicket(ticket.id).subscribe({

        next: () => {

          // Remove deleted ticket from the existing list.
          this.tickets = this.tickets.filter(
            item => item.id !== ticket.id
          );

          this.deletingTicketId = null;
          this.cdr.detectChanges();

          Swal.fire({
            icon: 'success',
            title: 'Ticket Deleted',
            text: `${ticket.ticket_id} has been deleted successfully.`,
            timer: 1800,
            showConfirmButton: false
          });
        },

        error: (error: any) => {

          console.error(
            'Ticket deletion failed:',
            error
          );

          this.deletingTicketId = null;
          this.cdr.detectChanges();

          Swal.fire({
            icon: 'error',
            title: 'Delete Failed',
            text: this.apiErrorService.getErrorMessage(error)
          });
        }
      });
    });
  }
}
