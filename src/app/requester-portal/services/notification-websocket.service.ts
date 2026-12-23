import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class NotificationWebSocketService {
  private socket: WebSocket | null = null;
  private readonly notificationSubject = new Subject<any>();
  readonly notifications$ = this.notificationSubject.asObservable();

  private token = '';
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private shouldReconnect = false;
  private readonly maxReconnectAttempts = 6;

  connect(token: string): void {
    if (!token) return;

    if (this.token && this.token !== token) {
      this.disconnect();
    }
    this.token = token;
    this.shouldReconnect = true;

    if (this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
       this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.openSocket();
  }

  private openSocket(): void {
    // Read the latest token for every reconnect; never retain an expired JWT.
    const currentToken = typeof localStorage !== 'undefined'
      ? localStorage.getItem('access_token')
      : null;
    if (!currentToken) {
      this.disconnect();
      return;
    }
    this.token = currentToken;
    if (!this.shouldReconnect) return;

    const configuredBase = String(environment.wsUrl ?? '').trim().replace(/\/+$/, '');
    const wsBase = configuredBase ||
      `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
    const wsUrl = `${wsBase}/ws/notifications/?token=${encodeURIComponent(this.token)}`;

    try {
      const socket = new WebSocket(wsUrl);
      this.socket = socket;

      socket.onopen = () => {
        this.reconnectAttempts = 0;
      };

      socket.onmessage = (event: MessageEvent) => {
        try {
          this.notificationSubject.next(JSON.parse(event.data));
        } catch (error) {
          console.error('[SmartOps WebSocket] Invalid notification payload:', error);
        }
      };

      socket.onerror = () => {
        // onclose handles reconnect; avoid logging tokens or full URLs.
      };

      socket.onclose = () => {
        if (this.socket === socket) this.socket = null;
        this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (!this.shouldReconnect || this.reconnectTimer ||
        this.reconnectAttempts >= this.maxReconnectAttempts) {
      return;
    }

    const delayMs = Math.min(1000 * (2 ** this.reconnectAttempts), 30000);
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delayMs);
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.token = '';
    this.reconnectAttempts = 0;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.socket) {
      const socket = this.socket;
      this.socket = null;
      socket.onclose = null;
      socket.close();
    }
  }

  isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }
}
