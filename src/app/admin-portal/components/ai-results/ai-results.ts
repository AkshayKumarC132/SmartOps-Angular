
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, finalize, of, switchMap, take, timer, throwError } from 'rxjs';
import Swal from 'sweetalert2';
import {
  AIResult,
  AIResultService
} from '../../services/ai-result.service';
import { OrganizationContextService } from '../../services/organization-context.service';
interface StructuredAIResult {
  summary: string;
  suggested_tags: string[];
  suggested_team: string | null;
  knowledge_base_suggestions: string[];
}

@Component({
  selector: 'app-ai-results',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './ai-results.html',
  styleUrl: './ai-results.css'
})
export class AiResults implements OnInit {
  readonly Math = Math;

  results: AIResult[] = [];

  loading = false;
  errorMessage = '';
  successMessage = '';

  feedbackSubmitting: Record<number, boolean> = {};
  feedbackSubmitted: Record<number, boolean> = {};
  feedbackChoice: Record<number, boolean> = {};

  // Live responses from the backend evidence and evaluation endpoints.
  evidenceByResult: Record<number, unknown> = {};
  evaluationByResult: Record<number, unknown> = {};
  evidenceLoading: Record<number, boolean> = {};
  evidenceRecovering: Record<number, boolean> = {};
  evaluationLoading: Record<number, boolean> = {};
  evidenceError: Record<number, string> = {};
  evaluationError: Record<number, string> = {};
  evidenceVisible: Record<number, boolean> = {};
  evaluationVisible: Record<number, boolean> = {};
  showRetests: Record<number, boolean> = {};
constructor(
    private readonly aiResultService: AIResultService,
    private readonly organizationContextService: OrganizationContextService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadResults();
  }

  /** Returns the evidence score for a specific original or retested AI result. */
  getEvidenceScoreLabel(item: AIResult): string {
    const value = this.evidenceByResult[item.id];
    if (!value || typeof value !== 'object') return 'Not run';
    const data = value as Record<string, unknown>;
    const score = data['overall_evidence_score'] ?? data['evidence_score'] ?? data['score'];
    return score === null || score === undefined ? 'Score unavailable' : String(score);
  }

  /** Returns the evaluation score for a specific original or retested AI result. */
  getEvaluationScoreLabel(item: AIResult): string {
    const value = this.evaluationByResult[item.id];
    if (!value || typeof value !== 'object') return 'Not run';
    const data = value as Record<string, unknown>;
    const evaluation = data['evaluation'] && typeof data['evaluation'] === 'object'
      ? data['evaluation'] as Record<string, unknown>
      : data;
    const score = evaluation['overall_score'] ?? evaluation['overall_evaluation_score'] ?? evaluation['score'];
    return score === null || score === undefined ? 'Score unavailable' : String(score);
  }

  // --------------------------------------------------
  // Load AI Results
  // --------------------------------------------------

  loadResults(): void {
    if (this.loading) {
      return;
    }

    this.loading = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.evidenceByResult = {};
    this.evaluationByResult = {};
    this.evidenceVisible = {};
    this.evaluationVisible = {};

    this.cdr.markForCheck();

    this.aiResultService.getResults()
      .pipe(
        take(1),
        finalize(() => {
          this.loading = false;

          console.log('[AI Results] Loading finished:', {
            loading: this.loading,
            totalResults: this.results.length,
            completedResults: this.completedResults,
            evaluatedResults: this.evaluatedResults,
            evidenceAnalyzedResults: this.evidenceAnalyzedResults
          });

          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (response: AIResult[]) => {
          const organizationId =
            this.organizationContextService.getCurrentOrganizationId();

          // Fail closed: Admin Portal only displays records explicitly tied
          // to the currently authenticated user's organization.
          this.results = organizationId === null
            ? []
            : (Array.isArray(response) ? response : []).filter(
                item => this.getResultOrganizationId(item) === organizationId
              );

          // Evidence and evaluation are session-only results. Never hydrate
          // previously saved analysis payloads from AIResult.metadata.
          this.evidenceByResult = {};
          this.evaluationByResult = {};
          this.evidenceVisible = {};
          this.evaluationVisible = {};
          this.evidenceError = {};
          this.evaluationError = {};

          if (organizationId === null) {
            this.errorMessage =
              'Unable to identify your organization. Please sign out and sign in again.';
          }

          console.log('[AI Results] Organization-scoped records:', {
            organizationId,
            receivedRecords: Array.isArray(response) ? response.length : 0,
            displayedRecords: this.results.length
          });

          console.log('[AI Results] Component state updated:', {
            totalResults: this.results.length,
            results: this.results,
            completedResults: this.completedResults
          });

          this.cdr.markForCheck();
        },

        error: (error: HttpErrorResponse | Error) => {
          console.error(
            '[AI Results] Failed to load results:',
            error
          );

          this.results = [];
          this.evidenceByResult = {};
          this.evaluationByResult = {};

          if (error instanceof HttpErrorResponse) {
            if (error.status === 0) {
              this.errorMessage =
                'Cannot connect to the backend. Check that Django is running and the API URL is correct.';
            } else if (error.status === 401) {
              this.errorMessage =
                'Your session has expired. Please log in again.';
            } else if (error.status === 403) {
              this.errorMessage =
                'You do not have permission to view AI results.';
            } else {
              this.errorMessage =
                error.error?.Error ||
                error.error?.detail ||
                error.error?.message ||
                `Unable to load AI results (HTTP ${error.status}).`;
            }
          } else {
            this.errorMessage =
              error.message ||
              'Unable to load AI results. Please try again.';
          }

          this.cdr.markForCheck();
        }
      });
  }

  // --------------------------------------------------
  // Backend Evidence Analysis and Evaluation
  // --------------------------------------------------

  analyzeEvidence(item: AIResult): void {
    this.loadEvidence(item, true);
  }

  /**
   * Runs evidence analysis through the existing endpoint.
   * If the long-running request times out or its connection is interrupted,
   * make one non-refresh request to retrieve the result already persisted by
   * the backend. No backend endpoint or processing behavior is changed.
   */
  private loadEvidence(item: AIResult, clearPrevious: boolean): void {
    if (this.evidenceLoading[item.id]) return;

    this.evidenceLoading[item.id] = true;
    this.evidenceRecovering[item.id] = false;
    this.evidenceError[item.id] = '';
    if (clearPrevious) {
      delete this.evidenceByResult[item.id];
    }
    this.evidenceVisible[item.id] = true;
    this.cdr.markForCheck();

    this.aiResultService.getEvidence(item.id, true).pipe(
      switchMap(response => of({ response, recovered: false })),
      take(1),
      // The original request can fail after the server has saved its result.
      // Wait briefly, then ask the existing endpoint for its saved response.
      catchError(primaryError => {
        this.evidenceRecovering[item.id] = true;
        this.cdr.markForCheck();
        return timer(1500).pipe(
          switchMap(() => this.aiResultService.getEvidence(item.id, false)),
          take(1),
          switchMap(response => this.isEvidenceResponse(response)
            ? of({ response, recovered: true })
            : throwError(() => ({ primaryError, recoveryError: 'No persisted evidence payload was returned.' }))
          ),
          catchError(recoveryError => throwError(() => ({ primaryError, recoveryError })))
        );
      }),
      finalize(() => {
        this.evidenceLoading[item.id] = false;
        this.evidenceRecovering[item.id] = false;
        this.cdr.markForCheck();
      })
    ).subscribe({
      next: result => {
        // Normal responses are wrapped below for consistent handling.
        const recovered = result.recovered;
        const payload = result.response;

        if (this.isEvidenceResponse(payload)) {
          this.evidenceByResult[item.id] = payload;
          this.evidenceError[item.id] = recovered
            ? 'The original connection was interrupted, but the saved evidence score was recovered successfully.'
            : '';
        } else {
          this.evidenceError[item.id] = 'The evidence response was received, but it does not contain a recognizable evidence result.';
        }
        this.cdr.markForCheck();
      },
      error: error => {
        console.error('[AI Results] Evidence request and recovery failed:', error);
        this.evidenceError[item.id] = this.getEvidenceRecoveryError(error);
        this.cdr.markForCheck();
      }
    });
  }

  private isEvidenceResponse(value: unknown): boolean {
    if (!value || typeof value !== 'object') return false;
    const data = value as Record<string, unknown>;
    return (
      'overall_evidence_score' in data ||
      'evidence_score' in data ||
      'evidence_assessment' in data
    );
  }

  private getEvidenceRecoveryError(error: unknown): string {
    const wrapped = error && typeof error === 'object'
      ? error as Record<string, unknown>
      : {};
    const primary = wrapped['primaryError'] as Record<string, unknown> | undefined;
    const original = primary?.['originalError'] as Record<string, unknown> | undefined;
    const status = Number(original?.['status'] ?? primary?.['status'] ?? 0);

    if (status === 401) return 'Your session has expired. Please log in again.';
    if (status === 403) return 'Evidence analysis is not permitted for this account or AI is disabled.';
    if (status === 404) return 'The requested AI result was not found.';
    if (status === 400) return 'This AI result does not contain valid data for evidence analysis.';

    return 'The evidence request was interrupted and no saved evidence result could be retrieved. The backend may still have completed processing; please retry in a moment.';
  }

  evaluateAIResult(item: AIResult): void {
    if (this.evaluationLoading[item.id]) return;
    this.evaluationLoading[item.id] = true;
    this.evaluationError[item.id] = '';
    delete this.evaluationByResult[item.id];
    this.evaluationVisible[item.id] = true;
    this.cdr.markForCheck();

    // Ask the existing endpoint to refresh instead of showing a cached response.
    this.aiResultService.evaluateResult(item.id, true).pipe(
      take(1),
      finalize(() => {
        this.evaluationLoading[item.id] = false;
        this.cdr.markForCheck();
      })
    ).subscribe({
      next: response => {
        this.evaluationByResult[item.id] = response;
        this.cdr.markForCheck();
      },
      error: (error: HttpErrorResponse) => {
        this.evaluationError[item.id] = this.getApiErrorMessage(
          error,
          error.status === 403
            ? 'Evaluation is not permitted for this account or AI is disabled.'
            : error.status === 400
              ? 'Only completed AI results with valid result data can be evaluated.'
              : 'AI evaluation failed. Please try again.'
        );
        console.error('[AI Results] AI evaluation failed:', error);
        this.cdr.markForCheck();
      }
    });
  }

  rerunEvidence(item: AIResult): void {
    this.loadEvidence(item, true);
  }

  rerunEvaluation(item: AIResult): void {
    if (this.evaluationLoading[item.id]) return;
    this.evaluationLoading[item.id] = true;
    this.evaluationError[item.id] = '';
    this.evaluationVisible[item.id] = true;
    this.aiResultService.evaluateResult(item.id, true).pipe(
      take(1),
      finalize(() => {
        this.evaluationLoading[item.id] = false;
        this.cdr.markForCheck();
      })
    ).subscribe({
      next: response => {
        this.evaluationByResult[item.id] = response;
        this.cdr.markForCheck();
      },
      error: (error: HttpErrorResponse) => {
        this.evaluationError[item.id] = this.getApiErrorMessage(error, 'Unable to refresh AI evaluation.');
        this.cdr.markForCheck();
      }
    });
  }

  toggleEvidence(item: AIResult): void {
    this.evidenceVisible[item.id] = !this.evidenceVisible[item.id];
    this.cdr.markForCheck();
  }

  toggleEvaluation(item: AIResult): void {
    this.evaluationVisible[item.id] = !this.evaluationVisible[item.id];
    this.cdr.markForCheck();
  }

  formatApiResponse(value: unknown): string {
    return JSON.stringify(value, null, 2);
  }


  // --------------------------------------------------
  // Dashboard Metrics
  // --------------------------------------------------

  get totalResults(): number {
    return this.results.length;
  }

  get completedResults(): number {
    return this.results.filter(
      item =>
        this.normalizeStatus(item.processing_status) ===
        'COMPLETED'
    ).length;
  }

  get pendingReviews(): number {
    return this.results.filter(item => {
      const status = this.normalizeStatus(item.review_status);

      return [
        'PENDING',
        'REVIEW_PENDING',
        'PENDING_REVIEW',
        'AWAITING_REVIEW'
      ].includes(status);
    }).length;
  }

  get evaluatedResults(): number {
    return this.results.filter(item =>
      Object.prototype.hasOwnProperty.call(this.evaluationByResult, item.id)
    ).length;
  }

  get evidenceAnalyzedResults(): number {
    return this.results.filter(item =>
      Object.prototype.hasOwnProperty.call(this.evidenceByResult, item.id)
    ).length;
  }

  get awaitingAnalysis(): number {
    return this.results.filter(item =>
      this.normalizeStatus(item.processing_status) === 'COMPLETED' &&
      (!Object.prototype.hasOwnProperty.call(this.evaluationByResult, item.id) ||
       !Object.prototype.hasOwnProperty.call(this.evidenceByResult, item.id))
    ).length;
  }

  get completionRate(): number | null {
    if (this.totalResults === 0) {
      return null;
    }

    return Math.round(
      (this.completedResults / this.totalResults) * 100
    );
  }

  // --------------------------------------------------
  // Original and Retested AI Result Comparison
  // --------------------------------------------------

  isOriginalResult(item: AIResult): boolean {
    return !item.is_retested && item.original_ai_result_id == null;
  }

  getRetests(original: AIResult): AIResult[] {
    return this.results
      .filter(item =>
        item.is_retested === true &&
        Number(item.original_ai_result_id) === Number(original.id)
      )
      .sort((a, b) => {
        const dateDifference =
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return dateDifference || a.id - b.id;
      });
  }

  getRetestLabel(item: AIResult): string {
    if (!item.is_retested || item.original_ai_result_id == null) {
      return 'Original Test';
    }

    const original = this.results.find(
      result => result.id === Number(item.original_ai_result_id)
    );

    if (!original) {
      return 'Retested Result';
    }

    const index = this.getRetests(original).findIndex(
      result => result.id === item.id
    );

    return index >= 0 ? `Retest #${index + 1}` : 'Retested Result';
  }

  getComparisonRows(original: AIResult, retest: AIResult): Array<{
    label: string;
    original: string;
    retested: string;
    changed: boolean;
  }> {
    const originalData = this.getStructuredResult(original);
    const retestData = this.getStructuredResult(retest);

    const rows = [
      {
        label: 'Summary',
        original: originalData.summary || this.getResultSummary(original),
        retested: retestData.summary || this.getResultSummary(retest)
      },
      {
        label: 'Suggested team',
        original: originalData.suggested_team || 'Not suggested',
        retested: retestData.suggested_team || 'Not suggested'
      },
      {
        label: 'Suggested tags',
        original: originalData.suggested_tags.join(', ') || 'None',
        retested: retestData.suggested_tags.join(', ') || 'None'
      },
      {
        label: 'Knowledge base suggestions',
        original: originalData.knowledge_base_suggestions.join('; ') || 'None',
        retested: retestData.knowledge_base_suggestions.join('; ') || 'None'
      },
      {
        label: 'Processing status',
        original: this.formatStatus(original.processing_status),
        retested: this.formatStatus(retest.processing_status)
      },
      {
        label: 'AI model',
        original: `${this.formatProvider(original.provider)}${original.model_name ? ' · ' + original.model_name : ''}`,
        retested: `${this.formatProvider(retest.provider)}${retest.model_name ? ' · ' + retest.model_name : ''}`
      }
    ];

    return rows.map(row => ({
      ...row,
      changed: row.original.trim() !== row.retested.trim()
    }));
  }

  getAnalysisComparisonRows(original: AIResult, retest: AIResult): Array<{
    label: string;
    original: string;
    retested: string;
    changed: boolean;
  }> {
    const evidenceSummary = (value: unknown): string => {
      if (!value || typeof value !== 'object') return 'Not analyzed';
      const data = value as Record<string, unknown>;
      const score = data['overall_evidence_score'];
      return score === null || score === undefined
        ? 'Evidence analysis saved'
        : `Overall evidence score: ${String(score)}`;
    };
    const evaluationSummary = (value: unknown): string => {
      if (!value || typeof value !== 'object') return 'Not evaluated';
      const data = value as Record<string, unknown>;
      const evaluation = data['evaluation'] && typeof data['evaluation'] === 'object'
        ? data['evaluation'] as Record<string, unknown>
        : data;
      const score = evaluation['overall_score'] ?? evaluation['overall_evaluation_score'] ?? evaluation['score'];
      return score === null || score === undefined
        ? 'Evaluation saved'
        : `Overall evaluation score: ${String(score)}`;
    };
    const originalEvidence = this.evidenceByResult[original.id];
    const retestEvidence = this.evidenceByResult[retest.id];
    const originalEvaluation = this.evaluationByResult[original.id];
    const retestEvaluation = this.evaluationByResult[retest.id];
    const rows = [
      {
        label: 'Evidence analysis',
        original: evidenceSummary(originalEvidence),
        retested: evidenceSummary(retestEvidence)
      },
      {
        label: 'AI evaluation',
        original: evaluationSummary(originalEvaluation),
        retested: evaluationSummary(retestEvaluation)
      }
    ];
    return rows.map(row => ({
      ...row,
      changed: row.original !== row.retested
    }));
  }

  private getResultOrganizationId(item: AIResult): string | null {
    const record = item as AIResult & Record<string, unknown>;
    const raw =
      record['organization_id'] ??
      record['organization'] ??
      record['tenant_id'] ??
      record['tenantId'];

    if (raw === null || raw === undefined || raw === '') {
      return null;
    }

    if (typeof raw === 'object') {
      const organization = raw as Record<string, unknown>;
      const id =
        organization['id'] ??
        organization['pk'] ??
        organization['organization_id'] ??
        organization['organizationId'];
      return id === null || id === undefined ? null : String(id).trim();
    }

    return String(raw).trim();
  }

  // Display every original AI result, regardless of processing status.
  // Failed, pending, processing and completed records must remain visible.
  // Retested records are shown separately under their original result.
  getDisplayableOriginalResults(): AIResult[] {
    return this.results
      .filter(item =>
        !item.is_retested &&
        item.original_ai_result_id == null
      )
      .sort((a, b) => b.id - a.id);
  }

  isSuccessfulAIResult(item: AIResult): boolean {
    const status = this.normalizeStatus(item.processing_status);
    if (status !== 'COMPLETED' || item.result === null || item.result === undefined) return false;
    if (typeof item.result === 'string') return item.result.trim().length > 0;
    if (typeof item.result === 'object') return Object.keys(item.result as Record<string, unknown>).length > 0;
    return true;
  }

  getCompletedRetests(original: AIResult): AIResult[] {
    return this.results.filter(item =>
      item.is_retested === true &&
      Number(item.original_ai_result_id) === Number(original.id) &&
      this.isSuccessfulAIResult(item)
    ).sort((a, b) => a.id - b.id);
  }

  toggleRetests(item: AIResult): void {
    this.showRetests[item.id] = !this.showRetests[item.id];
    this.cdr.markForCheck();
  }

  // --------------------------------------------------
  // Result Type
  // --------------------------------------------------

  getResultType(item: AIResult): string {
    const result = this.parseResult(item.result);
    const metadata = item.metadata ?? {};

    const explicitType =
      metadata['result_type'] ??
      metadata['type'] ??
      result['result_type'] ??
      result['type'];

    if (
      typeof explicitType === 'string' &&
      explicitType.trim()
    ) {
      return this.formatStatus(explicitType);
    }

    const structured = this.getStructuredResult(item);

    if (structured.knowledge_base_suggestions.length > 0) {
      return 'KB Generation';
    }

    if (
      structured.suggested_team ||
      structured.suggested_tags.length > 0
    ) {
      return 'Routing';
    }

    if (structured.summary) {
      return 'Summary';
    }

    return 'AI Analysis';
  }

  // --------------------------------------------------
  // Structured AI Result Data
  // --------------------------------------------------

  getStructuredResult(item: AIResult): StructuredAIResult {
    const result = this.parseResult(item.result);

    const rawTags = result['suggested_tags'];
    const rawTeam = result['suggested_team'];
    const rawSuggestions = result['knowledge_base_suggestions'];
    const rawSummary = result['summary'];

    return {
      summary:
        typeof rawSummary === 'string'
          ? rawSummary.trim()
          : '',

      suggested_tags: Array.isArray(rawTags)
        ? rawTags.filter(
            (value): value is string =>
              typeof value === 'string'
          )
        : [],

      suggested_team:
        typeof rawTeam === 'string' && rawTeam.trim()
          ? rawTeam.trim()
          : null,

      knowledge_base_suggestions:
        Array.isArray(rawSuggestions)
          ? rawSuggestions.filter(
              (value): value is string =>
                typeof value === 'string'
            )
          : []
    };
  }

  hasStructuredResult(item: AIResult): boolean {
    const result = this.getStructuredResult(item);

    return Boolean(
      result.summary ||
      result.suggested_tags.length > 0 ||
      result.suggested_team ||
      result.knowledge_base_suggestions.length > 0
    );
  }

  // --------------------------------------------------
  // Result Summary
  // --------------------------------------------------

  getResultSummary(item: AIResult): string {
    const result = this.parseResult(item.result);

    if (
      typeof result['summary'] === 'string' &&
      result['summary'].trim()
    ) {
      return result['summary'].trim();
    }

    if (
      typeof item.result === 'string' &&
      item.result.trim()
    ) {
      return item.result.trim();
    }

    const alternativeKeys = [
      'suggestion',
      'analysis',
      'description',
      'text',
      'recommendation',
      'generated_text'
    ];

    for (const key of alternativeKeys) {
      const value = result[key];

      if (
        typeof value === 'string' &&
        value.trim()
      ) {
        return value.trim();
      }
    }

    const status = this.normalizeStatus(
      item.processing_status
    );

    if (status === 'FAILED') {
      return item.error_message ||
        'AI processing failed.';
    }

    if (
      status === 'PENDING' ||
      status === 'PROCESSING'
    ) {
      return 'AI analysis is still processing.';
    }

    if (
      item.result !== null &&
      item.result !== undefined
    ) {
      return JSON.stringify(item.result, null, 2);
    }

    return 'No generated analysis is available for this result.';
  }

  // --------------------------------------------------
  // Ticket Navigation
  // --------------------------------------------------

  getTicketLabel(item: AIResult): string {
    if (
      item.ticket_id !== null &&
      item.ticket_id !== undefined &&
      String(item.ticket_id).trim()
    ) {
      return String(item.ticket_id);
    }

    return `Ticket #${item.ticket}`;
  }

  getTicketRouteId(item: AIResult): number | string {
    // Use the actual ticket primary key for navigation.
    return item.ticket;
  }

  // --------------------------------------------------
  // Provider and Status Formatting
  // --------------------------------------------------

  formatProvider(provider: string | null): string {
    if (!provider) {
      return 'AI model';
    }

    switch (provider.toUpperCase()) {
      case 'OPENAI':
        return 'OpenAI';

      case 'OLLAMA':
        return 'Ollama';

      default:
        return provider;
    }
  }

  formatStatus(
    status: string | null | undefined
  ): string {
    if (!status) {
      return 'Unknown';
    }

    return status
      .replace(/[_-]+/g, ' ')
      .trim()
      .toLowerCase()
      .replace(/\b\w/g, character =>
        character.toUpperCase()
      );
  }

  getStatusClass(
    status: string | null | undefined
  ): string {
    if (!status) {
      return 'unknown';
    }

    const normalized = this.normalizeStatus(status);

    switch (normalized) {
      case 'COMPLETED':
      case 'APPROVED':
      case 'SUCCESS':
        return 'completed';

      case 'FAILED':
      case 'REJECTED':
      case 'ERROR':
        return 'failed';

      case 'PENDING':
      case 'REVIEW_PENDING':
      case 'PENDING_REVIEW':
      case 'AWAITING_REVIEW':
        return 'review-pending';

      case 'PROCESSING':
      case 'IN_PROGRESS':
        return 'processing';

      default:
        return 'unknown';
    }
  }

  // --------------------------------------------------
  // Stable List Rendering
  // --------------------------------------------------

  trackByResultId(
    _index: number,
    item: AIResult
  ): number {
    return item.id;
  }


  // --------------------------------------------------
  // AI Result Feedback
  // --------------------------------------------------

  submitFeedback(item: AIResult, isHelpful: boolean): void {
    if (this.feedbackSubmitting[item.id] || this.feedbackSubmitted[item.id]) {
      return;
    }

    if (this.normalizeStatus(item.processing_status) !== 'COMPLETED') {
      void Swal.fire({
        icon: 'info',
        title: 'Feedback unavailable',
        text: 'Feedback can only be submitted for completed AI results.',
        confirmButtonColor: '#6557e8'
      });
      return;
    }

    this.feedbackSubmitting[item.id] = true;
    this.cdr.markForCheck();

    this.aiResultService.submitFeedback(item.id, isHelpful).pipe(
      take(1),
      finalize(() => {
        this.feedbackSubmitting[item.id] = false;
        this.cdr.markForCheck();
      })
    ).subscribe({
      next: () => {
        this.feedbackSubmitted[item.id] = true;
        this.feedbackChoice[item.id] = isHelpful;
        this.cdr.markForCheck();
        void Swal.fire({
          icon: 'success',
          title: 'Feedback submitted',
          text: 'Thank you for helping us improve AI results!',
          confirmButtonColor: '#6557e8'
        });
      },
      error: (error: HttpErrorResponse) => {
        const message = error.error?.Error || error.error?.detail || error.error?.message ||
          (error.status === 409 ? 'Feedback has already been submitted for this AI result.' :
          error.status === 403 ? 'You do not have permission to submit feedback for this result.' :
          error.status === 400 ? 'Feedback can only be submitted for completed AI results.' :
          'Unable to submit feedback. Please try again.');
        if (error.status === 409) {
          this.feedbackSubmitted[item.id] = true;
        }
        this.cdr.markForCheck();
        void Swal.fire({
          icon: error.status === 403 ? 'warning' : 'error',
          title: error.status === 409 ? 'Feedback already submitted' : 'Feedback submission failed',
          text: message,
          confirmButtonColor: '#6557e8'
        });
      }
    });
  }

  // --------------------------------------------------
  // Request AI Retest
  // --------------------------------------------------

  async retestResult(item: AIResult): Promise<void> {
    const status = this.normalizeStatus(item.processing_status);

    if (
      this.loading ||
      item.is_retested ||
      item.original_ai_result_id != null ||
      !['COMPLETED', 'FAILED'].includes(status)
    ) {
      return;
    }

    const confirmation = await Swal.fire({
      icon: 'question',
      title: 'Request AI retest?',
      text: `Request an AI retest for ${this.getTicketLabel(item)}?`,
      showCancelButton: true,
      confirmButtonText: 'Yes, retest',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#6557e8',
      cancelButtonColor: '#64748b',
      reverseButtons: true
    });

    if (!confirmation.isConfirmed) {
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';

    this.aiResultService.retestResult(item.id)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.successMessage =
            `Retest request submitted for ${this.getTicketLabel(item)}.`;

          this.cdr.markForCheck();

          void Swal.fire({
            icon: 'success',
            title: 'Retest requested',
            text: this.successMessage,
            confirmButtonColor: '#6557e8'
          });

          this.loadResults();
        },

        error: (error: HttpErrorResponse) => {
          console.error('[AI Results] Retest error:', error);

          this.errorMessage =
            error.error?.Error ||
            error.error?.detail ||
            error.error?.message ||
            error.message ||
            'Unable to submit the retest request.';

          this.cdr.markForCheck();

          void Swal.fire({
            icon: 'error',
            title: 'Retest failed',
            text: this.errorMessage,
            confirmButtonColor: '#6557e8'
          });
        }
      });
  }

  // --------------------------------------------------
  // Private Helpers
  // --------------------------------------------------

  /** Extract useful backend error text from common Django/DRF response shapes. */
  private getApiErrorMessage(error: HttpErrorResponse, fallback: string): string {
    const payload: unknown = error.error;

    if (typeof payload === 'string' && payload.trim()) {
      return payload.trim();
    }

    if (payload && typeof payload === 'object') {
      const body = payload as Record<string, unknown>;
      const keys = ['Error', 'error', 'detail', 'message', 'non_field_errors'];

      for (const key of keys) {
        const value = body[key];
        if (typeof value === 'string' && value.trim()) {
          return value.trim();
        }
        if (Array.isArray(value)) {
          const messages = value.filter((entry): entry is string =>
            typeof entry === 'string' && Boolean(entry.trim())
          );
          if (messages.length) return messages.join(' ');
        }
        if (value && typeof value === 'object') {
          const nested = value as Record<string, unknown>;
          const nestedMessage = nested['message'] ?? nested['detail'] ?? nested['Error'] ?? nested['error'];
          if (typeof nestedMessage === 'string' && nestedMessage.trim()) {
            return nestedMessage.trim();
          }
        }
      }
    }

    if (error.status === 0) {
      return 'Cannot connect to the backend. Check that Django is running and the API URL is correct.';
    }

    return fallback;
  }

  normalizeStatus(
    status: string | null | undefined
  ): string {
    return (status || '')
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_');
  }

  /**
   * Handles an object response or a JSON string response.
   */
  private parseResult(
    value: unknown
  ): Record<string, unknown> {
    if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value)
    ) {
      return value as Record<string, unknown>;
    }

    if (
      typeof value === 'string' &&
      value.trim()
    ) {
      try {
        const parsed: unknown = JSON.parse(value);

        if (
          parsed !== null &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed)
        ) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // Plain text is handled by getResultSummary().
      }
    }

    return {};
  }
}
