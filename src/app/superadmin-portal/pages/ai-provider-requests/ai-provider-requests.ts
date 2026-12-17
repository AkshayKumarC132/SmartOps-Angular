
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
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './ai-provider-requests.html',
  styleUrl: './ai-provider-requests.css'
})
export class AiProviderRequests implements OnInit {

  // Provider request data
  requests: AIProviderRequest[] = [];

  // Loading and submitting states
  loading = false;
  submittingId: number | null = null;

  // Messages
  errorMessage = '';
  successMessage = '';

  // Search and filters
  searchText = '';
  selectedStatus = 'ALL';

  // Configuration popup
  selectedRequest: AIProviderRequest | null = null;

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

  // Load all provider requests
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

          this.requests = Array.isArray(data)
            ? [...data]
            : [];

          this.errorMessage = '';
          this.cdr.detectChanges();
        },

        error: (error: any) => {

          console.error(
            'Provider API error:',
            error
          );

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

    const search = this.searchText
      .toLowerCase()
      .trim();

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

  // Summary counts
  get totalCount(): number {
    return this.requests.length;
  }

  get pendingCount(): number {
    return this.requests.filter(
      request => request.status === 'PENDING'
    ).length;
  }

  get approvedCount(): number {
    return this.requests.filter(
      request => request.status === 'APPROVED'
    ).length;
  }

  get rejectedCount(): number {
    return this.requests.filter(
      request => request.status === 'REJECTED'
    ).length;
  }

  // Review provider request
  reviewRequest(
    request: AIProviderRequest,
    decision: 'APPROVED' | 'REJECTED'
  ): void {

    if (
      request.status !== 'PENDING' ||
      this.submittingId !== null
    ) {
      return;
    }

    const notes = request.superuser_notes || '';

    if (decision === 'REJECTED' && !notes.trim()) {

      this.errorMessage =
        'Please enter review notes before rejecting.';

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

      next: () => {

        this.successMessage =
          `Provider request ${decision.toLowerCase()} successfully.`;

        // Reload the latest backend data
        this.loadRequests();
      },

      error: (error: any) => {

        console.error(
          'Error reviewing provider request:',
          error
        );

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

    this.selectedRequest = request;

    this.apiKey = '';
    this.baseUrl = '';
    this.providerActive = true;

    this.errorMessage = '';
  }

  // Close configuration popup
  closeConfiguration(): void {

    this.selectedRequest = null;

    this.apiKey = '';
    this.baseUrl = '';
    this.providerActive = true;
  }

  // Save provider configuration
  saveConfiguration(): void {

    if (!this.selectedRequest) {
      return;
    }

    if (this.submittingId !== null) {
      return;
    }

    const request = this.selectedRequest;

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

        this.successMessage =
          'Provider configured successfully.';

        this.closeConfiguration();

        // Fetch latest configuration status
        this.loadRequests();
      },

      error: (error: any) => {

        console.error(
          'Provider configuration error:',
          error
        );

        this.errorMessage =
          error.error?.detail ||
          error.error?.Error ||
          this.getErrorMessage(error.error) ||
          'Unable to configure provider.';
      }

    });
  }

  // Approval status CSS
  getStatusClass(
    status: ProviderRequestStatus
  ): string {

    switch (status) {

      case 'APPROVED':
        return 'approved';

      case 'REJECTED':
        return 'rejected';

      case 'PENDING':
      default:
        return 'pending';
    }
  }

  // Configuration status CSS
  getConfigurationStatusClass(
    status: ProviderConfigurationStatus | null | undefined
  ): string {

    switch (status) {

      case 'CONFIGURED':
        return 'configured';

      case 'REQUESTED':
        return 'configuration-requested';

      case 'NOT_REQUESTED':
      default:
        return 'not-requested';
    }
  }

  // Format date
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

  // Read backend validation errors
  private getErrorMessage(error: any): string {

    if (!error || typeof error !== 'object') {
      return '';
    }

    return Object.values(error)
      .flat()
      .filter((value): value is string =>
        typeof value === 'string'
      )
      .join(' ');
  }
}
