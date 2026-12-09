import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Subject, interval, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';

import { AuthService } from '../../services/auth.service';
import { ApiErrorService } from '../../services/api-error.service';
import { OrganizationContextService } from '../../services/organization-context.service';
import { Ticket } from '../../models/tickets.model';
import { environment } from '../../../../environments/environment';

interface TicketActivity {
  id: number;
  ticket: string | null;
  performed_by: string | null;
  action: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  description: string;
  result: string;
  created_at: string;
}

interface DashboardOverviewResponse {
  tickets?: Ticket[] | { results?: Ticket[] };
  teams?: any[] | { results?: any[] };
  kb_articles?: any[] | { results?: any[] };
  users?: any[] | { results?: any[] };
  activities?: TicketActivity[] | { results?: TicketActivity[] };
  api_monitoring?: any;
  tickets_pagination?: any;
  users_pagination?: any;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class Dashboard implements OnInit, OnDestroy {
  user: any = null;
  switchingToSuperadmin = false;

  tickets: Ticket[] = [];
  teams: any[] = [];
  kbArticles: any[] = [];
  totalUsers = 0;
  kpis: any = null;
  ticketsPagination: any = null;
  usersPagination: any = null;
  auditActivities: TicketActivity[] = [];

  loading = true;
  errorMessage = '';

  ticketsLoading = true;
  teamsLoading = true;
  kbArticlesLoading = true;
  usersLoading = true;
  activitiesLoading = true;

  ticketsError = '';
  teamsError = '';
  kbArticlesError = '';
  usersError = '';
  activitiesError = '';

  // API monitoring properties are retained for template compatibility.
  apiMonitoring: any = null;
  apiMonitoringLoading = true;
  apiMonitoringError = '';

  dashboardLastUpdated: Date | null = null;

  private readonly destroy$ = new Subject<void>();
  private requestInProgress = false;

  private readonly overviewUrl =
    `${environment.apiUrl}/dashboard/overview/`;
  private readonly kpiUrl = `${environment.apiUrl}/kpis/`;
  private readonly apiMonitoringUrl = `${environment.apiUrl}/api-monitoring/`;

  constructor(
    private authService: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private http: HttpClient,
    private apiErrorService: ApiErrorService,
    private organizationContextService: OrganizationContextService
  ) {}

  ngOnInit(): void {
  this.user = this.authService.getUser();

  // Initial dashboard data load.
  this.loadDashboardData();

  // Automatically refresh dashboard data every 20 minutes.
  interval(1200000)
    .pipe(takeUntil(this.destroy$))
    .subscribe(() => {
      if (!this.authService.isLoggedIn()) {
        return;
      }


      this.loadDashboardData();
    });
}

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Loads all Dashboard data through one HTTP request.
   * No separate tickets, teams, users, KB, activity, or monitoring
   * requests are made by this component.
   */
  loadDashboardData(): void {
    if (this.requestInProgress) {
      return;
    }
    const isInitialLoad = this.dashboardLastUpdated === null;
    this.requestInProgress = true;

    // Use the full-page loader only for the first load. Background refreshes
    // keep the existing dashboard visible and update it when requests finish.
    if (isInitialLoad) {
      this.loading = true;
      this.ticketsLoading = true;
      this.teamsLoading = true;
      this.kbArticlesLoading = true;
      this.usersLoading = true;
      this.activitiesLoading = true;
      this.apiMonitoringLoading = true;
    }

    this.errorMessage = '';
    this.ticketsError = '';
    this.teamsError = '';
    this.kbArticlesError = '';
    this.usersError = '';
    this.activitiesError = '';
    this.apiMonitoringError = '';

    forkJoin({
      overview: this.http.get<DashboardOverviewResponse>(this.overviewUrl),
      kpis: this.http.get<any>(this.kpiUrl).pipe(catchError(() => of(null))),
      apiMonitoring: this.http.get<any>(this.apiMonitoringUrl).pipe(catchError(() => of(null)))
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: { overview: DashboardOverviewResponse; kpis: any; apiMonitoring: any }) => {
          const overview = response.overview;
          const tickets = this.toArray<Ticket>(overview?.tickets);
          const teams = this.toArray<any>(overview?.teams);
          const articles = this.toArray<any>(overview?.kb_articles);
          const users = this.toArray<any>(overview?.users);
          const activities = this.toArray<TicketActivity>(
            overview?.activities
          );

          this.tickets = tickets;
          this.teams = teams;
          this.kbArticles = articles;

          this.kpis = response.kpis ?? null;
          this.ticketsPagination = overview?.tickets_pagination ?? null;
          this.usersPagination = overview?.users_pagination ?? null;
          this.totalUsers = Number(
            response.kpis?.users?.active ??
            this.filterDashboardUsers(users).length
          );

          this.auditActivities = this.getRecentActivities(activities);

          this.apiMonitoring = response.apiMonitoring ?? null;

          this.ticketsLoading = false;
          this.teamsLoading = false;
          this.kbArticlesLoading = false;
          this.usersLoading = false;
          this.activitiesLoading = false;
          this.apiMonitoringLoading = false;

          this.dashboardLastUpdated = new Date();
          this.loading = false;
          this.requestInProgress = false;

          this.cdr.detectChanges();
        },

        error: (error: any) => {
          const message = this.getSharedErrorMessage(
            error,
            'Unable to load dashboard data. Please try again.'
          );

          this.errorMessage = message;

          this.ticketsError = message;
          this.teamsError = message;
          this.kbArticlesError = message;
          this.usersError = message;
          this.activitiesError = message;
          this.apiMonitoringError = message;

          this.ticketsLoading = false;
          this.teamsLoading = false;
          this.kbArticlesLoading = false;
          this.usersLoading = false;
          this.activitiesLoading = false;
          this.apiMonitoringLoading = false;

          this.loading = false;
          this.requestInProgress = false;

          // Keep previously displayed data if a refresh fails.
          this.cdr.detectChanges();
        }
      });
  }

  /**
   * Handles both regular arrays and Django REST Framework paginated results.
   */
  private toArray<T>(
    value: T[] | { results?: T[] } | null | undefined
  ): T[] {
    if (Array.isArray(value)) {
      return value;
    }

    if (value && Array.isArray(value.results)) {
      return value.results;
    }

    return [];
  }

  refreshDashboard(): void {
    this.loadDashboardData();
  }

  /**
   * Existing retry methods are retained for HTML template compatibility.
   * Each retry uses the same aggregated endpoint.
   */
  loadTickets(): void {
    this.loadDashboardData();
  }

  loadTeams(): void {
    this.loadDashboardData();
  }

  loadKbArticles(): void {
    this.loadDashboardData();
  }

  loadUsers(): void {
    this.loadDashboardData();
  }

  loadAuditActivities(): void {
    this.loadDashboardData();
  }

  loadApiMonitoring(): void {
    this.loadDashboardData();
  }

  get username(): string {
    return (
      this.user?.Username ||
      this.user?.username ||
      'Admin'
    );
  }

  private normalizeStatus(status: unknown): string {
    return String(status ?? '')
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
  }

  get openTickets(): number {
    return Number(this.kpis?.tickets?.open ?? this.tickets.filter(
      ticket => this.normalizeStatus(ticket.status) === 'open'
    ).length);
  }

  get inProgressTickets(): number {
    return Number(this.kpis?.tickets?.in_progress ?? this.tickets.filter(
      ticket => this.normalizeStatus(ticket.status) === 'in_progress'
    ).length);
  }

  get resolvedTickets(): number {
    return Number(this.kpis?.tickets?.resolved ?? this.tickets.filter(
      ticket => this.normalizeStatus(ticket.status) === 'resolved'
    ).length);
  }

  get CriticalTickets(): number {
    return Number(this.kpis?.tickets?.critical ?? this.tickets.filter(
      ticket =>
        String(ticket.priority ?? '').trim().toLowerCase() === 'critical'
    ).length);
  }

  get totalTickets(): number {
    return Number(this.kpis?.tickets?.total ?? this.tickets.length);
  }

  get totalTeams(): number {
    return Number(this.kpis?.teams?.total ?? this.teams.length);
  }

  get totalKbArticles(): number {
    return Number(this.kpis?.knowledge_base?.published ?? this.kbArticles.filter(
      article =>
        String(article.status || '').toLowerCase().trim() === 'published'
    ).length);
  }

  get recentTickets(): Ticket[] {
    const getTimestamp = (ticket: Ticket): number => {
      const record = ticket as Ticket & {
        created_at?: string | null;
        updated_at?: string | null;
      };

      const date = record.created_at || record.updated_at;

      if (!date) {
        return 0;
      }

      const timestamp = new Date(date).getTime();

      return Number.isFinite(timestamp) ? timestamp : 0;
    };

    return [...this.tickets]
      .sort(
        (a, b) => getTimestamp(b) - getTimestamp(a)
      )
      .slice(0, 5);
  }

  private getRecentActivities(
    activities: TicketActivity[]
  ): TicketActivity[] {
    return [...activities]
      .sort((a, b) => {
        const dateA = new Date(a.created_at || '').getTime();
        const dateB = new Date(b.created_at || '').getTime();

        return (
          (Number.isFinite(dateB) ? dateB : 0) -
          (Number.isFinite(dateA) ? dateA : 0)
        );
      })
      .slice(0, 5);
  }

  /**
   * Applies organization filtering before counting users.
   * Displays active non-admin users and the currently logged-in admin,
   * if that admin is included in the response.
   */
  private filterDashboardUsers(users: any[]): any[] {
    const organizationFilteredUsers =
      this.organizationContextService.filterRecords(users);

    const activeUsers = organizationFilteredUsers.filter(
      item =>
        item?.is_active === true ||
        item?.Is_Active === true
    );

    const nonAdminUsers = activeUsers.filter(
      item =>
        String(item?.role ?? item?.Role ?? '')
          .trim()
          .toLowerCase() !== 'admin'
    );

    const adminUsers = activeUsers.filter(
      item =>
        String(item?.role ?? item?.Role ?? '')
          .trim()
          .toLowerCase() === 'admin'
    );

    const currentUser = this.authService.getUser() || this.user;

    const currentId =
      currentUser?.id ??
      currentUser?.ID ??
      currentUser?.Id ??
      currentUser?.user_id ??
      currentUser?.userId ??
      currentUser?.['User Id'] ??
      null;

    const currentUsername = String(
      currentUser?.username ??
      currentUser?.Username ??
      currentUser?.user_name ??
      currentUser?.userName ??
      ''
    ).trim().toLowerCase();

    const currentEmail = String(
      currentUser?.email ??
      currentUser?.Email ??
      currentUser?.email_address ??
      ''
    ).trim().toLowerCase();

    const matchingAdmin = adminUsers.find(admin => {
      const adminId =
        admin?.id ??
        admin?.ID ??
        admin?.Id ??
        admin?.user_id ??
        admin?.userId ??
        admin?.['User Id'] ??
        null;

      const adminUsername = String(
        admin?.username ?? admin?.Username ?? ''
      ).trim().toLowerCase();

      const adminEmail = String(
        admin?.email ?? admin?.Email ?? ''
      ).trim().toLowerCase();

      const idMatches =
        currentId !== null &&
        currentId !== undefined &&
        adminId !== null &&
        adminId !== undefined &&
        String(currentId) === String(adminId);

      return (
        idMatches ||
        (!!currentUsername && adminUsername === currentUsername) ||
        (!!currentEmail && adminEmail === currentEmail)
      );
    });

    return matchingAdmin
      ? [matchingAdmin, ...nonAdminUsers]
      : nonAdminUsers;
  }

  private getSharedErrorMessage(
    error: any,
    fallback: string
  ): string {
    if (error?.status === 401) {
      return 'Your session has expired. Please log in again.';
    }

    if (error?.status === 403) {
      return 'You do not have permission to view this dashboard data.';
    }

    if (error?.status === 0) {
      return 'Unable to connect to the server. Check your connection.';
    }

    const message = this.apiErrorService.getErrorMessage(error);

    return message &&
      message !== 'An unexpected error occurred. Please try again.'
      ? message
      : fallback;
  }

  /**
   * Only an Admin whose superuser flag is explicitly true can switch portals.
   */
  get canSwitchToSuperadmin(): boolean {
    const currentUser = this.authService.getUser() || this.user;
    const role = String(currentUser?.Role ?? currentUser?.role ?? '')
      .trim()
      .toLowerCase()
      .replace(/[ _-]+/g, '');

    const isSuperuser =
      currentUser?.is_superuser === true ||
      currentUser?.['Is SuperUser'] === true ||
      currentUser?.['Is Superuser'] === true;

    return role === 'admin' && isSuperuser;
  }

  async switchToSuperadmin(): Promise<void> {
    if (!this.canSwitchToSuperadmin || this.switchingToSuperadmin) {
      return;
    }

    const confirmation = await Swal.fire({
      title: 'Switch to SuperAdmin?',
      text: 'You will leave the Admin Dashboard and open the SuperAdmin Portal.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, switch',
      cancelButtonText: 'Stay in Admin',
      reverseButtons: true,
      focusCancel: true,
      buttonsStyling: true,
      confirmButtonColor: '#7c3aed',
      cancelButtonColor: '#64748b',
      allowOutsideClick: false,
      allowEscapeKey: true
    });

    if (!confirmation.isConfirmed) {
      return;
    }

    this.switchingToSuperadmin = true;
    this.errorMessage = '';
    this.cdr.detectChanges();

    this.authService.switchSessionContext('SUPERUSER').subscribe({
      next: () => {
        this.switchingToSuperadmin = false;
        this.cdr.detectChanges();

        this.router.navigateByUrl('/super-admin').then((navigated) => {
          if (!navigated) {
            this.errorMessage = 'Your session switched, but the SuperAdmin Portal could not be opened. Refresh the page or sign in again.';
          }
          this.cdr.detectChanges();
        }).catch((error: unknown) => {
          console.error('Superadmin portal navigation failed:', error);
          this.errorMessage = 'Your session switched, but the SuperAdmin Portal could not be opened. Refresh the page or sign in again.';
          this.cdr.detectChanges();
        });
      },
      error: (error: any) => {
        this.switchingToSuperadmin = false;
        this.errorMessage =
          error?.error?.Error ||
          error?.error?.detail ||
          'Unable to switch to SuperAdmin. Your current Admin session is unchanged.';
        this.cdr.detectChanges();
      }
    });
  }

  openTicket(id: number): void {
    this.router.navigate(['/ticket', id]);
  }

  goToTickets(): void {
    this.router.navigate(['/tickets']);
  }
}