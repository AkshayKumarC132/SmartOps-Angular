import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { AIProviderService } from '../../services/ai-provider-service';

import type {
  AIProviderRequest,
  ProviderRequestStatus
} from '../../services/ai-provider-service';

@Component({
  selector: 'app-ai-provider-requests',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './ai-provider-requests.html',
  styleUrl: './ai-provider-requests.css'
})
export class AiProviderRequests implements OnInit {

  // Request data
  requests: AIProviderRequest[] = [];

  // Loading and submitting states
  loading = false;
  submittingId: number | null = null;

  // Messages
  errorMessage = '';
  successMessage = '';

  // Filters
  searchText = '';
  selectedStatus = 'ALL';

  constructor(
    private readonly aiProviderService: AIProviderService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadRequests();
  }

  // Load all AI provider requests
 loadRequests(): void {

  // Prevent duplicate API calls
  if (this.loading) {
    return;
  }

  this.loading = true;
  this.errorMessage = '';
  this.successMessage = '';

  this.cdr.detectChanges();

  this.cdr.detectChanges();

  this.aiProviderService.getProviderRequests()
    .pipe(
      finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
        console.log('Loading completed:', this.loading);
      })
    )
    .subscribe({
      next: (data: AIProviderRequest[]) => {
        console.log('Provider API response:', data);

        this.requests = Array.isArray(data) ? [...data] : [];
        this.cdr.detectChanges();
      },

      error: (error: any) => {
        console.error('Provider API error:', error);

        this.errorMessage =
          error.error?.detail ||
          error.error?.Error ||
          'Unable to load AI provider requests.';

        this.cdr.detectChanges();
      }
    });
}
  // Search and status filtering
  get filteredRequests(): AIProviderRequest[] {

    const search = this.searchText.toLowerCase().trim();

    return this.requests.filter((request) => {

      const matchesSearch =
        !search ||
        request.organization_name?.toLowerCase().includes(search) ||
        request.requested_provider?.toLowerCase().includes(search) ||
        request.requested_model?.toLowerCase().includes(search) ||
        request.requested_by_username?.toLowerCase().includes(search);

      const matchesStatus =
        this.selectedStatus === 'ALL' ||
        request.status === this.selectedStatus;

      return matchesSearch && matchesStatus;

    });
  }

  // Total pending requests
  get pendingCount(): number {
    return this.requests.filter(
      request => request.status === 'PENDING'
    ).length;
  }

  // Total approved requests
  get approvedCount(): number {
    return this.requests.filter(
      request => request.status === 'APPROVED'
    ).length;
  }

  // Total rejected requests
  get rejectedCount(): number {
    return this.requests.filter(
      request => request.status === 'REJECTED'
    ).length;
  }

  // Approve or reject provider request
  reviewRequest(
    request: AIProviderRequest,
    decision: 'APPROVED' | 'REJECTED'
  ): void {

    if (request.status !== 'PENDING') {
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
      })
    )
    .subscribe({

      next: (updatedRequest: AIProviderRequest) => {

        const index = this.requests.findIndex(
          item => item.id === request.id
        );

        if (index !== -1) {
          this.requests[index] = updatedRequest;
        }

        this.successMessage =
          `Provider request ${decision.toLowerCase()} successfully.`;

        console.log('Updated provider request:', updatedRequest);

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

  // Status badge CSS class
  getStatusClass(status: ProviderRequestStatus): string {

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

  // Format requested date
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
