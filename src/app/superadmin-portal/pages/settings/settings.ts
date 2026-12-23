
import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

import { SettingsService } from '../../services/settings.service';
import { AuthService } from '../../services/auth';
import { AlertService } from '../../services/alert.service';

import { finalize } from 'rxjs';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './settings.html',
  styleUrl: './settings.css'
})
export class Settings implements OnInit {

  // ACTIVE TAB
  activeTab: 'profile' | 'security' | 'notifications' = 'profile';

  userId!: number;

  // PROFILE DETAILS
  username = '';
  email = '';
  responseRole = '';

  // ACTIVE SESSIONS
  // ACTIVE SESSIONS
sessions: any[] = [];
currentSessionId: number | null = null;
totalSessions = 0;
loadingSessions = false;
sessionMessage = '';

// Prevent duplicate GET API calls
private profileLoaded = false;
private sessionsLoaded = false;

  // LOADING STATES
  loading = false;
  savingProfile = false;
  savingNotifications = false;
  changingPassword = false;

  // NOTIFICATION PREFERENCES
  notificationPreferences = {
    in_app: {
      organization_request_updates: true,
      ai_provider_request_updates: true
    }
  };

  // PASSWORD FIELDS
  currentPassword = '';
  newPassword = '';
  confirmPassword = '';

  // MESSAGES
  savedMessage = '';
  securityMessage = '';
  notificationMessage = '';

  constructor(
    private settingsService: SettingsService,
    private authService: AuthService,
    private alertService: AlertService,
    private cdr: ChangeDetectorRef
  ) {}

  // INITIALIZE SETTINGS
  ngOnInit(): void {

    const loggedInUser = this.authService.getUser();

    if (!loggedInUser || !loggedInUser['User Id']) {

      this.savedMessage =
        'User information not found. Please login again.';

      return;
    }

    this.userId = loggedInUser['User Id'];

    const isSuperUser =
      loggedInUser['Is SuperUser'] ??
      loggedInUser['Is Superuser'] ??
      false;

    this.responseRole = isSuperUser
      ? 'Super Admin'
      : loggedInUser.Role || 'User';

    this.loadProfile();
  }

  // LOAD PROFILE
  loadProfile(): void {

  if (this.loading || this.profileLoaded) {
    return;
  }

  this.loading = true;
  this.savedMessage = '';

    this.settingsService.getProfile(this.userId)
      .pipe(
        finalize(() => {
          this.loading = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({

        next: (response: any) => {

          this.username = response.username || '';
          this.email = response.email || '';
          this.profileLoaded = true;

          if (response.notification_preferences) {

            const stored = response.notification_preferences;
            this.notificationPreferences = {
              in_app: {
                ...this.notificationPreferences.in_app,
                ...(stored.in_app && typeof stored.in_app === 'object' ? stored.in_app : {})
              }
            };

          }

        },

        error: (error: HttpErrorResponse) => {

          console.error('Profile loading failed:', error);

          this.savedMessage =
            error.error?.detail ||
            'Unable to load profile details.';

        }

      });
  }

  // LOAD ACTIVE SESSIONS
  loadSessions(): void {
    if (this.loadingSessions || this.sessionsLoaded) {
    return;
  }

    this.loadingSessions = true;
    this.sessionMessage = '';

    this.settingsService.getActiveSessions()
      .pipe(
        finalize(() => {
          this.loadingSessions = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({

        next: (response: any) => {
          this.sessionsLoaded = true;

          console.log('Sessions API Response:', response);

          this.sessions = response.Sessions || [];

          this.currentSessionId =
            response['Current Session Id'];

          this.totalSessions =
            response['Total Sessions'] || 0;

          console.log('Sessions loaded:', this.sessions.length);

        },

        error: (error: HttpErrorResponse) => {

          console.error('Sessions API Error:', error);

          this.sessionMessage =
            error.error?.detail ||
            'Unable to load active sessions.';

        }

      });
  }

  // REVOKE INDIVIDUAL SESSION
  revokeSession(session: any): void {

    if (session.id === this.currentSessionId) {
      return;
    }

    Swal.fire({

      title: 'Are you sure?',
      text: `Do you want to revoke ${session.browser} session?`,
      icon: 'warning',

      showCancelButton: true,

      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#6b7280',

      confirmButtonText: 'Yes, Revoke',
      cancelButtonText: 'Cancel',

      reverseButtons: true

    }).then((result) => {

      if (result.isConfirmed) {

        this.settingsService.revokeSession(session.id)
          .subscribe({

            next: () => {

              Swal.fire({
                title: 'Revoked!',
                text: 'Session revoked successfully.',
                icon: 'success',
                confirmButtonColor: '#20a39e'
              });
              this.sessionsLoaded = false;
              this.loadSessions();

            },

            error: (error: HttpErrorResponse) => {

              console.error('Session revoke failed:', error);

              Swal.fire({
                title: 'Error!',
                text: 'Unable to revoke this session.',
                icon: 'error'
              });

            }

          });

      }

    });
  }

  // SIGN OUT CURRENT SESSION
 
signOutCurrentSession(): void {
  Swal.fire({
    title: 'Are you sure?',
    text: 'Do you want to sign out from this device?',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'Yes, Sign Out',
    cancelButtonText: 'Cancel'
  }).then((result) => {

    if (result.isConfirmed) {

      this.authService.logoutSession().subscribe({

        next: () => {
          this.authService.logout();
          window.location.href = '/login';
        },

        error: (error: HttpErrorResponse) => {
          console.error('Sign Out failed:', error);

          Swal.fire(
            'Error',
            error.error?.Error || 'Unable to sign out.',
            'error'
          );
        }

      });
    }
  });
}


  // REVOKE ALL SESSIONS
  revokeAllSessions(): void {

    Swal.fire({

      title: 'Revoke All Sessions?',
      text: 'All active sessions, including your current session, will be logged out.',
      icon: 'warning',

      showCancelButton: true,

      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#6b7280',

      confirmButtonText: 'Yes, Revoke All',
      cancelButtonText: 'Cancel',

      reverseButtons: true

    }).then((result) => {

      if (result.isConfirmed) {

        this.settingsService.revokeAllSessions()
          .subscribe({

            next: (response: any) => {

              Swal.fire({

                title: 'Success!',
                text: response.Message ||
                  'All sessions revoked successfully.',
                icon: 'success',

                confirmButtonColor: '#20a39e'

              }).then(() => {

                this.authService.logout();

              });

            },

            error: (error: HttpErrorResponse) => {

              console.error(
                'Revoke all sessions failed:',
                error
              );

              Swal.fire({

                title: 'Error!',
                text:
                  error.error?.Message ||
                  error.error?.Error ||
                  'Unable to revoke all sessions.',
                icon: 'error'

              });

            }

          });

      }

    });
  }

  // CHANGE TAB
  setTab(
    tab: 'profile' | 'security' | 'notifications'
  ): void {

    this.activeTab = tab;

    this.savedMessage = '';
    this.securityMessage = '';
    this.notificationMessage = '';

    if (tab === 'profile') {
      this.loadProfile();
    }

    if (tab === 'security') {
      this.loadSessions();
    }
  }

  // SAVE PROFILE - EMAIL ONLY
  saveProfile(): void {

    this.savedMessage = '';

    if (!this.email.trim()) {

      this.savedMessage = 'Email is required.';
      return;
    }

    this.savingProfile = true;

    this.settingsService.updateProfile(this.userId, {
      email: this.email.trim()
    }).pipe(
      finalize(() => {
        this.savingProfile = false;
        this.cdr.detectChanges();
      })
    ).subscribe({

      next: (response: any) => {

        this.email = response.email || this.email;

        this.savedMessage =
          'Profile updated successfully.';

      },

      error: (error: HttpErrorResponse) => {

        console.error('Profile update failed:', error);

        this.savedMessage =
          error.error?.email?.[0] ||
          error.error?.detail ||
          'Unable to update profile.';

      }

    });
  }

  // CHANGE PASSWORD
  changePassword(): void {

    this.securityMessage = '';

    if (
      !this.currentPassword ||
      !this.newPassword ||
      !this.confirmPassword
    ) {

      this.securityMessage =
        'Please fill in all password fields.';

      return;
    }

    if (this.newPassword !== this.confirmPassword) {

      this.securityMessage =
        'New passwords do not match.';

      return;
    }

    if (this.newPassword.length < 8) {

      this.securityMessage =
        'New password must contain at least 8 characters.';

      return;
    }

    if (this.currentPassword === this.newPassword) {

      this.securityMessage =
        'New password must be different from current password.';

      return;
    }

    this.changingPassword = true;

    this.settingsService.changePassword({

      old_password: this.currentPassword,
      new_password: this.newPassword

    })
    .pipe(
      finalize(() => {
        this.changingPassword = false;
        this.cdr.detectChanges();
      })
    )
    .subscribe({

      next: (response: any) => {

        this.currentPassword = '';
        this.newPassword = '';
        this.confirmPassword = '';

        this.securityMessage = '';

        this.alertService.success(
          response.Message ||
          'Password changed successfully!'
        );

      },

      error: (error: HttpErrorResponse) => {

        console.error('Password change failed:', error);

        this.alertService.error(

          error.error?.Message ||
          error.error?.detail ||
          error.error?.old_password?.[0] ||
          'Unable to change password. Please check your current password.'

        );

      }

    });
  }

  // SAVE NOTIFICATION PREFERENCES
  saveNotifications(): void {

    this.notificationMessage = '';
    this.savingNotifications = true;

    this.settingsService.updateProfile(this.userId, {

      notification_preferences: {
        in_app: { ...this.notificationPreferences.in_app }
      }

    })
    .pipe(
      finalize(() => {
        this.savingNotifications = false;
        this.cdr.detectChanges();
      })
    )
    .subscribe({

      next: (response: any) => {

        const stored = response.Data?.notification_preferences;
        if (stored?.in_app && typeof stored.in_app === 'object') {
          this.notificationPreferences = {
            in_app: {
              ...this.notificationPreferences.in_app,
              ...stored.in_app
            }
          };
        }

        this.alertService.success(
          'Notification preferences updated successfully!'
        );

      },

      error: (error: HttpErrorResponse) => {

        console.error('Notification update failed:', error);

        this.alertService.error(

          error.error?.Message ||
          error.error?.detail ||
          'Unable to save notification preferences.'

        );

      }

    });
  }

}
