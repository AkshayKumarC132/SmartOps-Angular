
import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';

import { AuthService } from '../../services/auth.service';
import { UserService } from '../../services/user.service';
import { environment } from '../../../../environments/environment';
import { ApiErrorService } from '../../services/api-error.service';

import {
  NotificationPreferences
} from '../../models/users.model';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './settings.html',
  styleUrl: './settings.css'
})
export class Settings implements OnInit {

  user: any = null;
  organizationName = '—';
  loading = true;
  saving = false;

  successMessage = '';
  errorMessage = '';

  activeSection = 'profile';

  form = {
    first_name: '',
    last_name: '',
    email: ''
  };

  passwordForm = {
    current_password: '',
    new_password: '',
    confirm_password: ''
  };

  changingPassword = false;
  passwordSuccessMessage = '';
  passwordErrorMessage = '';

  showCurrentPassword = false;
  showNewPassword = false;
  showConfirmPassword = false;

  togglePasswordVisibility(
    field: 'current' | 'new' | 'confirm'
  ): void {
    switch (field) {
      case 'current':
        this.showCurrentPassword = !this.showCurrentPassword;
        break;

      case 'new':
        this.showNewPassword = !this.showNewPassword;
        break;

      case 'confirm':
        this.showConfirmPassword = !this.showConfirmPassword;
        break;
    }
  }

  private currentUserId: number | null = null;

  // Active login sessions
  sessions: any[] = [];
  sessionsLoading = false;
  sessionsErrorMessage = '';
  currentSessionId: number | null = null;
  sessionSigningOutId: any = null;

  notificationPreferences: NotificationPreferences = {
    in_app: {
      ticket_created: true,
      ticket_assigned: true,
      ticket_status_changed: true,
      ticket_priority_changed: true,
      ticket_category_changed: true,
      comment_added: true,
      tag_added: true,
      tag_removed: true,
      attachment_added: true,
      attachment_deleted: true,
      sla_warning: true,
      ai_suggestion: true
    },
    email: {
      ticket_updates: true,
      weekly_digest: false,
      mentions: true
    },
    slack: {
      critical_alerts: true,
      sla_alerts: true,
      team_mentions: false
    }
  };

  notificationLoading = false;
  notificationSaving = false;

  notificationSuccessMessage = '';
  notificationErrorMessage = '';

  constructor(
    private authService: AuthService,
    private userService: UserService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private http: HttpClient,
    private apiErrorService: ApiErrorService
  ) {}

  ngOnInit(): void {
    this.loadProfile();
  }

  loadProfile(): void {
    const loggedInUser = this.authService.getUser();

    if (!loggedInUser) {
      this.router.navigate(['/login']);
      return;
    }

    const userId =
      loggedInUser['User Id'] ||
      loggedInUser.id;

    if (!userId) {
      console.error(
        'User ID not found in logged-in user data.'
      );

      this.errorMessage =
        'Unable to identify the logged-in user.';

      this.loading = false;
      return;
    }

    this.currentUserId = Number(userId);

    this.loadNotificationPreferences();

    this.setOrganizationFromUser(loggedInUser);

    this.userService.getUser(Number(userId)).subscribe({
      next: (response: any) => {
        // console.log(
        //   'Settings User API Response:',
        //   response
        // );

        this.user = response;

        this.form.first_name =
          response?.first_name || '';

        this.form.last_name =
          response?.last_name || '';

        this.form.email =
          response?.email || '';

        this.setOrganizationFromUser(
          response,
          false
        );

        if (
          !this.organizationName ||
          this.organizationName === '—'
        ) {
          this.setOrganizationFromUser(loggedInUser);
        }

        this.loading = false;
        this.cdr.detectChanges();
      },

      error: (error) => {
        console.error(
          'Unable to load profile:',
          error
        );

        this.user = {
          id: userId,
          username:
            loggedInUser['Username'] ||
            loggedInUser.username ||
            '',
          role:
            loggedInUser['Role'] ||
            loggedInUser.role ||
            '',
          email: loggedInUser.email || '',
          first_name: loggedInUser.first_name || '',
          last_name: loggedInUser.last_name || '',
          organization: loggedInUser.organization,
          Organization: loggedInUser.Organization,
          organization_id: loggedInUser.organization_id,
          organization_name: loggedInUser.organization_name
        };

        this.form.first_name =
          loggedInUser.first_name || '';

        this.form.last_name =
          loggedInUser.last_name || '';

        this.form.email =
          loggedInUser.email || '';

        this.setOrganizationFromUser(loggedInUser);

        this.loading = false;

        if (error.status === 401) {
          this.errorMessage =
            'Your session has expired. Please login again.';
        } else if (error.status === 403) {
          this.errorMessage =
            'You do not have permission to view this profile.';
        } else if (error.status === 0) {
          this.errorMessage =
            'Unable to connect to the backend server.';
        } else {
          this.errorMessage =
            this.apiErrorService.getErrorMessage(error) ||
            'Unable to load your profile.';
        }

        this.cdr.detectChanges();
      }
    });
  }

  private getDefaultNotificationPreferences():
    NotificationPreferences {

    return {
      in_app: {
        ticket_created: true,
        ticket_assigned: true,
        ticket_status_changed: true,
        ticket_priority_changed: true,
        ticket_category_changed: true,
        comment_added: true,
        tag_added: true,
        tag_removed: true,
        attachment_added: true,
        attachment_deleted: true,
        sla_warning: true,
        ai_suggestion: true
      },
      email: {
        ticket_updates: true,
        weekly_digest: false,
        mentions: true
      },
      slack: {
        critical_alerts: true,
        sla_alerts: true,
        team_mentions: false
      }
    };
  }

  loadNotificationPreferences(): void {
    if (!this.currentUserId) {
      return;
    }

    this.notificationLoading = true;
    this.notificationErrorMessage = '';

    this.http
      .get<any>(
        `${environment.apiUrl}/notification-preferences/`
      )
      .subscribe({
        next: (response: any) => {
          const defaults =
            this.getDefaultNotificationPreferences();

          const saved =
            response?.notification_preferences || {};

          this.notificationPreferences = {
            ...defaults,
            ...saved,

            in_app: {
              ...defaults.in_app,
              ...(saved.in_app || {})
            },

            email: {
              ...defaults.email,
              ...(saved.email || {})
            },

            slack: {
              ...defaults.slack,
              ...(saved.slack || {})
            }
          };

          this.notificationLoading = false;
          this.cdr.detectChanges();

          // console.log(
          //   'Notification preferences loaded:',
          //   this.notificationPreferences
          // );
        },

        error: (error) => {
          console.error(
            'Unable to load notification preferences:',
            error
          );

          this.notificationLoading = false;

          this.notificationErrorMessage =
            error.status === 0
              ? 'Unable to connect to the backend server.'
              : error.error?.detail ||
                'Unable to load notification preferences.';

          this.cdr.detectChanges();
        }
      });
  }

  saveNotificationPreferences(): void {
    this.notificationSuccessMessage = '';
    this.notificationErrorMessage = '';

    if (!this.currentUserId) {
      this.notificationErrorMessage =
        'Unable to identify the current user.';
      return;
    }

    if (this.notificationSaving || this.notificationLoading) {
      return;
    }

    const payload: NotificationPreferences = {
      in_app: {
        ...this.notificationPreferences.in_app
      },
      email: {
        ...this.notificationPreferences.email
      },
      slack: {
        ...this.notificationPreferences.slack
      }
    };

    // console.log(
    //   'Sending notification preferences:',
    //   payload
    // );

    this.notificationSaving = true;

    this.http
      .patch<any>(
        `${environment.apiUrl}/notification-preferences/`,
        payload
      )
      .subscribe({
        next: (response: any) => {
          const defaults =
            this.getDefaultNotificationPreferences();

          const saved =
            response?.notification_preferences;

          if (saved) {
            this.notificationPreferences = {
              ...defaults,
              ...saved,

              in_app: {
                ...defaults.in_app,
                ...(saved.in_app || {})
              },

              email: {
                ...defaults.email,
                ...(saved.email || {})
              },

              slack: {
                ...defaults.slack,
                ...(saved.slack || {})
              }
            };
          }

          this.notificationSaving = false;

          this.notificationSuccessMessage =
            response?.message ||
            'Notification preferences saved successfully.';

          // console.log(
          //   'Preferences returned by backend:',
          //   this.notificationPreferences
          // );

          this.cdr.detectChanges();

          setTimeout(() => {
            this.notificationSuccessMessage = '';
            this.cdr.detectChanges();
          }, 3000);
        },

        error: (error) => {
          console.error(
            'Unable to save notification preferences:',
            error
          );

          this.notificationSaving = false;

          this.notificationErrorMessage =
            error.status === 0
              ? 'Unable to connect to the backend server.'
              : error.error?.detail ||
                error.error?.message ||
                'Unable to save notification preferences.';

          this.cdr.detectChanges();
        }
      });
  }

  setOrganizationFromUser(
    response: any,
    allowOverwrite: boolean = true
  ): void {
    // console.log(
    //   'Checking organization data:',
    //   response
    // );

    if (
      response?.organization &&
      typeof response.organization === 'object' &&
      !Array.isArray(response.organization)
    ) {
      const organization = response.organization;

      const name =
        organization.name ||
        organization.organization_name ||
        organization['Organization Name'] ||
        organization.title;

      if (
        name &&
        (
          allowOverwrite ||
          this.organizationName === '—'
        )
      ) {
        this.organizationName = name;
      }

      return;
    }

    if (typeof response?.organization === 'string') {
      if (
        allowOverwrite ||
        this.organizationName === '—'
      ) {
        this.organizationName = response.organization;
      }

      return;
    }

    if (response?.organization_name) {
      if (
        allowOverwrite ||
        this.organizationName === '—'
      ) {
        this.organizationName = response.organization_name;
      }

      return;
    }

    if (response?.['Organization Name']) {
      if (
        allowOverwrite ||
        this.organizationName === '—'
      ) {
        this.organizationName =
          response['Organization Name'];
      }

      return;
    }

    if (
      response?.Organization &&
      typeof response.Organization === 'object' &&
      !Array.isArray(response.Organization)
    ) {
      const organization = response.Organization;

      const name =
        organization.name ||
        organization.organization_name ||
        organization['Organization Name'] ||
        organization.Name ||
        organization.title;

      if (
        name &&
        (
          allowOverwrite ||
          this.organizationName === '—'
        )
      ) {
        this.organizationName = name;
      }

      return;
    }

    const organizationId =
      response?.organization_id ??
      response?.organizationId ??
      response?.Organization?.id ??
      response?.Organization?.['Organization Id'] ??
      (
        typeof response?.organization === 'number'
          ? response.organization
          : null
      );

    if (organizationId) {
      this.loadOrganization(Number(organizationId));
      return;
    }

    if (this.organizationName === '—') {
      console.warn(
        'No organization information found in user response.'
      );
    }
  }

  loadOrganization(organizationId: number): void {
    // console.log(
    //   'Loading organization:',
    //   organizationId
    // );

    this.http
      .get<any>(
        `${environment.apiUrl}/organization/${organizationId}/`
      )
      .subscribe({
        next: (organization) => {
          // console.log(
          //   'Organization API Response:',
          //   organization
          // );

          const name =
            organization?.name ||
            organization?.organization_name ||
            organization?.['Organization Name'] ||
            organization?.Name ||
            organization?.title;

          if (name) {
            this.organizationName = name;
          }

          this.cdr.detectChanges();
        },

        error: (error) => {
          console.error(
            'Unable to load organization:',
            error
          );

          if (
            !this.organizationName ||
            this.organizationName === '—'
          ) {
            this.organizationName = '—';
          }

          this.cdr.detectChanges();
        }
      });
  }

  get userId(): number | null {
    return this.currentUserId;
  }

  get username(): string {
    return this.user?.username || '';
  }

  get email(): string {
    return this.user?.email || '';
  }

  get role(): string {
    return this.user?.role || '';
  }

  get displayName(): string {
    const firstName = this.user?.first_name || '';
    const lastName = this.user?.last_name || '';
    const fullName = `${firstName} ${lastName}`.trim();

    return fullName || this.username;
  }

  get avatarLetter(): string {
    const name =
      this.username ||
      this.form.first_name ||
      'U';

    return name.charAt(0).toUpperCase();
  }

  // Detect the browser currently using SmartOps.
  get currentBrowser(): string {
    const userAgent = navigator.userAgent;

    if (/EdgA\//.test(userAgent)) return 'Microsoft Edge (Android)';
    if (/EdgiOS\//.test(userAgent)) return 'Microsoft Edge (iOS)';
    if (/Edg\//.test(userAgent)) return 'Microsoft Edge';
    if (/OPR\//.test(userAgent)) return 'Opera';
    if (/SamsungBrowser\//.test(userAgent)) return 'Samsung Internet';
    if (/FxiOS\//.test(userAgent)) return 'Firefox (iOS)';
    if (/Firefox\//.test(userAgent)) return 'Mozilla Firefox';
    if (/CriOS\//.test(userAgent)) return 'Google Chrome (iOS)';
    if (/Chrome\//.test(userAgent)) return 'Google Chrome';
    if (/Safari\//.test(userAgent)) return 'Safari';

    return 'Unknown Browser';
  }

  // Detect the operating system currently using SmartOps.
  get currentOperatingSystem(): string {
    const userAgent = navigator.userAgent;

    if (/Android/.test(userAgent)) return 'Android';
    if (/iPhone|iPad|iPod/.test(userAgent)) return 'iOS';
    if (/Windows NT/.test(userAgent)) return 'Windows';
    if (/Macintosh|Mac OS X/.test(userAgent)) return 'macOS';
    if (/Linux/.test(userAgent)) return 'Linux';

    return 'Unknown OS';
  }

  async showUserInfo(): Promise<void> {
    if (!this.user) {
      await Swal.fire({
        title: 'User information unavailable',
        text: 'User profile information has not been loaded yet.',
        icon: 'warning',
        confirmButtonText: 'OK',
        confirmButtonColor: '#239f99'
      });

      return;
    }

    const organization = this.user.organization;

    const organizationObject =
      organization && typeof organization === 'object'
        ? organization
        : this.user.Organization &&
          typeof this.user.Organization === 'object'
          ? this.user.Organization
          : null;

    const organizationId =
      this.user.organization_id ??
      this.user.organizationId ??
      organizationObject?.id ??
      (typeof organization === 'number' ? organization : null) ??
      this.user.Organization?.['Organization Id'];

    const details: Array<[string, unknown]> = [
      ['User ID', this.user.id ?? this.userId],
      ['First name', this.user.first_name],
      ['Last name', this.user.last_name],
      ['Full name', this.displayName],
      ['Username', this.username],
      ['Email', this.email],
      ['Role', this.role],
      [
        'Organization',
        this.organizationName !== '—'
          ? this.organizationName
          : this.user.organization_name ??
            organizationObject?.name ??
            organizationObject?.organization_name ??
            this.user['Organization Name'] ??
            (typeof organization === 'string' ? organization : '—')
      ],
      ['Organization ID', organizationId],
      ['Account active', this.user.is_active],
      ['Staff account', this.user.is_staff],
      ['Superuser', this.user.is_superuser],
      ['Date joined', this.user.date_joined],
      ['Last login', this.user.last_login]
    ];

    const escapeHtml = (value: unknown): string => {
      const text =
        value === null || value === undefined || value === ''
          ? '—'
          : String(value);

      return text.replace(/[&<>"']/g, (character: string) => {
        const entities: Record<string, string> = {
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;'
        };

        return entities[character];
      });
    };

    
    const rows = details
      .filter(([, value]) => value !== undefined)
      .map(([label, value]) => `
        <div class="user-info-row">
          <span class="user-info-label">${escapeHtml(label)}</span>
          <span class="user-info-separator">:</span>
          <strong class="user-info-value">${escapeHtml(value)}</strong>
        </div>
      `)
      .join('');

    await Swal.fire({
      title: 'User Information',
      html: `
        <div class="user-info-modal">
          <div class="user-info-details">${rows}</div>
        </div>
      `,
      confirmButtonText: 'Close',
      confirmButtonColor: '#6254e8',
      width: 620,
      customClass: {
        popup: 'smartops-user-info-popup'
      }
    });

  }

  loadSessions(): void {
    this.sessionsLoading = true;
    this.sessionsErrorMessage = '';

    this.http
      .get<any>(`${environment.apiUrl}/auth/sessions/active/`)
      .subscribe({
        next: (response: any) => {
          // console.log('Active Sessions API Response:', response);

          this.sessions = response?.Sessions || [];
          this.currentSessionId =
            response?.['Current Session Id'] ?? null;

          this.sessionsLoading = false;
          this.cdr.detectChanges();
        },
        error: (error) => {
          console.error('Unable to load sessions:', error);
          this.sessionsLoading = false;

          if (error.status === 401) {
            this.sessionsErrorMessage =
              'Your session has expired. Please login again.';
          } else if (error.status === 0) {
            this.sessionsErrorMessage =
              'Unable to connect to the backend server.';
          } else {
            this.sessionsErrorMessage =
              error.error?.Message ||
              error.error?.message ||
              'Unable to load active sessions.';
          }

          this.cdr.detectChanges();
        }
      });
  }

  isCurrentSession(sessionId: any): boolean {
    return String(sessionId) === String(this.currentSessionId);
  }

  getSessionDeviceName(session: any): string {
    const deviceName = String(session?.device_name || '').trim();

    if (deviceName && deviceName.toLowerCase() !== 'other') {
      return deviceName;
    }

    const browser = String(session?.browser || 'Unknown Browser').trim();
    const operatingSystem = String(
      session?.operating_system || 'Unknown OS'
    ).trim();

    return `${browser} on ${operatingSystem}`;
  }

  async signOutSession(session: any): Promise<void> {
    if (!session?.id) {
      return;
    }

    const isCurrent = this.isCurrentSession(session.id);

    const result = await Swal.fire({
      title: 'Sign out this session?',
      text: isCurrent
        ? 'You will be signed out of this device.'
        : 'This device will no longer be able to access your SmartOps account.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sign Out',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#dc3545',
      cancelButtonColor: '#6c757d'
    });

    if (!result.isConfirmed) {
      return;
    }

    // The current device uses the existing logout API.
    if (isCurrent) {
      this.logout();
      return;
    }

    this.sessionSigningOutId = session.id;

    this.http
      .post<any>(
        `${environment.apiUrl}/auth/sessions/${session.id}/revoke/`,
        {}
      )
      .subscribe({
        next: async (response: any) => {
          this.sessionSigningOutId = null;

          await Swal.fire({
            title: 'Signed Out',
            text: response?.Message || 'The selected session has been signed out successfully.',
            icon: 'success',
            confirmButtonColor: '#239f99'
          });

          this.loadSessions();
          this.cdr.detectChanges();
        },
        error: async (error: any) => {
          console.error('Unable to revoke session:', error);
          this.sessionSigningOutId = null;

          await Swal.fire({
            title: 'Unable to Sign Out',
            text:
              error.error?.Error ||
              error.error?.Message ||
              error.error?.message ||
              'Unable to revoke the selected session.',
            icon: 'error',
            confirmButtonColor: '#239f99'
          });

          this.cdr.detectChanges();
        }
      });
  }
    async signOutAllDevices(): Promise<void> {
    const result = await Swal.fire({
      title: 'Sign Out From All Devices?',
      text: 'This will sign you out from every device, including this one. You will need to log in again.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sign Out From All Devices',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#dc3545',
      cancelButtonColor: '#6c757d'
    });

    if (!result.isConfirmed) {
      return;
    }

    this.sessionSigningOutId = 'all';

    this.http
      .post<any>(
        `${environment.apiUrl}/auth/sessions/revoke-all/`,
        {}
      )
      .subscribe({
        next: async (response: any) => {
          this.sessionSigningOutId = null;

          await Swal.fire({
            title: 'All Devices Signed Out',
            text:
              response?.Message ||
              'All active sessions have been revoked successfully.',
            icon: 'success',
            confirmButtonColor: '#239f99',
            timer: 2000,
            timerProgressBar: true
          });

          this.authService.clearSession();

          this.router.navigateByUrl('/login', {
            replaceUrl: true
          });
        },

        error: async (error: any) => {
          console.error(
            'Unable to sign out all devices:',
            error
          );

          this.sessionSigningOutId = null;

          await Swal.fire({
            title: 'Unable to Sign Out',
            text:
              error.error?.Error ||
              error.error?.Message ||
              error.error?.message ||
              'Unable to sign out all devices. Please try again.',
            icon: 'error',
            confirmButtonColor: '#239f99'
          });

          this.cdr.detectChanges();
        }
      });
  }
  selectSection(section: string): void {
    this.activeSection = section;

    this.successMessage = '';
    this.errorMessage = '';
    this.passwordSuccessMessage = '';
    this.passwordErrorMessage = '';
    this.notificationSuccessMessage = '';
    this.notificationErrorMessage = '';

    if (section === 'security') {
      this.loadSessions();
    }
  }

  saveProfile(): void {
    this.successMessage = '';
    this.errorMessage = '';

    if (!this.userId) {
      this.errorMessage =
        'Unable to identify the current user.';
      return;
    }

    if (!this.form.email.trim()) {
      this.errorMessage = 'Email address is required.';
      return;
    }

    this.saving = true;

    const payload = {
      first_name: this.form.first_name.trim(),
      last_name: this.form.last_name.trim(),
      email: this.form.email.trim()
    };

    this.userService
      .updateUser(this.userId, payload)
      .subscribe({
        next: (response: any) => {
          // console.log('Profile updated:', response);

          this.user = {
            ...this.user,
            first_name: payload.first_name,
            last_name: payload.last_name,
            email: payload.email
          };

          const storedUser = this.authService.getUser();

          if (storedUser) {
            const updatedStoredUser = {
              ...storedUser,
              first_name: payload.first_name,
              last_name: payload.last_name,
              email: payload.email
            };

            localStorage.setItem(
              'user',
              JSON.stringify(updatedStoredUser)
            );
          }

          this.saving = false;
          this.successMessage =
            'Profile updated successfully.';

          this.cdr.detectChanges();
        },

        error: (error) => {
          console.error('Profile update failed:', error);

          this.saving = false;

          if (error.status === 400) {
            this.errorMessage =
              error.error?.Errors ||
              error.error?.Message ||
              error.error?.message ||
              'Invalid profile information.';
          } else if (error.status === 401) {
            this.errorMessage =
              'Your session has expired. Please login again.';
          } else if (error.status === 403) {
            this.errorMessage =
              'You do not have permission to update this profile.';
          } else if (error.status === 0) {
            this.errorMessage =
              'Unable to connect to the backend server.';
          } else {
            this.errorMessage =
              this.apiErrorService.getErrorMessage(error) ||
              'Unable to update profile.';
          }

          this.cdr.detectChanges();
        }
      });
  }

  changePassword(): void {
    this.passwordSuccessMessage = '';
    this.passwordErrorMessage = '';

    if (!this.passwordForm.current_password.trim()) {
      this.passwordErrorMessage =
        'Current password is required.';
      return;
    }

    if (!this.passwordForm.new_password.trim()) {
      this.passwordErrorMessage =
        'New password is required.';
      return;
    }

    if (!this.passwordForm.confirm_password.trim()) {
      this.passwordErrorMessage =
        'Please confirm your new password.';
      return;
    }

    if (this.passwordForm.new_password.length < 7) {
      this.passwordErrorMessage =
        'Password must be at least 7 characters long.';
      return;
    }

    if (
      this.passwordForm.new_password !==
      this.passwordForm.confirm_password
    ) {
      this.passwordErrorMessage =
        'New password and confirm password do not match.';
      return;
    }

    if (
      this.passwordForm.current_password ===
      this.passwordForm.new_password
    ) {
      this.passwordErrorMessage =
        'New password must be different from the current password.';
      return;
    }

    this.changingPassword = true;

    this.userService.changePassword({
      old_password: this.passwordForm.current_password,
      new_password: this.passwordForm.new_password
    }).subscribe({
      next: (response: any) => {
        // console.log('Password change response:', response);

        this.changingPassword = false;

        this.passwordSuccessMessage =
          response?.Message ||
          response?.message ||
          'Password changed successfully.';

        this.passwordForm = {
          current_password: '',
          new_password: '',
          confirm_password: ''
        };

        this.showCurrentPassword = false;
        this.showNewPassword = false;
        this.showConfirmPassword = false;

        this.cdr.detectChanges();
      },

      error: (error) => {
        console.error('Password change failed:', error);

        this.changingPassword = false;

        if (error.status === 400) {
          this.passwordErrorMessage =
            error.error?.Message ||
            error.error?.message ||
            'Unable to change password. Please check your current password.';
        } else if (error.status === 401) {
          this.passwordErrorMessage =
            'Your session has expired. Please login again.';
        } else if (error.status === 403) {
          this.passwordErrorMessage =
            'You do not have permission to change this password.';
        } else if (error.status === 0) {
          this.passwordErrorMessage =
            'Unable to connect to the backend server.';
        } else {
          this.passwordErrorMessage =
            this.apiErrorService.getErrorMessage(error) ||
            'Unable to change password.';
        }

        this.cdr.detectChanges();
      }
    });
  }

  logout(): void {
    this.authService.logoutApi().subscribe({
      next: () => {
        void this.router.navigate(['/login']);
      }
    });
  }
}
