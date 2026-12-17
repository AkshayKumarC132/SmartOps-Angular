
import { Injectable } from '@angular/core';
import { environment } from '../environments/environment';
import Swal from 'sweetalert2';

@Injectable({
  providedIn: 'root'
})
export class SessionWebsocketService {
  private socket: WebSocket | null = null;

  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private revocationTimer: ReturnType<typeof setTimeout> | null = null;
  private revocationRetryAttempt = 0;

  // A short interruption of either WebSocket must not immediately log out.
  // Reconnect session monitoring first; log out only if it stays unavailable.
  private sessionReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionReconnectAttempts = 0;
  private readonly sessionReconnectMaxDelayMs = 5000;

  private intentionallyStopped = false;
  private handlingDisconnect = false;
  private connecting = false;
  private flushingRevocations = false;
  private pageLeaving = false;

  private readonly heartbeatInterval = 15000;

  // HTTP health monitoring distinguishes Django/network outages from Redis-only
  // WebSocket interruptions. The endpoint does not use Redis or require a token.
  private healthCheckTimer: ReturnType<typeof setInterval> | null = null;
  private healthCheckInProgress = false;
  private outagePopupVisible = false;
  private readonly healthCheckIntervalMs = 5000;


  // Retry pending revocation with bounded exponential backoff:
  // 5s, 10s, 20s, 40s, then at most every 60s.
  private readonly revocationRetryBaseDelay = 5000;
  private readonly revocationRetryMaxDelay = 60000;

  private readonly pendingRevocationKey =
    'smartops_pending_session_revocation';

  private readonly pageReloadKey =
    'smartops_ws_page_reload';

  constructor() {
    if (typeof window === 'undefined') {
      return;
    }

    // Browser refresh/navigation must NOT trigger logout.
    window.addEventListener('pagehide', () => {
      this.pageLeaving = true;

      try {
        sessionStorage.setItem(this.pageReloadKey, 'true');
      } catch {
        // Ignore storage errors.
      }

      // Stop the WebSocket without initiating session revocation.
      this.stopSocket(true);
    });

    // Resume monitoring when a page is restored from BFCache.
    window.addEventListener('pageshow', () => {
      this.pageLeaving = false;

      const token = localStorage.getItem('access_token');

      if (token && !this.handlingDisconnect) {
        this.intentionallyStopped = false;
        this.connect();
      }
    });

    // Start monitoring after successful authentication.
    window.addEventListener(
      'smartops-session-authenticated',
      () => {
        this.pageLeaving = false;
        this.handlingDisconnect = false;
        this.intentionallyStopped = false;

        this.stopHealthMonitoring();
        this.connect();
      }
    );

    // Retry pending backend revocation when network returns.
    window.addEventListener('online', () => {
      this.clearRevocationRetry();
      void this.flushPendingRevocation();

      const token = localStorage.getItem('access_token');

      if (token && !this.handlingDisconnect) {
        this.stopHealthMonitoring();
        this.connect();
      }
    });

    window.addEventListener('offline', () => {
      if (localStorage.getItem('access_token') && !this.handlingDisconnect) {
        this.showBackendUnavailablePopup();
        this.startHealthMonitoring();
      }
    });

    // Process a pending revocation from an earlier server failure.
    // Further retries are scheduled only while a revocation remains pending.
    // Restore monitoring after browser refresh.
    const token = localStorage.getItem('access_token');

    if (token) {
      try {
        sessionStorage.removeItem(this.pageReloadKey);
      } catch {
        // Ignore storage errors.
      }

      this.connect();
    }

    // Process a pending revocation from an earlier server failure.
    this.flushPendingRevocation();
  }

  // --------------------------------------------------
  // DJANGO/API HEALTH MONITORING
  // --------------------------------------------------

  private startHealthMonitoring(): void {
    if (this.healthCheckTimer) {
      return;
    }

    void this.checkBackendHealth();
    this.healthCheckTimer = setInterval(() => {
      if (localStorage.getItem('access_token') && !this.handlingDisconnect) {
        void this.checkBackendHealth();
      } else {
        this.stopHealthMonitoring();
      }
    }, this.healthCheckIntervalMs);
  }

  private stopHealthMonitoring(): void {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = null;
    }
  }

  private async checkBackendHealth(): Promise<void> {
    if (this.healthCheckInProgress || this.handlingDisconnect) {
      return;
    }

    this.healthCheckInProgress = true;

    try {
      const healthUrl =
        environment.apiUrl.replace(/\/$/, '') + '/auth/health/';

      const response = await fetch(healthUrl, {
        method: 'GET',
        cache: 'no-store',
        headers: { 'Accept': 'application/json' }
      });

      if (!response.ok) {
        this.showBackendUnavailablePopup();
        return;
      }

      // Do not close the outage popup here. Django may be healthy while
      // Redis/WebSocket is still disconnected. The popup closes on WS onopen.
    } catch {
      this.showBackendUnavailablePopup();
    } finally {
      this.healthCheckInProgress = false;
    }
  }

  private showBackendUnavailablePopup(): void {
    if (this.outagePopupVisible || this.handlingDisconnect) {
      return;
    }

    this.outagePopupVisible = true;
    void Swal.fire({
      icon: 'error',
      title: 'Page Not Found',
      text: 'The server connection is unavailable. The application will reconnect automatically.',
      showConfirmButton: false,
      allowOutsideClick: false,
      allowEscapeKey: false
    });
  }

  // --------------------------------------------------
  // CONNECT WEBSOCKET
  // --------------------------------------------------

  connect(): void {
    if (typeof window === 'undefined') {
      return;
    }

    if (
      this.handlingDisconnect ||
      this.intentionallyStopped ||
      this.pageLeaving ||
      this.connecting ||
      this.socket?.readyState === WebSocket.OPEN ||
      this.socket?.readyState === WebSocket.CONNECTING
    ) {
      return;
    }

    const token = localStorage.getItem('access_token');

    if (!token) {
      return;
    }

    // Do not log out just because the device is offline.
    if (!navigator.onLine) {
      this.handleConnectionFailure();
      return;
    }

    this.connecting = true;

    const base =
      (environment as any).wsUrl ||
      environment.apiUrl
        .replace(/^http/, 'ws')
        .replace(/\/api\/v1\/?$/, '');

    let socket: WebSocket;

    try {
      socket = new WebSocket(
        `${base.replace(/\/$/, '')}/ws/session/?token=${encodeURIComponent(token)}`
      );
    } catch (error) {
      this.connecting = false;

      console.error(
        '[SESSION] WebSocket connection could not be created:',
        error
      );

      this.handleConnectionFailure();
      return;
    }

    this.socket = socket;

    // --------------------------------------------------
    // CONNECTION OPENED
    // --------------------------------------------------

    socket.onopen = () => {
      this.connecting = false;

      if (this.socket !== socket) {
        socket.close();
        return;
      }

      console.log('[SESSION] WebSocket connected.');

      this.stopHealthMonitoring();

      if (this.outagePopupVisible) {
        this.outagePopupVisible = false;
        if (Swal.isVisible()) {
          Swal.close();
        }
      }

      // A successful reconnect within the grace period preserves the login.
      this.clearSessionReconnectState();
      this.clearHeartbeat();

      this.heartbeat = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          try {
            socket.send(
              JSON.stringify({
                type: 'heartbeat'
              })
            );
          } catch (error) {
            console.error(
              '[SESSION] Heartbeat failed:',
              error
            );
          }
        }
      }, this.heartbeatInterval);
    };

    // --------------------------------------------------
    // SERVER MESSAGES
    // --------------------------------------------------

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === 'SESSION_REVOKED') {
          console.warn(
            '[SESSION] Backend revoked this session.'
          );

          this.endSession();
          return;
        }

        if (data.type === 'heartbeat_ack') {
          return;
        }

      } catch (error) {
        console.warn(
          '[SESSION] Invalid WebSocket message:',
          error
        );
      }
    };

    // --------------------------------------------------
    // CONNECTION ERROR
    // --------------------------------------------------

    socket.onerror = () => {
      console.error(
        '[SESSION] WebSocket connection error.'
      );

      // Let onclose handle the actual disconnect.
      if (socket.readyState !== WebSocket.CLOSED) {
        try {
          socket.close();
        } catch {
          this.handleConnectionFailure();
        }
      }
    };

    // --------------------------------------------------
    // CONNECTION CLOSED
    // --------------------------------------------------

    socket.onclose = (event) => {
      this.connecting = false;
      this.clearHeartbeat();

      if (this.socket === socket) {
        this.socket = null;
      }

      // Browser refresh/navigation must not log out.
      if (
        this.intentionallyStopped ||
        this.handlingDisconnect ||
        this.pageLeaving
      ) {
        console.log(
          '[SESSION] WebSocket closed during intentional navigation.'
        );

        return;
      }

      console.warn('[SESSION] WebSocket disconnected:', {
        code: event.code,
        reason: event.reason,
        wasClean: event.wasClean
      });

      // Explicit authentication/session rejection remains an immediate logout.
      if (event.code === 4401 || event.code === 4403) {
        this.endSession();
        return;
      }

      // A transient close (including one caused by a brief network interruption)
      // is not proof that the user's session is invalid. Reconnect monitoring.
      this.handleConnectionFailure();
    };
  }

  // --------------------------------------------------
  // HANDLE CONNECTION FAILURE
  // --------------------------------------------------

  private handleConnectionFailure(): void {
    if (
      this.handlingDisconnect ||
      this.intentionallyStopped ||
      this.pageLeaving
    ) {
      return;
    }

    // Start HTTP health polling only while the WebSocket is unavailable.
    // This distinguishes a Django/network outage from a Redis-only interruption.
    this.showBackendUnavailablePopup();
    this.startHealthMonitoring();

    if (!this.sessionReconnectTimer && !this.connecting) {
      const delay = Math.min(
        1000 * Math.pow(2, this.sessionReconnectAttempts),
        this.sessionReconnectMaxDelayMs
      );
      this.sessionReconnectAttempts += 1;

      this.sessionReconnectTimer = setTimeout(() => {
        this.sessionReconnectTimer = null;

        if (
          !this.handlingDisconnect &&
          !this.intentionallyStopped &&
          !this.pageLeaving &&
          localStorage.getItem('access_token')
        ) {
          this.connect();
        }
      }, delay);
    }
  }

  // --------------------------------------------------
  // SESSION RECONNECT CLEANUP
  // --------------------------------------------------

  private clearSessionReconnectState(): void {
    if (this.sessionReconnectTimer) {
      clearTimeout(this.sessionReconnectTimer);
      this.sessionReconnectTimer = null;
    }
this.sessionReconnectAttempts = 0;
  }

  // --------------------------------------------------
  // HEARTBEAT CLEANUP
  // --------------------------------------------------

  private clearHeartbeat(): void {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  }

  // --------------------------------------------------
  // STOP WEBSOCKET
  // --------------------------------------------------

  private stopSocket(notifyServer = false): void {
    this.clearHeartbeat();

    const socket = this.socket;

    this.socket = null;
    this.connecting = false;

    if (!socket) {
      return;
    }

    // Notify backend that this connection is closing
    // intentionally. Backend must not revoke the session.
    if (
      notifyServer &&
      socket.readyState === WebSocket.OPEN
    ) {
      try {
        socket.send(
          JSON.stringify({
            type: 'client_shutdown'
          })
        );
      } catch {
        // Server may already be unavailable.
      }
    }

    // Remove handlers before closing to prevent onclose
    // from treating navigation as a server failure.
    socket.onclose = null;
    socket.onerror = null;
    socket.onmessage = null;
    socket.onopen = null;

    try {
      socket.close(1000, 'Client navigation');
    } catch {
      // Ignore an already closed connection.
    }
  }

  // --------------------------------------------------
  // END SESSION
  // --------------------------------------------------

  private endSession(): void {
    if (
      this.handlingDisconnect ||
      this.pageLeaving
    ) {
      return;
    }

    this.handlingDisconnect = true;
    this.intentionallyStopped = true;

    console.error(
      '[SESSION] Ending current login session.'
    );

    // Save refresh token for backend revocation.
    const refresh = localStorage.getItem('refresh_token');

    if (refresh) {
      localStorage.setItem(
        this.pendingRevocationKey,
        refresh
      );
      this.revocationRetryAttempt = 0;
    }

    // Immediately clear local authentication.
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    localStorage.removeItem('session_expires_at');

    this.clearHeartbeat();
    this.clearSessionReconnectState();
    this.stopHealthMonitoring();
    this.stopSocket();

    // Redirect immediately without waiting for Django.
    window.location.replace('/login?error=server-disconnected');
  }

  // --------------------------------------------------
  // BACKEND SESSION REVOCATION
  // --------------------------------------------------

  private async flushPendingRevocation(): Promise<void> {
    if (
      this.flushingRevocations ||
      !navigator.onLine
    ) {
      return;
    }

    const refresh = localStorage.getItem(
      this.pendingRevocationKey
    );

    // No pending revocation means no logout API request.
    if (!refresh) {
      return;
    }

    this.flushingRevocations = true;
    this.clearRevocationRetry();

    try {
      const api =
        environment.apiUrl.replace(/\/$/, '') +
        '/auth/logout/';

      console.log(
        '[SESSION] Sending pending backend session revocation.'
      );

      const response = await fetch(api, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          refresh
        })
      });

      if (response.ok) {
        console.log(
          '[SESSION] Backend session successfully revoked.'
        );

        localStorage.removeItem(this.pendingRevocationKey);
        this.revocationRetryAttempt = 0;
        this.clearRevocationRetry();

      } else if (
        response.status === 400 ||
        response.status === 401
      ) {
        // The token is invalid, expired or already revoked.
        // Retrying it cannot revoke anything further.
        console.warn(
          '[SESSION] Pending revocation token rejected:',
          response.status
        );

        localStorage.removeItem(this.pendingRevocationKey);
        this.revocationRetryAttempt = 0;
        this.clearRevocationRetry();

      } else {
        // Keep the token and retry transient server errors with backoff.
        console.warn(
          '[SESSION] Backend revocation failed. A delayed retry is scheduled:',
          response.status
        );
        this.scheduleRevocationRetry();
      }

    } catch (error) {
      // Network/server unavailable: retain token and retry with backoff.
      console.warn(
        '[SESSION] Backend unavailable. A delayed revocation retry is scheduled.',
        error
      );
      this.scheduleRevocationRetry();

    } finally {
      this.flushingRevocations = false;
    }
  }

  // --------------------------------------------------
  // REVOCATION RETRY SCHEDULING
  // --------------------------------------------------

  private scheduleRevocationRetry(): void {
    if (
      this.revocationTimer ||
      !localStorage.getItem(this.pendingRevocationKey)
    ) {
      return;
    }

    const delay = Math.min(
      this.revocationRetryBaseDelay * Math.pow(2, this.revocationRetryAttempt),
      this.revocationRetryMaxDelay
    );

    this.revocationRetryAttempt += 1;

    this.revocationTimer = setTimeout(() => {
      this.revocationTimer = null;
      void this.flushPendingRevocation();
    }, delay);
  }

  private clearRevocationRetry(): void {
    if (this.revocationTimer) {
      clearTimeout(this.revocationTimer);
      this.revocationTimer = null;
    }
  }

  // --------------------------------------------------
  // PUBLIC DISCONNECT
  // --------------------------------------------------

  disconnect(): void {
    this.intentionallyStopped = true;

    this.clearSessionReconnectState();
    this.clearHeartbeat();
    this.stopHealthMonitoring();

    this.stopSocket();
  }
}
