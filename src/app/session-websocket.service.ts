
import { Injectable } from '@angular/core';
import { environment } from '../environments/environment';

@Injectable({ providedIn: 'root' })
export class SessionWebsocketService {
  private socket: WebSocket | null = null;

  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private revocationTimer: ReturnType<typeof setInterval> | null = null;

  private intentionallyStopped = false;
  private handlingDisconnect = false;
  private connecting = false;
  private flushingRevocations = false;

  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts = 3;
  private readonly reconnectDelay = 2000;

  private readonly heartbeatInterval = 15000;
  private readonly revocationRetryInterval = 60000;

  private pageLeaving = false;

  constructor() {
    if (typeof window === 'undefined') return;

    // Handle browser refresh/navigation separately.
    window.addEventListener('pagehide', () => {
      this.pageLeaving = true;
      sessionStorage.setItem('smartops_ws_page_reload', 'true');
      this.stopSocket(true);
    });

    // Start monitoring after authentication.
    window.addEventListener(
      'smartops-session-authenticated',
      () => {
        this.handlingDisconnect = false;
        this.intentionallyStopped = false;
        this.reconnectAttempts = 0;
        this.connect();
      }
    );

    // Retry pending revocation when network returns.
    window.addEventListener('online', () => {
      this.flushPendingRevocation();
    });

    // Retry only pending revocation, not logout requests
    // during normal application operation.
    this.revocationTimer = setInterval(() => {
      this.flushPendingRevocation();
    }, this.revocationRetryInterval);

    // Restore monitoring after browser refresh.
    const token = localStorage.getItem('access_token');

    if (token) {
      const wasPageReload =
        sessionStorage.getItem('smartops_ws_page_reload') === 'true';

      sessionStorage.removeItem('smartops_ws_page_reload');

      this.connect();
    }
  }

  connect(): void {
    if (typeof window === 'undefined') return;

    if (
      this.handlingDisconnect ||
      this.intentionallyStopped ||
      this.connecting ||
      this.socket?.readyState === WebSocket.OPEN ||
      this.socket?.readyState === WebSocket.CONNECTING
    ) {
      return;
    }

    const token = localStorage.getItem('access_token');

    if (!token) return;

    if (!navigator.onLine) {
      // Offline is not proof that Django stopped. Keep the session token;
      // the socket will fail/close or the online event will resume monitoring.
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
    } catch {
      this.connecting = false;
      this.handleConnectionFailure();
      return;
    }

    this.socket = socket;

    socket.onopen = () => {
      this.connecting = false;
      this.reconnectAttempts = 0;

      this.clearHeartbeat();

      this.heartbeat = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({ type: 'heartbeat' })
          );
        }
      }, this.heartbeatInterval);
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === 'SESSION_REVOKED') {
          this.endSession();
          return;
        }

        if (data.type === 'heartbeat_ack') {
          return;
        }
      } catch {
        // Ignore malformed messages.
      }
    };

    socket.onerror = () => {
      // Do not logout directly from onerror.
      // The close handler manages reconnection.
      if (socket.readyState !== WebSocket.CLOSED) {
        try {
          socket.close();
        } catch {
          this.handleConnectionFailure();
        }
      }
    };

    socket.onclose = (event) => {
      this.connecting = false;
      this.clearHeartbeat();

      if (this.socket === socket) {
        this.socket = null;
      }

      if (
        this.intentionallyStopped ||
        this.handlingDisconnect ||
        this.pageLeaving
      ) {
        return;
      }

      // Explicit authentication/session rejection.
      if (event.code === 4401 || event.code === 4403) {
        this.endSession();
        return;
      }

      // An unexpected server/socket disconnect ends this login session.
      // The refresh token is retained temporarily so revocation can be retried
      // when the backend becomes reachable again.
      this.endSession();
    };
  }

  private handleConnectionFailure(): void {
    if (this.handlingDisconnect || this.intentionallyStopped) return;
    this.endSession();
  }

  private clearHeartbeat(): void {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private stopSocket(notifyServer = false): void {
    this.clearHeartbeat();

    const socket = this.socket;
    this.socket = null;
    this.connecting = false;

    if (socket) {
      if (notifyServer && socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(JSON.stringify({ type: 'client_shutdown' }));
        } catch {
          // The server may already be unavailable during navigation.
        }
      }
      socket.onclose = null;
      socket.onerror = null;
      socket.onmessage = null;
      socket.onopen = null;

      try {
        socket.close(1000, 'Client navigation');
      } catch {
        // Ignore already closed socket.
      }
    }
  }

  private endSession(): void {
    if (this.handlingDisconnect) return;

    this.handlingDisconnect = true;
    this.intentionallyStopped = true;

    // Preserve refresh token for server-side revocation.
    const refresh = localStorage.getItem('refresh_token');

    if (refresh) {
      localStorage.setItem(
        'smartops_pending_session_revocation',
        refresh
      );
    }

    // Clear browser credentials immediately.
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    localStorage.removeItem('session_expires_at');

    this.clearHeartbeat();
    this.clearReconnectTimer();
    this.stopSocket();

    // Redirect without waiting for backend response.
    window.location.replace('/login');
  }

  private async flushPendingRevocation(): Promise<void> {
    if (this.flushingRevocations || !navigator.onLine) {
      return;
    }

    const refresh = localStorage.getItem(
      'smartops_pending_session_revocation'
    );

    if (!refresh) return;

    this.flushingRevocations = true;

    try {
      const api =
        environment.apiUrl.replace(/\/$/, '') +
        '/auth/logout/';

      const response = await fetch(api, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ refresh })
      });

      if (response.ok) {
        // Server confirmed logout.
        localStorage.removeItem(
          'smartops_pending_session_revocation'
        );
      } else if (
        response.status === 400 ||
        response.status === 401
      ) {
        // The refresh token is expired/already blacklisted. Stop retrying it.
        // The backend heartbeat lease independently revokes stale sessions.
        localStorage.removeItem(
          'smartops_pending_session_revocation'
        );
        console.warn(
          'Pending session revocation token was rejected and discarded:',
          response.status
        );
      } else {
        console.warn(
          'Session revocation will be retried:',
          response.status
        );
      }
    } catch {
      // Keep pending token until server is reachable.
    } finally {
      this.flushingRevocations = false;
    }
  }

  disconnect(): void {
    this.intentionallyStopped = true;
    this.clearHeartbeat();
    this.clearReconnectTimer();
    this.stopSocket();
  }
}
