
import {
  Component,
  OnInit,
  ChangeDetectorRef
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { AIProviderService } from '../../services/ai-provider-service';

import type {
  AIProviderRequest,
  ProviderRequestStatus,
  ProviderConfigurationStatus
} from '../../services/ai-provider-service';

@Component({
  selector: 'app-ai-provider-requests',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './ai-provider-requests.html',
  styleUrl: './ai-provider-requests.css'
})
export class AiProviderRequests implements OnInit {

  requests: AIProviderRequest[] = [];

  loading = false;
  submittingId: number | null = null;

  errorMessage = '';
  successMessage = '';

  searchText = '';
  selectedStatus = 'ALL';

  // Selected request details
  selectedRequest: AIProviderRequest | null = null;
  isReviewPage = false;

  // Confirmation popup
  confirmationRequest: AIProviderRequest | null = null;
  confirmationDecision: 'APPROVED' | 'REJECTED' | null = null;

  // Configuration popup
  configurationRequest: AIProviderRequest | null = null;

  apiKey = '';
  baseUrl = '';
  providerActive = true;

  constructor(
    private readonly aiProviderService: AIProviderService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadRequests();
  }

  // Load requests dynamically from backend
  loadRequests(): void {
    if (this.loading) {
      return;
    }

    this.loading = true;
    this.errorMessage = '';

    this.aiProviderService.getProviderRequests()
      .pipe(
        finalize(() => {
          this.loading = false;
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (data: AIProviderRequest[]) => {
          this.requests = Array.isArray(data) ? [...data] : [];

          if (this.selectedRequest) {
            const updated = this.requests.find(
              r => r.id === this.selectedRequest?.id
            );

            if (updated) {
              this.selectedRequest = { ...updated };
            }
          }

          this.cdr.detectChanges();
        },
        error: (error: any) => {
          console.error('Provider API error:', error);

          this.errorMessage =
            error.error?.detail ||
            error.error?.Error ||
            this.getErrorMessage(error.error) ||
            'Unable to load AI provider requests.';

          this.cdr.detectChanges();
        }
      });
  }

  // Search and status filtering
  get filteredRequests(): AIProviderRequest[] {
    const search = this.searchText.toLowerCase().trim();

    return this.requests.filter(request => {
      const matchesSearch =
        !search ||
        request.organization_name?.toLowerCase().includes(search) ||
        request.requested_provider?.toLowerCase().includes(search) ||
        request.requested_model?.toLowerCase().includes(search) ||
        request.requested_by_username?.toLowerCase().includes(search) ||
        request.reason?.toLowerCase().includes(search);

      const matchesStatus =
        this.selectedStatus === 'ALL' ||
        request.status === this.selectedStatus;

      return matchesSearch && matchesStatus;
    });
  }

  get totalCount(): number {
    return this.requests.length;
  }

  get pendingCount(): number {
    return this.requests.filter(r => r.status === 'PENDING').length;
  }

  get approvedCount(): number {
    return this.requests.filter(r => r.status === 'APPROVED').length;
  }

  get rejectedCount(): number {
    return this.requests.filter(r => r.status === 'REJECTED').length;
  }

  // Open selected request details
  openReviewPage(request: AIProviderRequest): void {
    this.selectedRequest = { ...request };
    this.isReviewPage = true;
    this.errorMessage = '';
    this.successMessage = '';
  }

  // Return to requests table
  backToRequests(): void {
    this.selectedRequest = null;
    this.isReviewPage = false;
    this.errorMessage = '';
    this.successMessage = '';
  }

  // Open confirmation popup after validating mandatory notes
  openReviewConfirmation(
    request: AIProviderRequest,
    decision: 'APPROVED' | 'REJECTED'
  ): void {

    if (request.status !== 'PENDING') {
      return;
    }

    if (!request.superuser_notes?.trim()) {
      this.errorMessage =
        'Review notes are mandatory before approving or rejecting.';

      return;
    }

    this.errorMessage = '';
    this.confirmationRequest = request;
    this.confirmationDecision = decision;
  }

  // Close confirmation popup
  cancelReviewConfirmation(): void {
    this.confirmationRequest = null;
    this.confirmationDecision = null;
  }

  // Confirm action and call backend
  confirmReviewAction(): void {
    if (
      !this.confirmationRequest ||
      !this.confirmationDecision ||
      this.submittingId !== null
    ) {
      return;
    }

    const request = this.confirmationRequest;
    const decision = this.confirmationDecision;

    this.cancelReviewConfirmation();

    this.reviewRequest(request, decision);
  }

  // Approve or reject using existing backend PATCH API
  reviewRequest(
    request: AIProviderRequest,
    decision: 'APPROVED' | 'REJECTED'
  ): void {

    if (request.status !== 'PENDING') {
      return;
    }

    if (this.submittingId !== null) {
      return;
    }

    const notes = request.superuser_notes || '';

    if (!notes.trim()) {
      this.errorMessage =
        'Review notes are mandatory before approving or rejecting.';

      return;
    }

    this.submittingId = request.id;
    this.errorMessage = '';
    this.successMessage = '';

    this.aiProviderService.reviewProviderRequest(
      request.id,
      {
        status: decision,
        superuser_notes: notes.trim()
      }
    )
    .pipe(
      finalize(() => {
        this.submittingId = null;
        this.cdr.detectChanges();
      })
    )
    .subscribe({
      next: (updatedRequest: AIProviderRequest) => {
        this.successMessage =
          `Provider request ${decision.toLowerCase()} successfully.`;

        const index = this.requests.findIndex(
          r => r.id === request.id
        );

        if (index !== -1) {
          this.requests[index] = {
            ...this.requests[index],
            ...updatedRequest
          };
        }

        this.selectedRequest = null;
        this.isReviewPage = false;

        this.loadRequests();
      },
      error: (error: any) => {
        console.error('Error reviewing provider request:', error);

        this.errorMessage =
          error.error?.detail ||
          error.error?.Error ||
          this.getErrorMessage(error.error) ||
          'Unable to review provider request.';
      }
    });
  }

  // Open configuration popup
  openConfiguration(request: AIProviderRequest): void {
    if (
      request.status !== 'APPROVED' ||
      request.configuration_status !== 'REQUESTED'
    ) {
      return;
    }

    this.configurationRequest = request;
    this.apiKey = '';
    this.baseUrl = '';
    this.providerActive = true;
    this.errorMessage = '';
  }

  closeConfiguration(): void {
    if (this.submittingId !== null) {
      return;
    }

    this.configurationRequest = null;
    this.apiKey = '';
    this.baseUrl = '';
    this.providerActive = true;
  }

  // Save configuration using existing backend POST API
  saveConfiguration(): void {
    if (!this.configurationRequest || this.submittingId !== null) {
      return;
    }

    const request = this.configurationRequest;

    this.submittingId = request.id;
    this.errorMessage = '';
    this.successMessage = '';

    const payload = {
      api_key: this.apiKey.trim() || undefined,
      base_url: this.baseUrl.trim() || undefined,
      is_active: this.providerActive
    };

    this.aiProviderService.configureProviderRequest(
      request.id,
      payload
    )
    .pipe(
      finalize(() => {
        this.submittingId = null;
        this.cdr.detectChanges();
      })
    )
    .subscribe({
      next: () => {
        this.successMessage = 'Provider configured successfully.';

        this.configurationRequest = null;
        this.apiKey = '';
        this.baseUrl = '';
        this.providerActive = true;

        this.loadRequests();
      },
      error: (error: any) => {
        console.error('Provider configuration error:', error);

        this.errorMessage =
          error.error?.detail ||
          error.error?.Error ||
          this.getErrorMessage(error.error) ||
          'Unable to configure provider.';
      }
    });
  }

  getStatusClass(status: ProviderRequestStatus): string {
    switch (status) {
      case 'APPROVED':
        return 'approved';
      case 'REJECTED':
        return 'rejected';
      default:
        return 'pending';
    }
  }

  getConfigurationStatusClass(
    status: ProviderConfigurationStatus | null | undefined
  ): string {
    switch (status) {
      case 'CONFIGURED':
        return 'configured';
      case 'REQUESTED':
        return 'configuration-requested';
      default:
        return 'not-requested';
    }
  }

  formatDate(date: string | null): string {
    if (!date) {
      return '-';
    }

    const parsedDate = new Date(date);

    if (isNaN(parsedDate.getTime())) {
      return '-';
    }

    return parsedDate.toLocaleString();
  }

  private getErrorMessage(error: any): string {
    if (!error || typeof error !== 'object') {
      return '';
    }

    return Object.values(error)
      .flat()
      .filter((value): value is string => typeof value === 'string')
      .join(' ');
  }
}
