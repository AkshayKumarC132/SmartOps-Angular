import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import Swal from 'sweetalert2';
import { AuthService } from '../../services/auth.service';
import {
  AIProviderRequest,
  AIProviderService,
  PlatformAIProvider,
  AvailableAIProvider,
  OrganizationProviderState
} from '../../services/ai-provider.service';

@Component({
  selector: 'app-ai-providers',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './ai-providers.html',
  styleUrl: './ai-providers.css'
})
export class AiProviders implements OnInit {
  availableProviders: AvailableAIProvider[] = [];
  platformProviders: PlatformAIProvider[] = [];
  isPlatformSuperuser = false;
  editingProviderId: number | null = null;
  showPlatformForm = false;
  providerForm = { provider: '', model_name: '', base_url: '', api_key: '', is_active: true, is_platform_wide: true, is_platform_default: false };
  reviewNotes: Record<number, string> = {};
  savingPlatformProvider = false;
  configuringRequestId: number | null = null;
  showRequestConfiguration = false;
  configurationForm = { api_key: '', base_url: '', is_active: true };
  selectedRequestForConfiguration: AIProviderRequest | null = null;
  providerRequests: AIProviderRequest[] = [];
  selectionState: OrganizationProviderState | null = null;

  loading = false;
  selectingProviderId: number | null = null;
  loadError = '';
  selectedProviderDetails: AvailableAIProvider | null = null;
  selectedPlatformProviderDetails: PlatformAIProvider | null = null;

  showRequestModal = false;
  requestProviderName = '';
  requestModelName = '';
  requestReason = '';
  requestSubmitting = false;

  constructor(
    private readonly providerService: AIProviderService,
    private readonly authService: AuthService,
    private readonly cdr: ChangeDetectorRef
  ) {
    // Every Admin Portal account remains organization-scoped, including is_superuser=true.
    this.isPlatformSuperuser = false;
  }

  ngOnInit(): void {
    this.loadProviderData();
  }

  loadProviderData(): void {
    this.loading = true;
    this.loadError = '';

    if (this.isPlatformSuperuser) {
      this.loadPlatformData();
      return;
    }

    this.providerService.getAvailableProviders().subscribe({
      next: response => {
        // Backend returns platform_wide_providers and organization_providers separately.
        const combined = [
          ...(Array.isArray(response?.platform_wide_providers) ? response.platform_wide_providers : []),
          ...(Array.isArray(response?.organization_providers) ? response.organization_providers : []),
          ...(Array.isArray((response as any)?.available_providers) ? (response as any).available_providers : [])
        ];
        this.availableProviders = combined.filter((item, index, all) => all.findIndex(other => other.id === item.id) === index);
        this.providerRequests = Array.isArray(response?.provider_requests)
          ? response.provider_requests
          : [];
        this.loadOrganizationRequests();
        this.loadSelection();
      },
      error: error => {
        // The provider catalogue endpoint can fail independently of the
        // organization selection and request-history endpoints. Keep those
        // parts of the page usable instead of stopping the entire page load.
        this.availableProviders = [];
        this.loadError = error?.status === 500
          ? 'The provider catalogue is temporarily unavailable. Your organization selection and provider request history will still be loaded. Please retry shortly.'
          : this.errorMessage(error, 'Could not load available AI providers.');

        this.loadOrganizationRequests();
        this.loadSelection();
        this.cdr.markForCheck();
      }
    });
  }

  private loadPlatformData(): void {
    this.providerService.getPlatformProviders().subscribe({
      next: providers => {
        this.platformProviders = Array.isArray(providers) ? providers : [];
        // Provider request review is handled exclusively in the Super Admin Portal.
        this.providerRequests = [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: error => {
        this.loadError = this.errorMessage(error, 'Could not load platform AI provider configurations.');
        this.loading = false;
        this.cdr.markForCheck();
      }
    });
  }

  openCreateProvider(): void {
    this.editingProviderId = null;
    this.showPlatformForm = true;
    this.providerForm = { provider: '', model_name: '', base_url: '', api_key: '', is_active: true, is_platform_wide: true, is_platform_default: false };
    this.showRequestModal = false;
  }

  editPlatformProvider(provider: PlatformAIProvider): void {
    this.editingProviderId = provider.id;
    this.showPlatformForm = true;
    this.providerForm = { provider: provider.provider, model_name: provider.model_name, base_url: provider.base_url || '', api_key: '', is_active: provider.is_active, is_platform_wide: provider.is_platform_wide, is_platform_default: provider.is_platform_default };
  }

  savePlatformProvider(): void {
    const payload: any = { ...this.providerForm };
    if (!payload.api_key) delete payload.api_key;
    this.savingPlatformProvider = true;
    const request = this.editingProviderId
      ? this.providerService.updatePlatformProvider(this.editingProviderId, payload)
      : this.providerService.createPlatformProvider(payload);
    request.pipe(finalize(() => { this.savingPlatformProvider = false; this.cdr.markForCheck(); })).subscribe({
      next: () => {
        this.providerForm = { provider: '', model_name: '', base_url: '', api_key: '', is_active: true, is_platform_wide: true, is_platform_default: false };
        this.editingProviderId = null;
        this.showPlatformForm = false;
        void Swal.fire('Saved', 'Platform AI provider configuration saved.', 'success');
        this.loadProviderData();
      },
      error: error => void Swal.fire('Unable to save provider', this.errorMessage(error, 'Check the provider configuration.'), 'error')
    });
  }

  deletePlatformProvider(provider: PlatformAIProvider): void {
    void Swal.fire({ title: `Delete ${provider.provider}?`, text: 'This will remove the platform provider configuration.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Delete' }).then(result => {
      if (!result.isConfirmed) return;
      this.providerService.deletePlatformProvider(provider.id).subscribe({
        next: () => { void Swal.fire('Deleted', 'Provider configuration deleted.', 'success'); this.loadProviderData(); },
        error: error => void Swal.fire('Unable to delete', this.errorMessage(error, 'Provider could not be deleted.'), 'error')
      });
    });
  }

  private loadOrganizationRequests(): void {
    this.providerService.getProviderRequests().subscribe({
      next: requests => {
        this.providerRequests = Array.isArray(requests) ? requests : this.providerRequests;
        this.cdr.markForCheck();
      },
      error: () => {
        // Keep provider_requests from the available-provider response when the
        // dedicated organization request endpoint is unavailable.
        this.cdr.markForCheck();
      }
    });
  }

  private loadSelection(): void {
    this.providerService.getOrganizationSelection().pipe(finalize(() => {
      this.loading = false;
      this.cdr.markForCheck();
    })).subscribe({
      next: state => {
        this.selectionState = state;
      },
      error: error => {
        this.loadError = this.errorMessage(error, 'Could not load your organization AI provider selection.');
      }
    });
  }

  get selectedProviderId(): number | null {
    return this.selectionState?.selection?.provider_config ?? null;
  }

  get effectiveProvider(): AvailableAIProvider | null {
    return this.selectionState?.effective_provider ?? null;
  }

  get usesPlatformDefault(): boolean {
    return this.selectionState?.uses_platform_default ?? true;
  }

  // The backend returns fallback_status rather than fallback_applied/fallback_reason.
  get hasProviderFallback(): boolean {
    return !!this.selectionState?.fallback_status?.startsWith('FALLBACK_APPLIED');
  }

  get providerFallbackMessage(): string {
    return this.selectionState?.fallback_status || '';
  }

  get pendingRequestCount(): number {
    return this.providerRequests.filter(request => request.status === 'PENDING').length;
  }

  // Organization Admins can track their own provider requests. Platform Super Admin
  // request review remains exclusively in the dedicated Super Admin Portal.
  get pendingProviderRequests(): AIProviderRequest[] {
    return this.providerRequests.filter(request => request.status === 'PENDING');
  }

  get approvedProviderRequests(): AIProviderRequest[] {
    return this.providerRequests.filter(request => request.status === 'APPROVED');
  }

  get rejectedProviderRequests(): AIProviderRequest[] {
    return this.providerRequests.filter(request => request.status === 'REJECTED');
  }

  requestConfigurationLabel(request: AIProviderRequest): string {
    if (request.configuration_status === 'CONFIGURED') return 'Configuration received';
    if (request.configuration_status === 'REQUESTED') return 'Waiting for config from Super Admin';
    if (request.configuration_status === 'NOT_REQUESTED') return 'Approved — configuration not requested';
    return request.status === 'APPROVED' ? 'Approved — configuration not requested' : 'Awaiting review';
  }

  canRequestConfiguration(request: AIProviderRequest): boolean {
    return request.status === 'APPROVED' &&
      (request.configuration_status === 'NOT_REQUESTED' || !request.configuration_status);
  }

  requestConfiguration(request: AIProviderRequest): void {
    if (!this.canRequestConfiguration(request) || this.configuringRequestId !== null) return;
    this.configuringRequestId = request.id;
    this.providerService.requestProviderConfiguration(request.id).pipe(finalize(() => {
      this.configuringRequestId = null;
      this.cdr.markForCheck();
    })).subscribe({
      next: response => {
        const updated = response?.provider_request as AIProviderRequest | undefined;
        this.providerRequests = this.providerRequests.map(item =>
          item.id === request.id
            ? (updated || { ...item, configuration_status: 'REQUESTED' as any })
            : item
        );
        void Swal.fire({
          icon: 'success',
          title: 'Configuration requested',
          text: 'Waiting for config from Super Admin.',
          timer: 1800,
          showConfirmButton: false
        });
        this.loadOrganizationRequests();
      },
      error: error => void Swal.fire(
        'Unable to request configuration',
        this.errorMessage(error, 'The configuration request could not be submitted.'),
        'error'
      )
    });
  }

  openProviderDetails(provider: AvailableAIProvider): void {
    this.selectedProviderDetails = provider;
  }

  openPlatformProviderDetails(provider: PlatformAIProvider): void {
    this.selectedPlatformProviderDetails = provider;
  }

  closePlatformProviderDetails(): void {
    this.selectedPlatformProviderDetails = null;
  }

  closeProviderDetails(): void {
    this.selectedProviderDetails = null;
  }

  isSelected(provider: AvailableAIProvider): boolean {
    return this.selectedProviderId === provider.id;
  }

  isEffective(provider: AvailableAIProvider): boolean {
    return this.effectiveProvider?.id === provider.id;
  }

  selectProvider(provider: AvailableAIProvider): void {
    if (provider.is_active === false || this.isSelected(provider) || this.selectingProviderId !== null) return;

    void Swal.fire({
      title: 'Change organization AI provider?',
      text: `Use ${this.label(provider.provider)} (${provider.model_name}) for your organization?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Use this provider',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#245fc5'
    }).then(result => {
      if (!result.isConfirmed) return;

      this.selectingProviderId = provider.id;
      this.providerService.selectOrganizationProvider(provider.id).pipe(finalize(() => {
        this.selectingProviderId = null;
        this.cdr.markForCheck();
      })).subscribe({
        next: () => {
          void Swal.fire({
            icon: 'success',
            title: 'Organization provider updated',
            text: `${this.label(provider.provider)} is now selected for your organization.`,
            timer: 1700,
            showConfirmButton: false
          });
          this.loadProviderData();
        },
        error: error => void Swal.fire(
          'Unable to select provider',
          this.errorMessage(error, 'The provider could not be selected. Check that it is still available to your organization.'),
          'error'
        )
      });
    });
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
    const provider = this.requestProviderName.trim();
    const model = this.requestModelName.trim();
    const reason = this.requestReason.trim();

    if (!provider || !model || !reason) {
      void Swal.fire(
        'Required fields missing',
        'Provider name, model name, and reason are required.',
        'warning'
      );
      return;
    }

    this.requestSubmitting = true;
    this.providerService.submitProviderRequest({
      requested_provider: provider,
      requested_model: model,
      reason
    }).pipe(finalize(() => {
      this.requestSubmitting = false;
      this.cdr.markForCheck();
    })).subscribe({
      next: request => {
        this.providerRequests = [request, ...this.providerRequests];
        this.showRequestModal = false;
        void Swal.fire({
          icon: 'success',
          title: 'Request submitted',
          text: 'Your request has been sent to the platform Super Admin for review.',
          timer: 1900,
          showConfirmButton: false
        });
        this.loadProviderData();
      },
      error: error => void Swal.fire(
        'Request not submitted',
        this.errorMessage(error, 'The provider request could not be submitted.'),
        'error'
      )
    });
  }

  label(provider: string): string {
    const known: Record<string, string> = {
      OPENAI: 'ChatGPT',
      GEMINI: 'Gemini',
      ANTHROPIC: 'Anthropic',
      OLLAMA: 'Ollama',
      DEEPSEEK: 'DeepSeek'
    };
    return known[provider.toUpperCase()] ?? provider;
  }

  providerSymbol(provider: string): string {
    const symbols: Record<string, string> = {
      GEMINI: '✦',
      OPENAI: '֎',
      ANTHROPIC: '✴',
      OLLAMA: '◉',
      DEEPSEEK: '◈'
    };
    return symbols[provider.toUpperCase()] ?? '✦';
  }

  trackProvider(_index: number, provider: AvailableAIProvider): number {
    return provider.id;
  }

  trackRequest(_index: number, request: AIProviderRequest): number {
    return request.id;
  }

  private errorMessage(error: any, fallback: string): string {
    const body = error?.error;
    if (typeof body === 'string') return body;
    if (body && typeof body === 'object') {
      const values = Object.values(body).flatMap(value =>
        Array.isArray(value) ? value : [value]
      );
      const message = values.find(value => typeof value === 'string');
      if (message) return message as string;
      if (body.Error) return String(body.Error);
      if (body.detail) return String(body.detail);
    }
    return error?.message || fallback;
  }
}
