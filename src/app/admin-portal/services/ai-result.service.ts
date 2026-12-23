
import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';

import {
  Observable,
  catchError,
  map,
  tap,
  timeout,
  throwError
} from 'rxjs';

import { environment } from '../../../environments/environment';

/* =========================================================
   AI RESULT INTERFACE
========================================================= */

export interface AIResult {
  id: number;

  organization?: number | string | Record<string, unknown> | null;
  organization_id?: number | string | null;

  ticket: number | string;
  ticket_id?: string;

  generated_for?: number;
  generated_for_id?: number;

  provider: string | null;
  model_name: string | null;

  processing_status: string;
  review_status: string;

  result: unknown;

  metadata?: Record<string, unknown> | null;

  error_message?: string | null;

  is_retested?: boolean;

  original_ai_result?: number | null;
  original_ai_result_id?: number | null;

  retest_count?: number;

  created_at: string;
  updated_at?: string;
}

/* =========================================================
   API RESPONSE INTERFACE
========================================================= */

export interface AIResultListResponse {
  results?: AIResult[];
  data?: AIResult[];
  items?: AIResult[];

  count?: number;
  next?: string | null;
  previous?: string | null;
}

/* =========================================================
   SERVICE
========================================================= */

@Injectable({
  providedIn: 'root'
})
export class AIResultService {

  private readonly baseUrl =
    `${environment.apiUrl.replace(/\/+$/, '')}/ai/ai-results/`;

  constructor(
    private readonly http: HttpClient
  ) {}

  /* =========================================================
     GET ALL AI RESULTS
     GET /api/v1/ai/ai-results/
  ========================================================= */

  getResults(): Observable<AIResult[]> {

    console.log(
      '[AI Results] Request URL:',
      this.baseUrl
    );

    return this.http.get<unknown>(
      this.baseUrl
    ).pipe(

      timeout(30000),

      tap(response => {
        console.log(
          '[AI Results] Raw API response:',
          response
        );
      }),

      map(response => {

        if (Array.isArray(response)) {
          return response as AIResult[];
        }

        if (
          response !== null &&
          typeof response === 'object'
        ) {

          const data =
            response as AIResultListResponse;

          if (Array.isArray(data.results)) {
            return data.results;
          }

          if (Array.isArray(data.data)) {
            return data.data;
          }

          if (Array.isArray(data.items)) {
            return data.items;
          }
        }

        throw new Error(
          'Unexpected API response: AI results array was not found.'
        );
      }),

      tap(results => {
        console.log(
          '[AI Results] Parsed records:',
          results.length
        );
      }),

      catchError(error =>
        this.handleError(
          error,
          'Unable to load AI results.'
        )
      )
    );
  }

  /* =========================================================
     GET SINGLE AI RESULT
     GET /api/v1/ai/ai-results/<id>/
  ========================================================= */

  getResult(id: number): Observable<AIResult> {

    return this.http.get<AIResult>(
      `${this.baseUrl}${id}/`
    ).pipe(

      timeout(30000),

      catchError(error =>
        this.handleError(
          error,
          'Unable to load the AI result.'
        )
      )
    );
  }

  /* =========================================================
     GET AI EVIDENCE
     GET /api/v1/ai/ai-results/<id>/evidence/
  ========================================================= */

  getEvidence(id: number, refresh = false): Observable<unknown> {

    console.log(
      '[AI Results] Loading evidence for result:',
      id
    );

    return this.http.get<unknown>(
      `${this.baseUrl}${id}/evidence/${refresh ? '?refresh=true' : ''}`
    ).pipe(

      // Evidence assessment can take longer than a normal API request.
      // If the connection still fails, the component checks the persisted result.
      timeout(180000),

      tap(response => {
        console.log(
          '[AI Results] Evidence response:',
          response
        );
      }),

      catchError(error =>
        this.handleError(
          error,
          'Unable to load AI evidence.'
        )
      )
    );
  }

  /* =========================================================
     EVALUATE AI RESULT
     GET /api/v1/ai/ai-results/<id>/evaluation/

     Ollama evaluation can take more than one minute.
     Allow up to 3 minutes before timing out.
  ========================================================= */

  evaluateResult(id: number, refresh = false): Observable<unknown> {

    console.log(
      '[AI Results] Starting evaluation for result:',
      id
    );

    return this.http.get<unknown>(
      `${this.baseUrl}${id}/evaluation/${refresh ? '?refresh=true' : ''}`
    ).pipe(

      timeout(180000),

      tap(response => {
        console.log(
          '[AI Results] Evaluation response:',
          response
        );
      }),

      catchError(error =>
        this.handleError(
          error,
          'Unable to perform AI evaluation.'
        )
      )
    );
  }

  /* =========================================================
     COMPATIBILITY METHOD
     Used by existing confidence calculation components.
  ========================================================= */

  getConfidence(id: number): Observable<unknown> {

    return this.getEvidence(id);
  }

  /* =========================================================
     SUBMIT AI FEEDBACK
     POST /api/v1/ai/ai-results/<id>/feedback/
  ========================================================= */

  submitFeedback(
    id: number,
    isHelpful: boolean
  ): Observable<unknown> {

    return this.http.post<unknown>(
      `${this.baseUrl}${id}/feedback/`,
      {
        is_helpful: isHelpful
      }
    ).pipe(

      timeout(30000),

      tap(response => {
        console.log(
          '[AI Results] Feedback submitted:',
          response
        );
      }),

      catchError(error =>
        this.handleError(
          error,
          'Unable to submit AI feedback.'
        )
      )
    );
  }

  /* =========================================================
     RETEST AI RESULT
     POST /api/v1/ai/ai-results/<id>/retest/
  ========================================================= */

  retestResult(id: number): Observable<unknown> {

    console.log(
      '[AI Results] Requesting retest for result:',
      id
    );

    return this.http.post<unknown>(
      `${this.baseUrl}${id}/retest/`,
      {}
    ).pipe(

      timeout(30000),

      tap(response => {
        console.log(
          '[AI Results] Retest response:',
          response
        );
      }),

      catchError(error =>
        this.handleError(
          error,
          'Unable to request AI retest.'
        )
      )
    );
  }

  /* =========================================================
     COMMON ERROR HANDLER
  ========================================================= */

  private handleError(
    error: unknown,
    fallbackMessage: string
  ): Observable<never> {

    let message = fallbackMessage;

    if (error instanceof HttpErrorResponse) {

      console.error(
        '[AI Results] HTTP error:',
        error.status,
        error.error
      );

      const responseBody = error.error;

      if (
        responseBody &&
        typeof responseBody === 'object'
      ) {

        const body =
          responseBody as Record<string, unknown>;

        const backendMessage =
          body['detail'] ??
          body['Error'] ??
          body['error'] ??
          body['message'];

        if (typeof backendMessage === 'string') {
          message = backendMessage;
        }

      } else if (
        typeof responseBody === 'string' &&
        responseBody.trim()
      ) {

        message = responseBody;
      }

      if (error.status === 0) {
        message =
          'Unable to connect to the SmartOps server.';
      }

      if (error.status === 401) {
        message =
          'Your session has expired. Please log in again.';
      }

      if (error.status === 403) {
        message =
          'You do not have permission to access this AI result.';
      }

      if (error.status === 404) {
        message =
          'The requested AI result was not found.';
      }

      if (error.status === 500) {
        message =
          'AI evaluation failed on the server. Please check the backend logs.';
      }

    } else if (
      error instanceof Error
    ) {

      console.error(
        '[AI Results] Error:',
        error.message
      );

      if (error.name === 'TimeoutError') {
        message =
          'The AI request took too long. Please try again later.';
      } else {
        message = error.message || fallbackMessage;
      }

    } else {

      console.error(
        '[AI Results] Unknown error:',
        error
      );
    }

    if (error instanceof HttpErrorResponse) {
      const originalBody = error.error;
      const body = originalBody && typeof originalBody === 'object' && !Array.isArray(originalBody)
        ? { ...originalBody, message: (originalBody as Record<string, unknown>)['message'] || message }
        : { message, detail: message, original: originalBody };
      return throwError(() => new HttpErrorResponse({
        error: body,
        headers: error.headers,
        status: error.status,
        statusText: error.statusText,
        url: error.url || undefined
      }));
    }

    return throwError(() => new Error(message));
  }
}
