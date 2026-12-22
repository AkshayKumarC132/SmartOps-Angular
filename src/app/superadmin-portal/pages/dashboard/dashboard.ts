
import { environment } from '../../../../environments/environment';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders
} from '@angular/common/http';
import { RouterLink, Router } from '@angular/router';
import {
  OrganizationRequestService,
  type OrganizationRequest
} from '../../services/organization-request';
import { AuthService } from '../../services/auth';
import Swal from 'sweetalert2';

interface DashboardStats {
  total_organizations: number;
  total_users: number;
  total_tickets: number;
  open_tickets: number;
  urgent_tickets: number;
  pending_requests: number | null;
}

interface Organization {
  id: number;
  name: string;
  slug: string;
  is_active: boolean;
  ai_enabled: boolean;
}

interface RecentTicket {
  id: number;
  ticket_id: string;
  ticket_name: string;
  status: string;
  requester: string | null;
  team: string | null;
  organization_name: string | null;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class Dashboard implements OnInit {

  // Logged-in user details
  user: any = null;

  // Dynamic last updated time
  dashboardLastUpdated: Date | null = null;

  stats: DashboardStats | null = null;
  loadingStats = true;
  statsError = '';

  organizations: Organization[] = [];
  organizationsLoading = true;
  organizationsError = '';

  recentTickets: RecentTicket[] = [];
  recentTicketsLoading = true;
  recentTicketsError = '';

  pendingRequests: OrganizationRequest[] = [];
  pendingRequestsLoading = true;
  pendingRequestsError = '';

  private readonly statsApiUrl =
    environment.apiUrl + '/super_admin_dashboard/stats/';

  private readonly organizationsApiUrl =
    environment.apiUrl + '/organizations/';

  private readonly recentTicketsApiUrl =
    environment.apiUrl + '/super_admin_dashboard/recent-tickets/';

  constructor(
    private readonly http: HttpClient,
    private readonly cdr: ChangeDetectorRef,
    private readonly organizationRequestService: OrganizationRequestService,
    private readonly authService: AuthService,
    private readonly router: Router
  ) {}

  // Initial dashboard loading
  ngOnInit(): void {
    this.user = this.authService.getUser();
    this.refreshDashboard();
  }

  // Dynamic logged-in username
  get username(): string {
    const currentUser = this.authService.getUser() || this.user;

    return (
      currentUser?.username ||
      currentUser?.Username ||
      currentUser?.user_name ||
      currentUser?.userName ||
      'Super Admin'
    );
  }

  // Refresh all dashboard sections
  refreshDashboard(): void {
    this.loadDashboardStats();
    this.loadOrganizations();
    this.loadRecentTickets();
    this.loadPendingRequests();
  }

  // Switch to Admin Dashboard
  switchToAdmin(): void {
    Swal.fire({
      title: 'Switch to Admin?',
      text: 'Are you sure you want to switch to the Admin Dashboard?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, switch',
      cancelButtonText: 'Stay in Super Admin',
      confirmButtonColor: '#6655e8',
      cancelButtonColor: '#64748b',
      reverseButtons: true,
      allowOutsideClick: false
    }).then((result) => {

      if (result.isConfirmed) {
        this.statsError = '';

        this.authService.switchSessionContext('ADMIN').subscribe({
          next: () => {
            this.router.navigateByUrl('/dashboard');
          },
          error: (error: HttpErrorResponse) => {
            this.statsError =
              error.error?.Error ||
              error.error?.detail ||
              'Admin access requires an assigned active organization and Admin role.';

            this.cdr.detectChanges();
          }
        });
      }

    });
  }

  // Load dashboard statistics
  loadDashboardStats(): void {
    this.loadingStats = true;
    this.statsError = '';

    const headers = this.getHeaders();

    if (!headers) {
      this.loadingStats = false;
      this.stats = null;
      this.statsError = 'Please log in again to view dashboard statistics.';
      this.cdr.detectChanges();
      return;
    }

    this.http.get<DashboardStats>(this.statsApiUrl, { headers }).subscribe({
      next: (data) => {

        this.stats = {
          total_organizations: Number(data.total_organizations ?? 0),
          total_users: Number(data.total_users ?? 0),
          total_tickets: Number(data.total_tickets ?? 0),
          open_tickets: Number(data.open_tickets ?? 0),
          urgent_tickets: Number(data.urgent_tickets ?? 0),
          pending_requests:
            data.pending_requests == null
              ? null
              : Number(data.pending_requests)
        };

        // Update timestamp after successful statistics response
        this.dashboardLastUpdated = new Date();

        this.loadingStats = false;
        this.cdr.detectChanges();
      },

      error: (error: HttpErrorResponse) => {
        this.stats = null;
        this.loadingStats = false;
        this.statsError = this.getErrorMessage(error, 'dashboard statistics');
        this.cdr.detectChanges();
      }
    });
  }

  // Load organizations
  loadOrganizations(): void {
    this.organizationsLoading = true;
    this.organizationsError = '';
    this.organizations = [];

    const headers = this.getHeaders();

    if (!headers) {
      this.organizationsLoading = false;
      this.organizationsError = 'Please log in again to view organizations.';
      this.cdr.detectChanges();
      return;
    }

    this.http.get<Organization[]>(this.organizationsApiUrl, { headers }).subscribe({
      next: (data) => {

        if (Array.isArray(data)) {
          this.organizations = data;
        } else {
          this.organizationsError =
            'Unexpected organizations API response.';
        }

        this.organizationsLoading = false;
        this.cdr.detectChanges();
      },

      error: (error: HttpErrorResponse) => {
        this.organizationsLoading = false;
        this.organizationsError = this.getErrorMessage(error, 'organizations');
        this.cdr.detectChanges();
      }
    });
  }

  // Load recent tickets
  loadRecentTickets(): void {
    this.recentTicketsLoading = true;
    this.recentTicketsError = '';
    this.recentTickets = [];

    const headers = this.getHeaders();

    if (!headers) {
      this.recentTicketsLoading = false;
      this.recentTicketsError = 'Please log in again to view recent tickets.';
      this.cdr.detectChanges();
      return;
    }

    this.http.get<RecentTicket[]>(this.recentTicketsApiUrl, { headers }).subscribe({
      next: (data) => {

        if (Array.isArray(data)) {
          this.recentTickets = data;
        } else {
          this.recentTicketsError =
            'Unexpected recent tickets API response.';
        }

        this.recentTicketsLoading = false;
        this.cdr.detectChanges();
      },

      error: (error: HttpErrorResponse) => {
        this.recentTicketsLoading = false;
        this.recentTicketsError =
          this.getErrorMessage(error, 'recent tickets');

        this.cdr.detectChanges();
      }
    });
  }

  // Load pending organization requests
  loadPendingRequests(): void {
    this.pendingRequestsLoading = true;
    this.pendingRequestsError = '';

    this.organizationRequestService.getRequests().subscribe({
      next: (requests) => {

        this.pendingRequests = requests.filter(
          request => request.status === 'PENDING'
        );

        this.pendingRequestsLoading = false;
        this.cdr.detectChanges();
      },

      error: (error: HttpErrorResponse) => {
        this.pendingRequests = [];
        this.pendingRequestsLoading = false;

        this.pendingRequestsError = this.getErrorMessage(
          error,
          'pending organization requests'
        );

        this.cdr.detectChanges();
      }
    });
  }

  // Get authentication headers
  private getHeaders(): HttpHeaders | null {
    const token = localStorage.getItem('access_token');

    if (!token) {
      return null;
    }

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }

  // Handle API errors
  private getErrorMessage(
    error: HttpErrorResponse,
    resource: string
  ): string {

    if (error.status === 401) {
      return 'Session expired. Please log in again.';
    }

    if (error.status === 403) {
      return `You do not have permission to view ${resource}.`;
    }

    if (error.status === 0) {
      return 'Cannot connect to Django. Check the backend and CORS configuration.';
    }

    return `Unable to load ${resource}.`;
  }

}
