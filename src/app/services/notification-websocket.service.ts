import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class NotificationWebSocketService {
  private socket: WebSocket | null = null;
  private notificationSubject = new Subject<any>();

  notifications$ = this.notificationSubject.asObservable();

  connect(token: string): void {
    if (!token) return;

    if (
      this.socket &&
      (
        this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING
      )
    ) {
      return;
    }

    const wsUrl =
      `ws://127.0.0.1:8000/ws/notifications/?token=${encodeURIComponent(token)}`;

    this.socket = new WebSocket(wsUrl);

    this.socket.onopen = () => {
    //   console.log('[SmartOps WebSocket] Connected.');
    };

    this.socket.onmessage = (event: MessageEvent) => {
      try {
        const notification = JSON.parse(event.data);
        this.notificationSubject.next(notification);
      } catch (error) {
        console.error('[SmartOps WebSocket] Failed to parse message:', error);
      }
    };

    this.socket.onerror = (error) => {
      console.error('[SmartOps WebSocket] Connection error:', error);
    };

    this.socket.onclose = (event) => {
    //   console.log('[SmartOps WebSocket] Disconnected.', event.code);
      this.socket = null;
    };
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.close();
      this.socket = null;
    }
  }

  isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }
}
