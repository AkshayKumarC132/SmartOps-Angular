import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notifications.service';
import { Subscription, finalize } from 'rxjs';

@Component({
  selector: 'app-requester-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './requester-layout.html',
  styleUrl: './requester-layout.css'
})
export class RequesterLayout implements OnInit, OnDestroy {
  user: any = null;
  sidebarCollapsed = false;
  isLoggingOut = false;
  notificationCount = 0;
  private notificationSubscription?: Subscription;

  constructor(
    private authService: AuthService,
    private router: Router,
    private notificationService: NotificationService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.user = this.authService.getUser();
    this.notificationSubscription = this.notificationService.unreadCount$.subscribe(count => {
      this.notificationCount = count;
      this.cdr.markForCheck();
    });
    if (this.authService.isLoggedIn()) {
      this.notificationService.connectWebSocket();
    }
  }

  openNotifications(): void {
    void this.router.navigateByUrl('/requester/notifications');
  }

  openProfile(): void {
    void this.router.navigateByUrl('/requester/settings');
  }

  ngOnDestroy(): void {
    this.notificationSubscription?.unsubscribe();
  }

  toggleSidebar(): void {
    this.sidebarCollapsed = !this.sidebarCollapsed;
  }



  get avatarLetter(): string {
    const username = this.user?.Username || this.user?.username || '';
    return username.trim() ? username.trim().charAt(0).toUpperCase() : '';
  }

  /** Called only by the explicit Logout button in requester-layout.html. */
  logout(): void {
    if (this.isLoggingOut) {
      return;
    }

    this.isLoggingOut = true;
    this.notificationService.disconnectWebSocket();

    this.authService.logoutApi().pipe(
      finalize(() => {
        this.isLoggingOut = false;
      })
    ).subscribe({
      next: () => {
        void this.router.navigateByUrl('/login', { replaceUrl: true });
      },
      error: (error: unknown) => {
        // Local credentials are already cleared by logoutApi. A failed
        // logout request must not keep the user inside a protected page.
        console.warn('Logout API request failed; completing local logout.', error);
        void this.router.navigateByUrl('/login', { replaceUrl: true });
      }
    });
  }

}
