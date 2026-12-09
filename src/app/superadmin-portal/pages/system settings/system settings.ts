import { environment } from '../../../../environments/environment';

import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

interface FeatureFlag {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  editable: boolean;
}

interface SystemSettingsResponse {
  platform: {
    platformName: string;
    tagline: string;
    maintenanceMode: boolean;
  };
  features: FeatureFlag[];
  security: {
    maxLoginAttempts: number;
    sessionTimeout: number;
    minPasswordLength: number;
    enforceSSO: boolean;
  };
  email: {
    smtpHost: string;
    smtpPort: number;
    senderEmail: string;
    senderName: string;
  };
}

interface SystemSettingsSaveResponse {
  message: string;
  settings: SystemSettingsResponse;
}

@Component({
  selector: 'app-system-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './system settings.html',
  styleUrl: './system settings.css'
})
export class SystemSettings implements OnInit {

  activeTab = 'platform';
  message = '';

  private readonly systemSettingsUrl =
    environment.apiUrl + '/super_admin_dashboard/system-settings/';

  loadingSettings = false;
  savingSettings = false;
  settingsError = '';

  // Platform settings
  platformName = 'SmartOps Hub';
  tagline = 'AI-Powered Internal Ticketing';
  maintenanceMode = false;

  // Feature flags
  featureFlags: FeatureFlag[] = [];
  private savedFlagValues = new Map<string, boolean>();

  loadingFlags = false;
  savingFlags = false;
  flagError = '';
  flagMessage = '';

  // Security settings
  security = {
    maxLoginAttempts: 5,
    sessionTimeout: 60,
    minPasswordLength: 8,
    enforceSSO: false,
    mfaRequired: false
  };

  // Email settings
  email = {
    smtpHost: 'smtp.smartops.io',
    smtpPort: 587,
    senderEmail: 'noreply@smartops.io',
    senderName: 'SmartOps Hub'
  };

  constructor(
    private readonly http: HttpClient,
    private readonly changeDetector: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadSystemSettings();
  }

  // Authentication headers
  private getHeaders(): HttpHeaders | null {
    const token = localStorage.getItem('access_token');

    if (!token) {
      return null;
    }

    return new HttpHeaders({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    });
  }

  // Change tabs
  setTab(tab: string): void {
    this.activeTab = tab;
    this.message = '';
    this.flagMessage = '';
    this.flagError = '';
  }

  // Check feature flag changes
  get hasFlagChanges(): boolean {
    return this.featureFlags.some(
      flag =>
        flag.editable &&
        this.savedFlagValues.get(flag.key) !== flag.enabled
    );
  }

  // GET: Load all four sections
  loadSystemSettings(): void {
    if (this.loadingSettings || this.savingSettings) {
      return;
    }

    const headers = this.getHeaders();

    if (!headers) {
      this.settingsError = 'Please log in again to load settings.';
      return;
    }

    this.loadingSettings = true;
    this.loadingFlags = true;
    this.settingsError = '';
    this.flagError = '';

    this.http.get<SystemSettingsResponse>(
      this.systemSettingsUrl,
      { headers }
    ).subscribe({
      next: response => {
        this.applySettings(response);

        this.loadingSettings = false;
        this.loadingFlags = false;

        this.changeDetector.markForCheck();
      },
      error: error => {
        console.error('Error loading system settings:', error);

        this.loadingSettings = false;
        this.loadingFlags = false;
        this.settingsError = 'Unable to load system settings.';
        this.flagError = this.settingsError;

        this.changeDetector.markForCheck();
      }
    });
  }

  // Apply backend response to frontend fields
  private applySettings(response: SystemSettingsResponse): void {

    // Platform
    this.platformName = response.platform.platformName;
    this.tagline = response.platform.tagline;
    this.maintenanceMode = response.platform.maintenanceMode;

    // Feature flags
    this.featureFlags = response.features;

    this.savedFlagValues = new Map(
      response.features.map(flag => [flag.key, flag.enabled])
    );

    // Security
    this.security.maxLoginAttempts =
      response.security.maxLoginAttempts;

    this.security.sessionTimeout =
      response.security.sessionTimeout;

    this.security.minPasswordLength =
      response.security.minPasswordLength;

    this.security.enforceSSO =
      response.security.enforceSSO;

    // Email
    this.email.smtpHost = response.email.smtpHost;
    this.email.smtpPort = response.email.smtpPort;
    this.email.senderEmail = response.email.senderEmail;
    this.email.senderName = response.email.senderName;
  }

  // Toggle feature flag
  toggleFlag(flag: FeatureFlag): void {
    if (!flag.editable || this.loadingSettings || this.savingSettings) {
      return;
    }

    flag.enabled = !flag.enabled;
    this.flagMessage = '';
    this.message = '';
  }

  // Build one PATCH request for all four sections
  saveSettings(): void {
    if (this.loadingSettings || this.savingSettings) {
      return;
    }

    const headers = this.getHeaders();

    if (!headers) {
      this.settingsError = 'Please log in again to save settings.';
      return;
    }

    const features: Record<string, boolean> = {};

    for (const flag of this.featureFlags) {
      if (flag.editable) {
        features[flag.key] = flag.enabled;
      }
    }

    const payload = {
      platform: {
        platformName: this.platformName,
        tagline: this.tagline,
        maintenanceMode: this.maintenanceMode
      },
      features,
      security: {
        maxLoginAttempts: this.security.maxLoginAttempts,
        sessionTimeout: this.security.sessionTimeout,
        minPasswordLength: this.security.minPasswordLength,
        enforceSSO: this.security.enforceSSO
      },
      email: {
        smtpHost: this.email.smtpHost,
        smtpPort: this.email.smtpPort,
        senderEmail: this.email.senderEmail,
        senderName: this.email.senderName
      }
    };

    this.savingSettings = true;
    this.savingFlags = true;
    this.settingsError = '';
    this.flagError = '';
    this.message = '';
    this.flagMessage = '';

    this.http.patch<SystemSettingsSaveResponse>(
      this.systemSettingsUrl,
      payload,
      { headers }
    ).subscribe({
      next: response => {
        this.applySettings(response.settings);

        this.savingSettings = false;
        this.savingFlags = false;

        this.message = response.message;
        this.flagMessage = 'Feature flags saved successfully.';

        this.changeDetector.markForCheck();
      },
      error: error => {
        console.error('Error saving system settings:', error);

        this.savingSettings = false;
        this.savingFlags = false;

        this.settingsError =
          error.error?.message || 'Unable to save system settings.';

        this.flagError = this.settingsError;

        this.changeDetector.markForCheck();
      }
    });
  }

  // Compatibility with existing feature-tab HTML
  loadFeatureFlags(): void {
    this.loadSystemSettings();
  }

  // Compatibility with existing feature-tab HTML
  saveFeatureFlags(): void {
    this.saveSettings();
  }
}
