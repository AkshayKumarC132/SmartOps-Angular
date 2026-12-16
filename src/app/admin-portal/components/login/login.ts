import { Component, ChangeDetectorRef, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { AuthService, LoginContext } from '../../services/auth.service';
import { NotificationWebSocketService } from '../../services/notification-websocket.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.html',
  styleUrls: ['./login.css']
})
export class Login {
  username = '';
  password = '';
  errorMessage = '';
  serverDisconnectedMessage = '';
  loading = false;
  showPassword = false;
  showPortalChoice = false;
  availableContexts: LoginContext[] = [];

  private pendingPortalUser: any = null;
  private pendingConfirmationToken: string | null = null;

  private readonly portalDetails: Record<LoginContext, {
    title: string;
    description: string;
    destination: string;
    cssClass: string;
  }> = {
    SUPERUSER: {
      title: 'Super Admin Portal',
      description: 'Manage SmartOps across organizations',
      destination: '/super-admin',
      cssClass: 'superadmin-choice'
    },
    ADMIN: {
      title: 'Admin Portal',
      description: 'Manage your organization',
      destination: '/dashboard',
      cssClass: 'admin-choice'
    },
    TEAM_MEMBER: {
      title: 'Team Member Portal',
      description: 'Manage assigned tickets and team activities',
      destination: '/team-member/dashboard',
      cssClass: 'admin-choice'
    },
    REQUESTER: {
      title: 'Requester Portal',
      description: 'Create and track your tickets',
      destination: '/requester/dashboard',
      cssClass: 'admin-choice'
    }
  };

  constructor(
    private readonly authService: AuthService,
    private readonly notificationWebSocket: NotificationWebSocketService,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly cdr: ChangeDetectorRef,
    private readonly ngZone: NgZone
  ) {
    const error = this.route.snapshot.queryParamMap.get('error');
    if (error === 'server-disconnected') {
      this.serverDisconnectedMessage = 'The server is not responding or the connection to SmartOps was interrupted. You have been signed out for security. Please wait until the server is available, then sign in again.';
    }
    const messages: Record<string, string> = {
      'session-expired': 'Your session has expired. Please log in again.',
      'role-unavailable': 'Your account role could not be verified. Please sign in again.',
      'not-admin': 'You do not have permission to access the Admin portal.',
      'not-team-member': 'You do not have permission to access the Team Member portal.',
      'not-requester': 'You do not have permission to access the Requester portal.',
      'not-superadmin': 'You do not have permission to access the Super Admin portal.',
      'invalid-admin-context': 'Your active session is not using the Admin context.',
      'invalid-team-context': 'Your active session is not using the Team Member context.',
      'invalid-requester-context': 'Your active session is not using the Requester context.'
    };
    if (error && error !== 'server-disconnected') {
      this.errorMessage = messages[error] || 'Your account cannot access the requested dashboard.';
    }
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  getPortalDetails(context: LoginContext) {
    return this.portalDetails[context];
  }

  private isSuperuser(user: any): boolean {
    return user?.is_superuser === true ||
      user?.['Is SuperUser'] === true ||
      user?.['Is Superuser'] === true;
  }

  private normalizeContext(value: unknown): LoginContext | null {
    if (typeof value !== 'string') return null;
    const normalized = value.trim().toUpperCase().replace(/[ -]+/g, '_');
    return ['SUPERUSER', 'ADMIN', 'TEAM_MEMBER', 'REQUESTER'].includes(normalized)
      ? normalized as LoginContext
      : null;
  }

  openSelectedPortal(context: LoginContext): void {
    const token = this.pendingConfirmationToken;
    const user = this.pendingPortalUser;
    const portal = this.portalDetails[context];

    if (!token || !user || !portal || !this.availableContexts.includes(context)) {
      this.showPortalChoice = false;
      this.errorMessage = 'Login verification expired or the selected portal is unavailable. Please sign in again.';
      this.cdr.detectChanges();
      return;
    }

    this.loading = true;
    this.showPortalChoice = false;
    this.cdr.detectChanges();

    this.authService.selectLoginContext(token, context).subscribe({
      next: () => {
        this.authService.confirmSession(token, user, context).subscribe({
          next: () => this.ngZone.run(() => {
            this.pendingConfirmationToken = null;
            this.pendingPortalUser = null;
            this.availableContexts = [];
            this.loading = false;
            this.password = '';
            this.cdr.detectChanges();
            this.waitForNotificationsThenNavigate(portal.destination);
          }),
          error: (error: unknown) => {
            console.error('Selected portal session confirmation failed:', error);
            this.fail('Unable to establish your selected portal session. Please sign in again.');
          }
        });
      },
      error: (error: any) => {
        console.error('Login context selection failed:', error);
        this.fail(error?.error?.Error || error?.error?.detail || 'Unable to select this dashboard. Please sign in again.');
      }
    });
  }

  private navigateTo(destination: string): void {
    this.router.navigateByUrl(destination).then((navigated) => {
      if (!navigated) this.errorMessage = 'Login succeeded, but the selected dashboard could not be opened.';
      this.cdr.detectChanges();
    }).catch((error: unknown) => {
      console.error('Dashboard navigation failed:', error);
      this.errorMessage = 'Login succeeded, but the selected dashboard could not be opened.';
      this.cdr.detectChanges();
    });
  }
  /** Keep the user on Login until the notification WebSocket is OPEN. */
  private waitForNotificationsThenNavigate(destination: string): void {
    const token = localStorage.getItem('access_token');
    if (!token) {
      this.fail('Login succeeded, but the notification connection could not start. Please sign in again.');
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    this.cdr.detectChanges();

    console.log('[LOGIN] Waiting for notification WebSocket before opening the portal.');
    this.notificationWebSocket.connectAndWait(token).then(() => {
      this.ngZone.run(() => {
        console.log('[LOGIN] Notification WebSocket connected. Opening portal.');
        // Start session monitoring only after notifications are ready.
        window.dispatchEvent(new Event('smartops-session-authenticated'));
        this.loading = false;
        this.cdr.detectChanges();
        void this.router.navigateByUrl(destination).then((navigated) => {
          if (!navigated) {
            this.errorMessage = 'Notification connection established, but the dashboard could not be opened.';
            this.cdr.detectChanges();
          }
        });
      });
    }).catch((error: unknown) => {
      console.error('[LOGIN] Notification WebSocket connection failed:', error);
      this.ngZone.run(() => {
        this.errorMessage = 'Waiting for the notification connection. Please keep this page open.';
        this.cdr.detectChanges();
      });
    });
  }



  login(): void {
    if (this.loading) return;
    this.errorMessage = '';
    this.serverDisconnectedMessage = '';

    // Remove the one-time disconnect notice when the user starts a fresh login.
    if (this.route.snapshot.queryParamMap.has('error')) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { error: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }

    if (!this.username.trim() || !this.password) {
      this.errorMessage = 'Please enter both username and password.';
      this.cdr.detectChanges();
      return;
    }

    this.loading = true;
    this.cdr.detectChanges();

    // A previous notification connection must not interfere with this login.
    // Start a fresh notification WebSocket after credentials are confirmed.
    this.notificationWebSocket.disconnect();

    this.authService.login(this.username.trim(), this.password).subscribe({
      next: (loginResponse: any) => this.ngZone.run(() => {
        const confirmationToken = loginResponse?.['Confirmation Token'];
        const user = loginResponse?.['User Information'];
        const rawContexts = loginResponse?.['Available Contexts'];
        const contexts: LoginContext[] = Array.isArray(rawContexts)
          ? rawContexts.map((value: unknown) => this.normalizeContext(value))
              .filter((value: LoginContext | null): value is LoginContext => value !== null)
          : [];

        if (!user) {
          this.fail('Login failed. Unable to retrieve user information.');
          return;
        }

        if (typeof confirmationToken !== 'string' || !confirmationToken.trim()) {
          this.fail('Login verification failed. Please try again.');
          return;
        }

        if (!contexts.length) {
          this.fail('The backend did not return an authorized login context for this account.');
          return;
        }

        // A context choice must be explicit whenever more than one context
        // is available. A superuser with an empty/non-Admin role is supported.
        this.pendingPortalUser = user;
        this.pendingConfirmationToken = confirmationToken;
        this.availableContexts = contexts;
        this.password = '';

        if (contexts.length > 1) {
          this.loading = false;
          this.showPortalChoice = true;
          this.cdr.detectChanges();
          return;
        }

        // A single authorized context can be selected and confirmed directly.
        this.openSelectedPortal(contexts[0]);
      }),
      error: (error: any) => this.ngZone.run(() => {
        this.loading = false;
        this.password = '';
        if (error?.status === 401) this.errorMessage = 'Invalid username or password.';
        else if (error?.status === 403) this.errorMessage = 'Access denied. Your account is not permitted to log in.';
        else if (error?.status === 404) this.errorMessage = 'Login service not found. Please contact the administrator.';
        else if (error?.status === 429) this.errorMessage = 'Maximum login attempts exceeded. Please try again later.';
        else if (error?.status === 0) this.errorMessage = 'Unable to connect to the server. Please check your connection.';
        else if (error?.status >= 500) this.errorMessage = 'Server error occurred. Please try again later.';
        else this.errorMessage = 'Login failed. Please try again.';
        this.cdr.detectChanges();
      })
    });
  }

  private fail(message: string): void {
    this.ngZone.run(() => {
      this.authService.clearSession();
      this.pendingConfirmationToken = null;
      this.pendingPortalUser = null;
      this.availableContexts = [];
      this.password = '';
      this.errorMessage = message;
      this.loading = false;
      this.showPortalChoice = false;
      this.cdr.detectChanges();
    });
  }
}
