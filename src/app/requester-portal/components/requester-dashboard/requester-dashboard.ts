import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subject, interval } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { AuthService } from '../../services/auth.service';
import {
  RequesterDashboardService,
  RequesterDashboardOverview
} from '../../services/requester-dashboard.service';

@Component({
  selector: 'app-requester-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './requester-dashboard.html',
  styleUrl: './requester-dashboard.css'
})
export class RequesterDashboard implements OnInit, OnDestroy {
  user: any = null;
  overview: RequesterDashboardOverview | null = null;

  loading = true;
  errorMessage = '';
  dashboardLastUpdated: Date | null = null;

  private readonly destroy$ = new Subject<void>();
  private requestInProgress = false;

  constructor(
    private readonly authService: AuthService,
    private readonly dashboardService: RequesterDashboardService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.user = this.authService.getUser();
    this.loadDashboardData();

    // Match the existing Team Member dashboard refresh cadence.
    interval(1200000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.authService.isLoggedIn()) {
          this.loadDashboardData();
        }
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadDashboardData(): void {
    if (this.requestInProgress) return;

    this.requestInProgress = true;
    this.loading = this.dashboardLastUpdated === null;
    this.errorMessage = '';

    this.dashboardService.getOverview()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: response => {
          this.overview = response || null;
          this.dashboardLastUpdated = new Date();
          this.loading = false;
          this.requestInProgress = false;
          this.cdr.detectChanges();
        },
        error: error => {
          this.errorMessage = this.getErrorMessage(error);
          this.loading = false;
          this.requestInProgress = false;
          this.cdr.detectChanges();
        }
      });
  }

  refreshDashboard(): void {
    this.loadDashboardData();
  }

  get username(): string {
    return this.user?.Username || this.user?.username || 'Requester';
  }

  get ticketSummary(): RequesterDashboardOverview['tickets'] {
    return this.overview?.tickets || {
      total: 0,
      open: 0,
      assigned: 0,
      in_progress: 0,
      resolved: 0,
      closed: 0,
      critical: 0,
      status_breakdown: []
    };
  }

  get openTickets(): number { return Number(this.ticketSummary.open || 0); }
  get assignedTickets(): number { return Number(this.ticketSummary.assigned || 0); }
  get inProgressTickets(): number { return Number(this.ticketSummary.in_progress || 0); }
  get resolvedTickets(): number { return Number(this.ticketSummary.resolved || 0); }
  get closedTickets(): number { return Number(this.ticketSummary.closed || 0); }
  get criticalTickets(): number { return Number(this.ticketSummary.critical || 0); }
  get totalTickets(): number { return Number(this.ticketSummary.total || 0); }

  get recentTickets(): any[] {
    return Array.isArray(this.overview?.recent_tickets)
      ? this.overview!.recent_tickets
      : [];
  }

  get recentActivities(): any[] {
    return Array.isArray(this.overview?.recent_activities)
      ? this.overview!.recent_activities
      : [];
  }

  formatStatus(value: unknown): string {
    return String(value ?? '')
      .trim()
      .replace(/_/g, ' ')
      .toUpperCase();
  }

  private getErrorMessage(error: any): string {
    if (error?.status === 401) {
      return 'Your session has expired. Please log in again.';
    }
    if (error?.status === 403) {
      return 'Your account is not allowed to view this requester dashboard.';
    }
    if (error?.status === 0) {
      return 'Unable to connect to SmartOps. Check that the backend is running.';
    }
    return 'Unable to load requester dashboard data. Please try again.';
  }
}
