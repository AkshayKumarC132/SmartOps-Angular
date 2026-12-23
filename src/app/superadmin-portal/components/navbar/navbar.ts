
import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  Output,
  OnDestroy,
  OnInit
} from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { AsyncPipe } from '@angular/common';

import { NotificationService } from '../../services/notification';
import { AuthService } from '../../services/auth';
import { Subscription, catchError, EMPTY, startWith, switchMap, timer } from 'rxjs';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [AsyncPipe],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css'
})
export class Navbar implements OnInit, OnDestroy {

  loggingOut = false;
  logoutError = '';
  private unreadPolling?: Subscription;

  ngOnInit(): void {
    this.unreadPolling = timer(0, 30000).pipe(
      switchMap(() => this.notificationService.getUnreadCount().pipe(
        catchError(() => EMPTY)
      ))
    ).subscribe();
  }

  ngOnDestroy(): void {
    this.unreadPolling?.unsubscribe();
  }

  // Receive sidebar state from parent layout
  @Input() sidebarOpen = true;

  // Notify parent when sidebar toggle is clicked
  @Output() sidebarToggle = new EventEmitter<void>();

  constructor(
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly changeDetector: ChangeDetectorRef,
    public readonly notificationService: NotificationService
  ) {}

  // Dynamic profile initial
  get profileInitial(): string {
    const user = this.authService.getUser();

    const name = user?.Username || '';

    return name.trim()
      ? name.trim().charAt(0).toUpperCase()
      : 'U';
  }

  // Sidebar open / close
  toggleSidebar(): void {
    this.sidebarToggle.emit();
  }

  // Dynamic sidebar icon state
  get isSidebarExpanded(): boolean {
    return this.sidebarOpen;
  }

  // Open notifications
  openNotifications(): void {
    void this.router.navigate(['/super-admin/notifications']);
  }

  // Open profile settings
  openSettings(): void {
    void this.router.navigate(['/super-admin/settings']);
  }

  // Logout
  logout(): void {
    if (this.loggingOut) {
      return;
    }

    this.loggingOut = true;
    this.logoutError = '';

    this.authService.logoutSession().subscribe({
      next: () => {
        this.loggingOut = false;

        this.changeDetector.markForCheck();

        void this.router.navigateByUrl('/login', {
          replaceUrl: true
        });
      },

      error: (error: unknown) => {
        this.loggingOut = false;

        const backendMessage =
          error instanceof HttpErrorResponse
            ? error.error?.Error
            : undefined;

        this.logoutError =
          typeof backendMessage === 'string'
            ? backendMessage
            : error instanceof Error
              ? error.message
              : 'Could not log out. Please try again.';

        this.changeDetector.markForCheck();
      }
    });
  }
}
