import { ChangeDetectorRef, Component, HostListener, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';

import { AuthService } from '../../services/auth.service';
import { environment } from '../../../../environments/environment';

interface RequesterSession {
  id: number;
  device_name?: string;
  device_type?: string;
  browser?: string;
  operating_system?: string;
  ip_address?: string;
  created_at?: string;
  last_activity?: string;
  expires_at?: string;
  is_active?: boolean;
}

type SettingsSection = 'profile' | 'security' | 'notifications';

@Component({
  selector: 'app-requester-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './requester-settings.html',
  styleUrl: './requester-settings.css'
})
export class RequesterSettings implements OnInit {
  loading = true;
  savingProfile = false;
  changingPassword = false;
  savingPreferences = false;

  error = '';
  success = '';
  activeSection: SettingsSection = 'profile';
  userInfoModalOpen = false;
  accountActive: boolean | null = null;
  private currentUser: any = null;

  userId: number | null = null;
  username = '';
  role = 'Requester';
  organization = '';
  profile = { first_name: '', last_name: '', email: '' };

  password = {
    old_password: '',
    new_password: '',
    confirm_password: ''
  };

  showCurrentPassword = false;
  showNewPassword = false;
  showConfirmPassword = false;

  preferences: any = {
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
      critical_alerts: false,
      sla_alerts: false,
      team_mentions: false
    }
  };

  sessions: RequesterSession[] = [];
  sessionsLoading = false;
  sessionsError = '';
  currentSessionId: number | null = null;
  signingOutSessionId: number | null = null;
  signingOutAll = false;

  private readonly baseUrl = environment.apiUrl.replace(/\/+$/, '');

  constructor(
    private http: HttpClient,
    private auth: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    const user: any = this.auth.getUser();
    this.currentUser = user ?? null;
    const activeValue = user?.is_active ?? user?.active ?? user?.['Account active'] ?? user?.['Is Active'];
    this.accountActive = typeof activeValue === 'boolean' ? activeValue : null;

    this.userId = Number(user?.['User Id'] ?? user?.id ?? user?.ID);
    this.username = user?.Username ?? user?.username ?? '';
    this.role = user?.Role ?? user?.role ?? 'Requester';

    const org = user?.Organization ?? user?.organization;
    this.organization =
      typeof org === 'string'
        ? org
        : org?.['Organization Name'] ?? org?.name ??
          user?.organization_name ?? user?.['Organization Name'] ?? '';

    if (!this.userId || !Number.isFinite(this.userId)) {
      this.error = 'Could not identify your account. Please sign in again.';
      this.loading = false;
      return;
    }

    this.loadProfile();
    this.loadPreferences();
  }

  get displayName(): string {
    const fullName = `${this.profile.first_name || ''} ${this.profile.last_name || ''}`.trim();
    return fullName || this.username || 'Requester';
  }

  get avatarLetter(): string {
    const name = this.profile.first_name?.trim() || this.username?.trim() || 'U';
    return name.charAt(0).toUpperCase();
  }

  openUserInfo(): void {
    this.userInfoModalOpen = true;
  }

  closeUserInfo(): void {
    this.userInfoModalOpen = false;
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.userInfoModalOpen) this.closeUserInfo();
  }

  get fullName(): string {
    return `${this.profile.first_name || ''} ${this.profile.last_name || ''}`.trim() || this.username || '—';
  }

  get accountActiveLabel(): string {
    if (this.accountActive === true) return 'true';
    if (this.accountActive === false) return 'false';
    return 'Not provided';
  }

  selectSection(section: SettingsSection): void {
    this.activeSection = section;
    this.error = '';
    this.success = '';
    if (section === 'security' && this.sessions.length === 0 && !this.sessionsLoading) {
      this.loadSessions();
    }
  }

  loadProfile(): void {
    this.http.get<any>(`${this.baseUrl}/auth/users/${this.userId}/`).subscribe({
      next: response => {
        const data = response?.Data ?? response?.data ?? response;
        this.profile = {
          first_name: data?.first_name ?? data?.['First name'] ?? '',
          last_name: data?.last_name ?? data?.['Last name'] ?? '',
          email: data?.email ?? data?.Email ?? ''
        };
        const activeValue = data?.is_active ?? data?.active ?? data?.['Account active'];
        if (typeof activeValue === 'boolean') this.accountActive = activeValue;
        this.currentUser = { ...this.currentUser, ...data };

        const organization = data?.organization ?? data?.Organization;
        if (typeof organization === 'string') {
          this.organization = organization;
        } else {
          this.organization =
            organization?.['Organization Name'] ??
            organization?.name ??
            data?.organization_name ??
            this.organization;
        }

        this.loading = false;
        this.cdr.detectChanges();
      },
      error: error => {
        this.error = error?.error?.Message || error?.error?.detail || 'Unable to load your profile.';
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  saveProfile(): void {
    if (!this.userId || this.savingProfile) return;

    this.error = '';
    this.success = '';

    if (!this.profile.email.trim()) {
      this.error = 'Email address is required.';
      return;
    }

    this.savingProfile = true;
    const payload = {
      first_name: this.profile.first_name.trim(),
      last_name: this.profile.last_name.trim(),
      email: this.profile.email.trim()
    };

    this.http.patch<any>(`${this.baseUrl}/auth/users/${this.userId}/`, payload).subscribe({
      next: response => {
        this.savingProfile = false;
        this.profile = payload;

        const storedUser: any = this.auth.getUser();
        if (storedUser) {
          const updatedUser = {
            ...storedUser,
            first_name: payload.first_name,
            last_name: payload.last_name,
            email: payload.email
          };
          try {
            localStorage.setItem('user', JSON.stringify(updatedUser));
          } catch {
            // Profile is saved on the server; local storage is only a UI cache.
          }
        }

        this.success = response?.Message || response?.message || 'Profile updated successfully.';
        this.cdr.detectChanges();
      },
      error: error => {
        this.savingProfile = false;
        this.error = error?.error?.Message || error?.error?.detail || 'Unable to update your profile.';
        this.cdr.detectChanges();
      }
    });
  }

  changePassword(): void {
    this.error = '';
    this.success = '';

    if (!this.password.old_password || !this.password.new_password || !this.password.confirm_password) {
      this.error = 'Fill in your current password and both new password fields.';
      return;
    }
    if (this.password.new_password.length < 7) {
      this.error = 'Password must be at least 7 characters long.';
      return;
    }
    if (this.password.new_password !== this.password.confirm_password) {
      this.error = 'New password and confirmation do not match.';
      return;
    }
    if (this.password.old_password === this.password.new_password) {
      this.error = 'New password must be different from your current password.';
      return;
    }
    if (this.changingPassword) return;

    this.changingPassword = true;
    this.http.post<any>(`${this.baseUrl}/auth/change-password/`, {
      old_password: this.password.old_password,
      new_password: this.password.new_password
    }).subscribe({
      next: response => {
        this.changingPassword = false;
        this.password = { old_password: '', new_password: '', confirm_password: '' };
        this.success = response?.Message || response?.message || 'Password changed successfully.';
        this.cdr.detectChanges();
      },
      error: error => {
        this.changingPassword = false;
        this.error = error?.error?.Message || error?.error?.detail || 'Unable to change password.';
        this.cdr.detectChanges();
      }
    });
  }

  togglePasswordVisibility(field: 'current' | 'new' | 'confirm'): void {
    if (field === 'current') this.showCurrentPassword = !this.showCurrentPassword;
    if (field === 'new') this.showNewPassword = !this.showNewPassword;
    if (field === 'confirm') this.showConfirmPassword = !this.showConfirmPassword;
  }

  loadPreferences(): void {
    this.http.get<any>(`${this.baseUrl}/notification-preferences/`).subscribe({
      next: response => {
        const saved = response?.notification_preferences ?? response?.data?.notification_preferences ?? {};
        this.preferences = {
          in_app: { ...this.preferences.in_app, ...(saved.in_app ?? {}) },
          email: { ...this.preferences.email, ...(saved.email ?? {}) },
          slack: { ...this.preferences.slack, ...(saved.slack ?? {}) }
        };
        this.cdr.detectChanges();
      },
      error: () => {
        // Keep the defaults if this endpoint is unavailable.
      }
    });
  }

  savePreferences(): void {
    if (this.savingPreferences) return;
    this.error = '';
    this.success = '';
    this.savingPreferences = true;

    const payload = {
      in_app: { ...this.preferences.in_app },
      email: { ...this.preferences.email },
      slack: { ...this.preferences.slack }
    };

    this.http.patch<any>(`${this.baseUrl}/notification-preferences/`, payload).subscribe({
      next: response => {
        this.savingPreferences = false;
        const saved = response?.notification_preferences;
        if (saved) {
          this.preferences = {
            in_app: { ...this.preferences.in_app, ...(saved.in_app ?? {}) },
            email: { ...this.preferences.email, ...(saved.email ?? {}) },
            slack: { ...this.preferences.slack, ...(saved.slack ?? {}) }
          };
        }
        this.success = response?.message || response?.Message || 'Notification preferences saved.';
        this.cdr.detectChanges();
      },
      error: error => {
        this.savingPreferences = false;
        this.error = error?.error?.Message || error?.error?.detail || 'Unable to save notification preferences.';
        this.cdr.detectChanges();
      }
    });
  }

  loadSessions(): void {
    if (this.sessionsLoading) return;
    this.sessionsLoading = true;
    this.sessionsError = '';

    this.http.get<any>(`${this.baseUrl}/auth/sessions/active/`).subscribe({
      next: response => {
        const data = response?.Data ?? response?.data ?? response;
        const sessions = data?.Sessions ?? data?.sessions ?? [];
        this.sessions = Array.isArray(sessions) ? sessions : [];
        const current = data?.['Current Session Id'] ?? data?.current_session_id ?? data?.currentSessionId;
        this.currentSessionId = current != null ? Number(current) : null;
        this.sessionsLoading = false;
        this.cdr.detectChanges();
      },
      error: error => {
        this.sessionsLoading = false;
        this.sessionsError = error?.error?.Message || error?.error?.detail || 'Unable to load active sessions.';
        this.cdr.detectChanges();
      }
    });
  }

  async revokeSession(session: RequesterSession): Promise<void> {
    if (!session?.id || this.signingOutSessionId !== null) return;
    const isCurrent = Number(session.id) === this.currentSessionId;

    const confirmation = await Swal.fire({
      title: isCurrent ? 'Sign out this session?' : 'Sign out this device?',
      text: isCurrent
        ? 'You will be redirected to the login page.'
        : 'This device will be signed out.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, sign out',
      cancelButtonText: 'Cancel',
      reverseButtons: true,
      focusCancel: true,
      confirmButtonColor: '#239f99',
      cancelButtonColor: '#667085'
    });

    if (!confirmation.isConfirmed) return;

    this.signingOutSessionId = session.id;
    this.sessionsError = '';

    this.http.post<any>(`${this.baseUrl}/auth/sessions/${session.id}/revoke/`, {}).subscribe({
      next: () => {
        this.signingOutSessionId = null;
        if (isCurrent) {
          this.auth.clearSession();
          void this.router.navigateByUrl('/login', { replaceUrl: true });
          return;
        }
        this.sessions = this.sessions.filter(item => item.id !== session.id);
        this.cdr.detectChanges();
      },
      error: error => {
        this.signingOutSessionId = null;
        this.sessionsError = error?.error?.Message || error?.error?.detail || 'Unable to sign out this session.';
        this.cdr.detectChanges();
      }
    });
  }

  async revokeAllSessions(): Promise<void> {
    if (this.signingOutAll) return;

    const confirmation = await Swal.fire({
      title: 'Sign out from all devices?',
      text: 'You will be signed out everywhere, including this device. You will need to sign in again.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, sign out all',
      cancelButtonText: 'Cancel',
      reverseButtons: true,
      focusCancel: true,
      confirmButtonColor: '#c92a2a',
      cancelButtonColor: '#667085'
    });

    if (!confirmation.isConfirmed) return;

    this.signingOutAll = true;
    this.sessionsError = '';

    this.http.post<any>(`${this.baseUrl}/auth/sessions/revoke-all/`, {}).subscribe({
      next: () => {
        this.signingOutAll = false;
        this.auth.clearSession();
        void this.router.navigateByUrl('/login', { replaceUrl: true });
      },
      error: error => {
        this.signingOutAll = false;
        this.sessionsError = error?.error?.Message || error?.error?.detail || 'Unable to sign out all sessions.';
        this.cdr.detectChanges();
      }
    });
  }
}

