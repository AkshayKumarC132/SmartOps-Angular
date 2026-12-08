import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription } from 'rxjs';

import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notifications.service';

@Component({
  selector: 'app-team-member-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './team-member-layout.html',
  styleUrl: './team-member-layout.css'
})
export class TeamMemberLayout implements OnInit, OnDestroy {
  user: any = null;
  sidebarCollapsed = false;
  notificationCount = 0;
  private notificationSubscription?: Subscription;

  constructor(
    private authService: AuthService,
    private notificationService: NotificationService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.user = this.authService.getUser();

    this.notificationSubscription =
      this.notificationService.unreadCount$.subscribe(count => {
        this.notificationCount = count;
        this.cdr.markForCheck();
      });

    if (this.authService.isLoggedIn()) {
      this.notificationService.connectWebSocket();
    }
  }

  toggleSidebar(): void {
    this.sidebarCollapsed = !this.sidebarCollapsed;
  }

  openNotifications(): void {
    void this.router.navigate(['/team-member/notifications']);
  }

  openProfile(): void {
    void this.router.navigate(['/team-member/settings']);
  }

  get avatarLetter(): string {
    const username = this.user?.Username || this.user?.username || '';
    return username.trim() ? username.trim().charAt(0).toUpperCase() : '';
  }

  get userRole(): string {
    return this.user?.Role || this.user?.role || 'Team Member';
  }

  logout(): void {
    this.notificationService.disconnectWebSocket();

    this.authService.logoutApi().subscribe({
      next: () => {
        this.authService.clearSession();
        void this.router.navigateByUrl('/login', { replaceUrl: true });
      },
      error: error => {
        console.error('Logout API failed:', error);
        this.authService.clearSession();
        void this.router.navigateByUrl('/login', { replaceUrl: true });
      }
    });
  }

  ngOnDestroy(): void {
    this.notificationSubscription?.unsubscribe();
  }
}
