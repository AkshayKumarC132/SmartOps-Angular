
import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Output
} from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { AsyncPipe } from '@angular/common';

import { NotificationService } from '../../services/notification';
import { AuthService } from '../../services/auth';

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [AsyncPipe],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
})
export class Navbar {

  loggingOut = false;
  logoutError = '';

  // Communicate with parent layout
  @Output() sidebarToggle = new EventEmitter<void>();

  constructor(
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly changeDetector: ChangeDetectorRef,
    public readonly notificationService: NotificationService,
  ) {}
  get profileInitial(): string {
  const user = this.authService.getUser();

  const name = user?.Username?.trim();

  return name
    ? name.charAt(0).toUpperCase()
    : 'U';
}

  // Hamburger: Open / Close sidebar
  toggleSidebar(): void {
    this.sidebarToggle.emit();
  }

  // Bell: Notifications page
  openNotifications(): void {
    void this.router.navigate(['/super-admin/notifications']);
  }

  // S avatar: Settings page
  openSettings(): void {
    void this.router.navigate(['/super-admin/settings']);
  }

  // Existing logout functionality
  logout(): void {
    if (this.loggingOut) return;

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
      },
    });
  }
}
