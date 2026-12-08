import { Component, ChangeDetectorRef, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../services/auth.service';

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
  loading = false;
  showPassword = false;
  showPortalChoice = false;
  private pendingPortalUser: any = null;
  private pendingConfirmationToken: string | null = null;

  constructor(
    private readonly authService: AuthService,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly cdr: ChangeDetectorRef,
    private readonly ngZone: NgZone
  ) {
    const error = this.route.snapshot.queryParamMap.get('error');
    if (error === 'session-expired') {
      this.errorMessage = 'Your session has expired. Please log in again.';
    } else if (error === 'role-unavailable') {
      this.errorMessage = 'Your account role could not be verified. Please sign in again.';
    } else if (error === 'not-admin' || error === 'not-team-member' || error === 'not-requester') {
      this.errorMessage = 'You do not have permission to access that page. Sign in with an account that has the required role.';
    }
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  private roleDestination(roleValue: unknown): string | null {
    if (typeof roleValue !== 'string') return null;
    const role = roleValue.trim().toLowerCase().replace(/[ _-]+/g, '');
    if (role === 'admin' || role === 'administrator') return '/dashboard';
    if (role === 'teammember' || role === 'team') return '/team-member/dashboard';
    if (role === 'requester' || role === 'request') return '/requester/dashboard';
    return null;
  }

  private isSuperuser(user: any): boolean {
    return user?.is_superuser === true ||
      user?.['Is SuperUser'] === true ||
      user?.['Is Superuser'] === true;
  }

  private normalizedRole(user: any): string {
    const value = user?.Role ?? user?.role ?? '';
    return typeof value === 'string'
      ? value.trim().toLowerCase().replace(/[ _-]+/g, '')
      : '';
  }

  openAdminDashboard(): void {
    this.openSelectedPortal('ADMIN', '/dashboard');
  }

  openSuperadminDashboard(): void {
    if (!this.isSuperuser(this.pendingPortalUser) ||
        this.normalizedRole(this.pendingPortalUser) !== 'admin') {
      this.showPortalChoice = false;
      this.errorMessage = 'Superadmin access is not available for this account.';
      this.cdr.detectChanges();
      return;
    }
    this.openSelectedPortal('SUPERUSER', '/super-admin');
  }

  private openSelectedPortal(context: 'SUPERUSER' | 'ADMIN', destination: string): void {
    const token = this.pendingConfirmationToken;
    const user = this.pendingPortalUser;
    if (!token || !user) {
      this.showPortalChoice = false;
      this.errorMessage = 'Login verification expired. Please sign in again.';
      this.cdr.detectChanges();
      return;
    }

    this.loading = true;
    this.showPortalChoice = false;
    this.cdr.detectChanges();

    this.authService.selectLoginContext(token, context).subscribe({
      next: () => {
        this.authService.confirmSession(token, user).subscribe({
          next: () => this.ngZone.run(() => {
            this.pendingConfirmationToken = null;
            this.pendingPortalUser = null;
            this.loading = false;
            this.cdr.detectChanges();
            this.router.navigateByUrl(destination).then((navigated) => {
              if (!navigated) this.errorMessage = 'Login succeeded, but the selected dashboard could not be opened.';
              this.cdr.detectChanges();
            }).catch((error: unknown) => {
              console.error('Selected portal navigation failed:', error);
              this.errorMessage = 'Login succeeded, but the selected dashboard could not be opened.';
              this.cdr.detectChanges();
            });
          }),
          error: (error: unknown) => {
            console.error('Selected portal session confirmation failed:', error);
            this.fail('Unable to establish your selected portal session. Please sign in again.');
          }
        });
      },
      error: (error: any) => {
        console.error('Login context selection failed:', error);
        this.fail(error?.error?.Error || 'Unable to select this dashboard. Please sign in again.');
      }
    });
  }

  login(): void {
    if (this.loading) return;
    this.errorMessage = '';

    if (!this.username.trim() || !this.password) {
      this.errorMessage = 'Please enter both username and password.';
      this.cdr.detectChanges();
      return;
    }

    this.loading = true;
    this.cdr.detectChanges();

    this.authService.login(this.username.trim(), this.password).subscribe({
      next: (loginResponse) => this.ngZone.run(() => {
        const confirmationToken = loginResponse?.['Confirmation Token'];
        const user = loginResponse?.['User Information'];
        const initialRole = user?.Role ?? user?.role;

        if (!user) {
          this.fail('Login failed. Unable to retrieve user information.');
          return;
        }
        if (!this.roleDestination(initialRole)) {
          this.fail('Your account role is not recognized. Please contact your administrator.');
          return;
        }
        if (typeof confirmationToken !== 'string' || !confirmationToken.trim()) {
          this.fail('Login verification failed. Please try again.');
          return;
        }

        // Dual-role superusers must choose their session context before
        // confirmation; Django intentionally leaves this context unset.
        if (this.isSuperuser(user) && this.normalizedRole(user) === 'admin') {
          this.pendingPortalUser = user;
          this.pendingConfirmationToken = confirmationToken;
          this.loading = false;
          this.password = '';
          this.showPortalChoice = true;
          this.cdr.detectChanges();
          return;
        }

        this.authService.confirmSession(confirmationToken, user).subscribe({
          next: (confirmResponse) => this.ngZone.run(() => {
            const confirmedUser = confirmResponse?.['User Information'] ?? user;
            const confirmedRole = confirmedUser?.Role ?? confirmedUser?.role ?? initialRole;
            const destination = this.roleDestination(confirmedRole);
            if (!destination) {
              this.fail('Your account role is not recognized. Please contact your administrator.');
              return;
            }
            this.loading = false;
            this.password = '';
            this.cdr.detectChanges();
            this.router.navigateByUrl(destination).then((navigated) => {
              if (!navigated) this.errorMessage = 'Login succeeded, but the dashboard could not be opened. Please try again.';
              this.cdr.detectChanges();
            }).catch((error: unknown) => {
              console.error('Role dashboard navigation failed:', error);
              this.errorMessage = 'Login succeeded, but the dashboard could not be opened. Please try again.';
              this.cdr.detectChanges();
            });
          }),
          error: (error: unknown) => {
            console.error('Session confirmation failed:', error);
            this.fail('Unable to establish your session. Please try logging in again.');
          }
        });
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
      this.password = '';
      this.errorMessage = message;
      this.loading = false;
      this.cdr.detectChanges();
    });
  }
}
