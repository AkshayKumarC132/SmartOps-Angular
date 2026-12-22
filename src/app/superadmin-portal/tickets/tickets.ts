
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { Ticket, TicketService } from '../services/ticket';
import { TicketRefreshService } from '../services/ticket-refresh.service';

@Component({
  selector: 'app-tickets',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './tickets.html',
  styleUrl: './tickets.css'
})
export class Tickets implements OnInit, OnDestroy {

  tickets: Ticket[] = [];
  loading = false;
  error = '';

  searchTerm = '';
  selectedOrganization = '';
  selectedStatus = '';
  selectedPriority = '';

  organizationOptions: string[] = [];
  statusOptions: string[] = [];
  priorityOptions: string[] = [];

  currentPage = 1;
  pageSize = 10;

  private refreshSubscription?: Subscription;
  private refreshPending = false;

  constructor(
    private readonly ticketService: TicketService,
    private readonly ticketRefreshService: TicketRefreshService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadTickets();

    this.refreshSubscription =
      this.ticketRefreshService.refresh$.subscribe(() => {
        console.log('Ticket refresh event received');

        if (this.loading) {
          this.refreshPending = true;
        } else {
          this.loadTickets();
        }
      });
  }

  ngOnDestroy(): void {
    this.refreshSubscription?.unsubscribe();
  }

  get filteredTickets(): Ticket[] {
    const query = this.searchTerm.trim().toLowerCase();

    return this.tickets.filter((ticket) => {
      const matchesSearch = !query || [
        ticket.ticket_id,
        ticket.ticket_name,
        ticket.organization_name,
        ticket.requester
      ].some((value) =>
        String(value ?? '').toLowerCase().includes(query)
      );

      const matchesOrganization =
        !this.selectedOrganization ||
        ticket.organization_name === this.selectedOrganization;

      const matchesStatus =
        !this.selectedStatus ||
        this.statusKey(ticket.status) === this.selectedStatus;

      const matchesPriority =
        !this.selectedPriority ||
        this.priorityKey(ticket.priority) === this.selectedPriority;

      return matchesSearch &&
        matchesOrganization &&
        matchesStatus &&
        matchesPriority;
    });
  }

  get totalPages(): number {
    return Math.ceil(this.filteredTickets.length / this.pageSize);
  }

  get paginatedTickets(): Ticket[] {
    const startIndex = (this.currentPage - 1) * this.pageSize;

    return this.filteredTickets.slice(
      startIndex,
      startIndex + this.pageSize
    );
  }

  get pageNumbers(): number[] {
    return Array.from(
      { length: this.totalPages },
      (_, index) => index + 1
    );
  }

  get startItem(): number {
    return this.filteredTickets.length === 0
      ? 0
      : (this.currentPage - 1) * this.pageSize + 1;
  }

  get endItem(): number {
    return Math.min(
      this.currentPage * this.pageSize,
      this.filteredTickets.length
    );
  }

  loadTickets(): void {
    if (this.loading) {
      this.refreshPending = true;
      return;
    }

    this.loading = true;
    this.error = '';

    this.ticketService.getSuperAdminTickets().subscribe({
      next: (tickets) => {
        this.loading = false;

        if (Array.isArray(tickets)) {
          this.tickets = tickets;
          this.updateFilterOptions();

          if (this.currentPage > this.totalPages) {
            this.currentPage = Math.max(1, this.totalPages);
          }
        } else {
          this.error = 'Unexpected response from the tickets API.';
        }

        this.cdr.detectChanges();
        this.processPendingRefresh();
      },
      error: (error: unknown) => {
        this.loading = false;
        this.error = this.getErrorMessage(error);

        this.cdr.detectChanges();
        this.processPendingRefresh();
      }
    });
  }

  private processPendingRefresh(): void {
    if (this.refreshPending) {
      this.refreshPending = false;
      this.loadTickets();
    }
  }

  onFiltersChanged(): void {
    this.currentPage = 1;
  }

  changePage(page: number): void {
    if (page < 1 || page > this.totalPages) {
      return;
    }

    this.currentPage = page;
  }

  previousPage(): void {
    this.changePage(this.currentPage - 1);
  }

  nextPage(): void {
    this.changePage(this.currentPage + 1);
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.selectedOrganization = '';
    this.selectedStatus = '';
    this.selectedPriority = '';
    this.currentPage = 1;
  }

  statusKey(status: string | null | undefined): string {
    return (status ?? '')
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, '-');
  }

  priorityKey(priority: string | null | undefined): string {
    return (priority ?? '').trim().toLowerCase();
  }

  statusLabel(status: string | null | undefined): string {
    return this.statusKey(status)
      .replace(/-/g, ' ')
      .toUpperCase() || '—';
  }

  priorityLabel(priority: string | null | undefined): string {
    return this.priorityKey(priority).toUpperCase() || '—';
  }

  trackByTicket(_index: number, ticket: Ticket): number {
    return ticket.id;
  }

  private updateFilterOptions(): void {
    this.organizationOptions = this.uniqueOptions(
      this.tickets.map((ticket) => ticket.organization_name)
    );

    this.statusOptions = this.uniqueOptions(
      this.tickets.map((ticket) => this.statusKey(ticket.status))
    );

    this.priorityOptions = this.uniqueOptions(
      this.tickets.map((ticket) => this.priorityKey(ticket.priority))
    );

    if (!this.organizationOptions.includes(this.selectedOrganization)) {
      this.selectedOrganization = '';
    }

    if (!this.statusOptions.includes(this.selectedStatus)) {
      this.selectedStatus = '';
    }

    if (!this.priorityOptions.includes(this.selectedPriority)) {
      this.selectedPriority = '';
    }
  }

  private uniqueOptions(values: (string | null)[]): string[] {
    const populatedValues = values.filter(
      (value): value is string => Boolean(value)
    );

    return [...new Set(populatedValues)].sort(
      (a, b) => a.localeCompare(b)
    );
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 0:
          return 'Cannot connect to Django. Check that the backend is running.';
        case 401:
          return 'Your session has expired. Please log in again.';
        case 403:
          return 'You do not have permission to view tickets across organizations.';
        case 404:
          return 'The Super Admin tickets endpoint was not found.';
        default:
          return 'Unable to load tickets.';
      }
    }

    return error instanceof Error
      ? error.message
      : 'Unable to load tickets.';
  }
}
