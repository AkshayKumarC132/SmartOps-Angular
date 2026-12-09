import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { Subject, interval } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { AuthService } from '../../services/auth.service';
import { ApiErrorService } from '../../services/api-error.service';
import { Ticket } from '../../models/tickets.model';
import { TeamMemberDashboardService } from '../../services/team-member-dashboard.service';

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

interface TeamMemberDashboardResponse {
  tickets?: {
    total?: number;
    open?: number;
    assigned?: number;
    in_progress?: number;
    resolved?: number;
    closed?: number;
    critical?: number;
    status_breakdown?: Array<{ status: string; count: number }>;
  };
  team_list?: any[];
  knowledge_base?: { published?: number };
  kb_articles?: any[];
  recent_tickets?: Ticket[] | { results?: Ticket[] };
  recent_activities?: TicketActivity[] | { results?: TicketActivity[] };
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

  tickets: Ticket[] = [];
  ticketSummary: NonNullable<TeamMemberDashboardResponse['tickets']> = {};
  teams: any[] = [];
  kbArticles: any[] = [];
  totalUsers = 0;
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

  constructor(
    private authService: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private dashboardService: TeamMemberDashboardService,
    private apiErrorService: ApiErrorService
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
   * Loads dashboard data through the Team Member Dashboard overview endpoint.
   * The backend overview response contains the dashboard's ticket summary,
   * recent tickets, member teams, published article metadata and recent activity.
   * Notifications are loaded separately by NotificationService.
   */
  loadDashboardData(): void {
    if (this.requestInProgress) return;

    this.requestInProgress = true;
    this.loading = this.dashboardLastUpdated === null;
    this.errorMessage = '';
    this.ticketsLoading = this.teamsLoading = this.kbArticlesLoading = true;
    this.activitiesLoading = true;
    this.ticketsError = this.teamsError = this.kbArticlesError = '';
    this.activitiesError = '';

    this.dashboardService.getOverview()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response: TeamMemberDashboardResponse) => {
          const overview = response || {};

          this.ticketSummary = overview.tickets || {};
          this.tickets = this.toArray<Ticket>(overview.recent_tickets as any);
          this.teams = this.toArray<any>(overview.team_list as any);
          this.kbArticles = this.toArray<any>(overview.kb_articles as any);
          this.auditActivities = this.getRecentActivities(
            this.toArray<TicketActivity>(overview.recent_activities as any)
          );

          this.totalUsers = 0; // Team Member dashboard intentionally has no user KPI.
          this.apiMonitoring = null;
          this.ticketsLoading = this.teamsLoading = this.kbArticlesLoading = false;
          this.activitiesLoading = false;
          this.usersLoading = false;
          this.apiMonitoringLoading = false;
          this.dashboardLastUpdated = new Date();
          this.loading = false;
          this.requestInProgress = false;
          this.cdr.detectChanges();
        },
        error: error => {
          this.errorMessage = this.getSharedErrorMessage(
            error,
            'Unable to load dashboard data. Please try again.'
          );
          this.ticketsLoading = this.teamsLoading = this.kbArticlesLoading = false;
          this.activitiesLoading = false;
          this.loading = false;
          this.requestInProgress = false;
          this.cdr.detectChanges();
        }
      });
  }

  private toArray<T>(value: any, keys: string[] = []): T[] {
    if (Array.isArray(value)) return value as T[];
    if (Array.isArray(value?.results)) return value.results as T[];
    for (const key of keys) {
      if (Array.isArray(value?.[key])) return value[key] as T[];
      if (Array.isArray(value?.[key]?.results)) return value[key].results as T[];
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
      'Team Member'
    );
  }

  private normalizeStatus(status: unknown): string {
    return String(status ?? '')
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
  }

  get openTickets(): number {
    return Number(this.ticketSummary.open ?? 0);
  }

  get inProgressTickets(): number {
    return Number(this.ticketSummary.in_progress ?? 0);
  }

  get resolvedTickets(): number {
    return Number(this.ticketSummary.resolved ?? 0);
  }

  get CriticalTickets(): number {
    return Number(this.ticketSummary.critical ?? 0);
  }

  get totalTickets(): number {
    return Number(this.ticketSummary.total ?? 0);
  }

  get assignedTickets(): number {
    return Number(this.ticketSummary.assigned ?? 0);
  }

  get totalTeams(): number {
    return this.teams.length;
  }

  get teamNames(): string {
    return this.teams
      .map(team => String(team?.team_name ?? team?.name ?? '').trim())
      .filter(name => !!name)
      .join(', ');
  }

  get totalKbArticles(): number {
  return this.kbArticles.filter(
    article =>
      String(article.status || '').toLowerCase().trim() === 'published'
  ).length;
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
    const activeUsers = users.filter(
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

  openTicket(id: number): void {
    this.router.navigate(['/team-member/ticket', id]);
  }

  goToAuditLog(): void {
    this.router.navigate(['/team-member/audit-log']);
  }

  goToTickets(): void {
    this.router.navigate(['/team-member/tickets']);
  }
}