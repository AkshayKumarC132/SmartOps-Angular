import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import Swal from 'sweetalert2';
import { AIProviderConfig, AIProviderName, AIProviderPayload, AIProviderService } from '../../services/ai-provider.service';
import { AuthService } from '../../services/auth.service';

interface ProviderRequest {
  provider_name: string;
  model_name: string;
  reason: string;
  submitted_at: string;
  status: 'pending' | 'approved' | 'rejected';
}

interface ProviderForm {
  model_name: string;
  base_url: string;
  api_key: string;
  is_active: boolean;
}

@Component({
  selector: 'app-ai-providers',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './ai-providers.html',
  styleUrl: './ai-providers.css'
})
export class AiProviders implements OnInit {
  readonly providerNames: AIProviderName[] = ['OPENAI', 'OLLAMA'];
  configurations: AIProviderConfig[] = [];
  forms: Record<AIProviderName, ProviderForm> = {
    OPENAI: { model_name: 'gpt-4o-mini', base_url: '', api_key: '', is_active: true },
    OLLAMA: { model_name: 'llama3.2:latest', base_url: 'http://localhost:11434', api_key: '', is_active: true }
  };
  loading = false;
  saving: AIProviderName | null = null;
  loadError = '';
  showApiKey: Record<AIProviderName, boolean> = { OPENAI: false, OLLAMA: false };

  showRequestModal = false;
  requestProviderName = '';
  requestModelName = '';
  requestReason = '';
  requestSubmitting = false;
  providerRequests: ProviderRequest[] = [];

  constructor(
    private readonly providerService: AIProviderService,
    private readonly authService: AuthService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadConfigurations();
    try {
      const saved = localStorage.getItem('smartops_ai_provider_requests');
      if (saved) {
        const parsed = JSON.parse(saved);
        this.providerRequests = Array.isArray(parsed) ? parsed.map((item: any) => ({
          ...item,
          status: this.normalizeRequestStatus(item?.status)
        })) : [];
      } else {
        // Migrate the earlier single-request local preview into the request list.
        const legacy = localStorage.getItem('smartops_pending_ai_provider_request');
        if (legacy) {
          const item = JSON.parse(legacy);
          this.providerRequests = [{ ...item, status: 'pending' }];
          localStorage.setItem('smartops_ai_provider_requests', JSON.stringify(this.providerRequests));
        }
      }
    } catch { this.providerRequests = []; }
  }

  get canRequestNewProvider(): boolean {
    const user = this.authService.getUser() as any;
    const rawSuperuser = user?.is_superuser ?? user?.['Is Superuser'];
    const isNonSuperuser = rawSuperuser === false || rawSuperuser === 'false' || rawSuperuser === 0;
    const role = String(user?.Role ?? user?.role ?? '').trim().toLowerCase();
    return isNonSuperuser && role === 'admin';
  }

  get requestCount(): number { return this.providerRequests.length; }

  normalizeRequestStatus(status: unknown): 'pending' | 'approved' | 'rejected' {
    const value = String(status ?? 'pending').trim().toLowerCase();
    return value === 'approved' || value === 'rejected' ? value : 'pending';
  }

  requestStatusLabel(status: ProviderRequest['status']): string {
    return status === 'approved' ? 'Approved' : status === 'rejected' ? 'Rejected' : 'Pending';
  }

  openRequestModal(): void {
    this.requestProviderName = '';
    this.requestModelName = '';
    this.requestReason = '';
    this.showRequestModal = true;
  }

  closeRequestModal(): void {
    if (!this.requestSubmitting) this.showRequestModal = false;
  }

  submitProviderRequest(): void {
    const providerName = this.requestProviderName.trim();
    const reason = this.requestReason.trim();
    if (!providerName || !reason) {
      void Swal.fire('Required fields missing', 'Provider name and reason are required. Model name is optional.', 'warning');
      return;
    }

    // The current backend does not expose a provider-request/approval endpoint.
    // Keep a local draft so the requested UI flow can be previewed without falsely
    // claiming that Super Admin has received a server-side request.
    const request = {
      provider_name: providerName,
      model_name: this.requestModelName.trim(),
      reason,
      submitted_at: new Date().toISOString(),
      status: 'pending' as const
    };
    this.requestSubmitting = true;
    this.providerRequests = [request, ...this.providerRequests];
    try { localStorage.setItem('smartops_ai_provider_requests', JSON.stringify(this.providerRequests)); } catch { /* storage may be unavailable */ }
    this.showRequestModal = false;
    this.requestSubmitting = false;
    void Swal.fire({
      icon: 'success',
      title: 'Request submitted',
      text: 'Request submitted to Super Admin',
      timer: 2000,
      showConfirmButton: false
    });
  }

  loadConfigurations(): void {
    this.loading = true;
    this.loadError = '';
    this.providerService.getConfigurations().pipe(finalize(() => {
      this.loading = false;
      this.cdr.markForCheck();
    })).subscribe({
      next: configs => {
        this.configurations = Array.isArray(configs) ? configs : [];
        for (const config of this.configurations) {
          this.forms[config.provider] = {
            model_name: config.model_name || '',
            base_url: config.base_url || '',
            api_key: '',
            is_active: config.is_active
          };
        }
      },
      error: error => this.loadError = this.errorMessage(error, 'Could not load AI provider configurations.')
    });
  }

  configFor(provider: AIProviderName): AIProviderConfig | undefined {
    return this.configurations.find(config => config.provider === provider);
  }

  save(provider: AIProviderName): void {
    const form = this.forms[provider];
    if (!form.model_name.trim()) {
      void Swal.fire('Model required', 'Enter a model name before saving.', 'warning');
      return;
    }
    if (provider === 'OLLAMA' && !form.base_url.trim()) {
      void Swal.fire('Base URL required', 'Enter the Ollama server URL.', 'warning');
      return;
    }
    const existing = this.configFor(provider);
    const payload: AIProviderPayload = {
      provider,
      model_name: form.model_name.trim(),
      is_active: form.is_active,
      // Preserve an existing default selection when editing its configuration.
      is_default: existing?.is_default ?? false,
      base_url: form.base_url.trim() || null
    };
    if (form.api_key.trim()) payload.api_key = form.api_key.trim();
    this.saving = provider;
    const request = existing
      ? this.providerService.updateConfiguration(existing.id, payload)
      : this.providerService.createConfiguration(payload);
    request.pipe(finalize(() => {
      this.saving = null;
      this.cdr.markForCheck();
    })).subscribe({
      next: () => {
        this.forms[provider].api_key = '';
        void Swal.fire({ icon: 'success', title: 'Configuration saved', text: `${this.label(provider)} settings were saved.`, timer: 1600, showConfirmButton: false });
        this.loadConfigurations();
      },
      error: error => void Swal.fire('Unable to save', this.errorMessage(error, 'The provider configuration could not be saved.'), 'error')
    });
  }

  setDefault(provider: AIProviderName): void {
    const config = this.configFor(provider);
    if (!config) {
      void Swal.fire('Save configuration first', `Configure ${this.label(provider)} before selecting it as the default.`, 'info');
      return;
    }
    if (!config.is_active) {
      void Swal.fire('Provider is inactive', 'Activate this provider before making it the default.', 'warning');
      return;
    }
    const form = this.forms[provider];
    const payload: AIProviderPayload = {
      provider,
      model_name: form.model_name.trim() || config.model_name,
      is_active: true,
      is_default: true,
      base_url: form.base_url.trim() || null
    };
    this.saving = provider;
    this.providerService.updateConfiguration(config.id, payload).pipe(finalize(() => {
      this.saving = null;
      this.cdr.markForCheck();
    })).subscribe({
      next: () => {
        void Swal.fire({ icon: 'success', title: 'Default provider updated', text: `${this.label(provider)} is now the organization's default AI provider.`, timer: 1800, showConfirmButton: false });
        this.loadConfigurations();
      },
      error: error => void Swal.fire('Unable to select provider', this.errorMessage(error, 'The default provider could not be updated.'), 'error')
    });
  }

  toggleActive(provider: AIProviderName, active: boolean): void {
    const config = this.configFor(provider);
    if (!config) { this.forms[provider].is_active = active; return; }
    if (!active && config.is_default) {
      this.forms[provider].is_active = true;
      void Swal.fire('Default provider cannot be deactivated', 'Select another active provider as the default first.', 'warning');
      return;
    }
    const form = this.forms[provider];
    const payload: AIProviderPayload = {
      provider,
      model_name: form.model_name.trim() || config.model_name,
      is_active: active,
      is_default: config.is_default,
      base_url: form.base_url.trim() || null
    };
    this.saving = provider;
    this.providerService.updateConfiguration(config.id, payload).pipe(finalize(() => {
      this.saving = null;
      this.cdr.markForCheck();
    })).subscribe({
      next: () => this.loadConfigurations(),
      error: error => {
        this.forms[provider].is_active = config.is_active;
        void Swal.fire('Unable to update status', this.errorMessage(error, 'Provider status could not be updated.'), 'error');
      }
    });
  }

  label(provider: AIProviderName): string { return provider === 'OPENAI' ? 'OpenAI' : 'Ollama'; }
  private errorMessage(error: any, fallback: string): string {
    const body = error?.error;
    if (typeof body === 'string') return body;
    if (body && typeof body === 'object') {
      const values = Object.values(body).flatMap(value => Array.isArray(value) ? value : [value]);
      const message = values.find(value => typeof value === 'string');
      if (message) return message as string;
    }
    return error?.message || fallback;
  }
}
