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

  private connectionWaiters: Array<() => void> = [];

  connectAndWait(token: string): Promise<void> {
    if (!token) {
      return Promise.reject(new Error('Access token is missing.'));
    }

    if (this.token && this.token !== token) {
      this.disconnect();
    }

    this.token = token;
    this.shouldReconnect = true;

    if (this.socket?.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }

    const promise = new Promise<void>((resolve) => {
      this.connectionWaiters.push(resolve);
    });

    if (!this.socket || this.socket.readyState === WebSocket.CLOSED) {
      this.openSocket();
    }

    return promise;
  }

  connect(token: string): void {
    void this.connectAndWait(token).catch(error => {
      console.error('Notification connection failed:', error);
    });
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

    if (
      this.socket?.readyState === WebSocket.OPEN ||
      this.socket?.readyState === WebSocket.CONNECTING
    ) {
      return;
    }

    const configuredBase = String(environment.wsUrl ?? '')
      .trim()
      .replace(/\/+$/, '');

    const wsBase = configuredBase ||
      `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;

    const wsUrl =
      `${wsBase}/ws/notifications/?token=${encodeURIComponent(this.token)}`;

    try {
      const socket = new WebSocket(wsUrl);
      this.socket = socket;

      socket.onopen = () => {
        if (this.socket !== socket) return;

        this.reconnectAttempts = 0;

        const waiters = [...this.connectionWaiters];
        this.connectionWaiters = [];

        waiters.forEach(resolve => resolve());
      };

      socket.onmessage = (event: MessageEvent) => {
        try {
          this.notificationSubject.next(JSON.parse(event.data));
        } catch (error) {
          console.error('Invalid notification payload:', error);
        }
      };

      socket.onerror = () => {
        // onclose handles reconnection.
      };

      socket.onclose = () => {
        if (this.socket === socket) {
          this.socket = null;
        }

        this.scheduleReconnect();
      };

    } catch (error) {
      console.error('Unable to create notification WebSocket:', error);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (!this.shouldReconnect || this.reconnectTimer) return;

    const delay = Math.min(
      1000 * Math.pow(2, this.reconnectAttempts),
      10000
    );

    this.reconnectAttempts++;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.token = '';
    this.reconnectAttempts = 0;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const socket = this.socket;
    this.socket = null;

    if (socket) {
      socket.onopen = null;
      socket.onclose = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.close();
    }

    this.connectionWaiters = [];
  }

  isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }
}