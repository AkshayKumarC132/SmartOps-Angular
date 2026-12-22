import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';

import {
  NotificationService,
  type InboxNotification,
} from '../../services/notification';

type ReadFilter = 'all' | 'unread' | 'read';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './notifications.html',
  styleUrl: './notifications.css',
})
export class Notifications implements OnInit {

  notifications: InboxNotification[] = [];

  selectedNotification: InboxNotification | null = null;

  readFilter: ReadFilter = 'all';
  channelFilter = '';

  loading = false;
  markingRead = false;
  error = '';

  constructor(
    private readonly notificationService: NotificationService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.loadNotifications();
  }

  get unreadCount(): number {
    return this.notifications.filter(
      item => !item.is_read
    ).length;
  }

  get channels(): string[] {
    return [
      ...new Set(
        this.notifications
          .map(item => item.channel)
          .filter(Boolean)
      )
    ].sort();
  }

  get filteredNotifications(): InboxNotification[] {

    return this.notifications.filter(item => {

      const matchesChannel =
        !this.channelFilter ||
        item.channel === this.channelFilter;

      const matchesReadStatus =
        this.readFilter === 'all' ||
        item.is_read === (this.readFilter === 'read');

      return matchesChannel && matchesReadStatus;
    });
  }

  loadNotifications(): void {

    if (this.loading || this.markingRead) {
      return;
    }

    this.loading = true;
    this.error = '';

    this.notificationService.getInboxNotifications().subscribe({

      next: notifications => {

        this.notifications = notifications;
        this.loading = false;

        if (this.selectedNotification) {

          this.selectedNotification =
            this.notifications.find(
              item => item.id === this.selectedNotification?.id
            ) ?? null;
        }

        this.cdr.markForCheck();
      },

      error: () => {

        this.loading = false;

        this.error =
          'Unable to load notifications. Please try again.';

        this.cdr.markForCheck();
      }
    });
  }

  openNotification(item: InboxNotification): void {

    this.selectedNotification = item;

    if (!item.is_read) {
      this.markAsRead(item);
    }
  }

  closeNotificationDetails(): void {
    this.selectedNotification = null;
  }

  markAsRead(item: InboxNotification): void {

    if (
      item.is_read ||
      this.loading ||
      this.markingRead
    ) {
      return;
    }

    this.saveReadState(
      this.notificationService.markAsRead(item.id),
      'Unable to mark this notification as read.',
    );
  }

  markAllRead(): void {

    if (
      this.loading ||
      this.markingRead ||
      this.unreadCount === 0
    ) {
      return;
    }

    this.saveReadState(
      this.notificationService.markAllAsRead(),
      'Unable to mark all notifications as read.',
    );
  }

  private saveReadState(
    request: Observable<unknown>,
    errorMessage: string,
  ): void {

    this.markingRead = true;
    this.error = '';

    request.subscribe({

      next: () => {

        this.markingRead = false;

        this.loadNotifications();

        this.cdr.markForCheck();
      },

      error: () => {

        this.markingRead = false;
        this.error = errorMessage;

        this.cdr.markForCheck();
      }
    });
  }
}