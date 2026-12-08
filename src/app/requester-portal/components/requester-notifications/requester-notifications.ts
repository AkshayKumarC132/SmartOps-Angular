
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../../environments/environment';
import Swal from 'sweetalert2';

interface RequesterNotification {
  id: number;
  ticket?: string | number | null;
  performed_by?: string | null;
  action?: string;
  description?: string;
  title?: string;
  channel?: string;
  created_at?: string;
  read?: boolean;
}

type NotificationEventFilter =
  | 'All'
  | 'Status Change'
  | 'Assignment'
  | 'Attachment Added'
  | 'Created'
  | 'Comment Added'
  | 'Other';

@Component({
  selector: 'app-requester-notifications',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './requester-notifications.html',
  styleUrl: './requester-notifications.css'
})
export class RequesterNotifications implements OnInit {
  notifications: RequesterNotification[] = [];

  loading = true;
  busy = false;
  error = '';

  filter: 'All' | 'Unread' = 'All';
  typeFilter: NotificationEventFilter = 'All';

  private readonly baseUrl = environment.apiUrl.replace(/\/+$/, '');

  constructor(
    private http: HttpClient,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.load();
  }

  // Load notifications
  load(): void {
    this.loading = true;
    this.error = '';

    this.http.get<any>(`${this.baseUrl}/notifications/`).subscribe({
      next: response => {
        const rows = Array.isArray(response)
          ? response
          : response?.results ||
            response?.Data ||
            response?.data ||
            response?.notifications ||
            [];

        this.notifications = Array.isArray(rows) ? rows : [];

        this.loading = false;
        this.cdr.detectChanges();
      },

      error: error => {
        this.error = error?.status === 403
          ? 'You do not have permission to view these notifications.'
          : error?.status === 401
            ? 'Your session has expired. Please sign in again.'
            : 'Unable to load your notifications. Please try again.';

        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  // Notifications shown based on selected filters
  get visibleNotifications(): RequesterNotification[] {
    let result = [...this.notifications];

    if (this.filter === 'Unread') {
      result = result.filter(item => !item.read);
    }

    if (this.typeFilter !== 'All') {
      result = result.filter(
        item => this.displayEvent(item.action) === this.typeFilter
      );
    }

    return result;
  }

  // Current unread count
  get unreadCount(): number {
    return this.notifications.filter(item => !item.read).length;
  }

  // Notification title
  displayTitle(item: RequesterNotification): string {
    return (
      item.title ||
      item.description ||
      item.action?.replace(/_/g, ' ') ||
      'SmartOps notification'
    );
  }

  // Convert event names to readable labels
  displayEvent(action?: string): NotificationEventFilter {
    const value = String(action || '')
      .replace(/[()'",]/g, '')
      .trim()
      .toUpperCase();

    if (
      value === 'STATUS_CHANGED' ||
      value === 'STATUS_CHANGE'
    ) {
      return 'Status Change';
    }

    if (
      ['ASSIGNED', 'TICKET_ASSIGNED', 'ASSIGNMENT_CHANGED']
        .includes(value)
    ) {
      return 'Assignment';
    }

    if (
      ['ATTACHMENT_ADDED', 'ATTACHMENT_DELETED']
        .includes(value)
    ) {
      return 'Attachment Added';
    }

    if (
      ['CREATED', 'TICKET_CREATED'].includes(value)
    ) {
      return 'Created';
    }

    if (
      ['COMMENT_ADDED', 'COMMENT_CREATED'].includes(value)
    ) {
      return 'Comment Added';
    }

    return 'Other';
  }

  // Notification icon type
  iconType(item: RequesterNotification): string {
    const event = this.displayEvent(item.action);

    if (event === 'Status Change') return 'status';
    if (event === 'Assignment') return 'assignment';
    if (event === 'Attachment Added') return 'attachment';
    if (event === 'Created') return 'created';
    if (event === 'Comment Added') return 'comment';

    return 'default';
  }

  // Format notification date
  displayDate(value?: string): string {
    if (!value) return '—';

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? '—'
      : date.toLocaleString('en-US', {
          month: 'numeric',
          day: 'numeric',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit'
        });
  }

  // Mark one notification as read without removing its card
  markRead(item: RequesterNotification): void {
    if (item.read || this.busy) {
      return;
    }

    this.busy = true;
    this.error = '';

    this.http
      .post(`${this.baseUrl}/notifications/${item.id}/read/`, {})
      .subscribe({
        next: () => {
          // Keep the notification visible and update its read state.
          this.notifications = this.notifications.map(notification =>
            notification.id === item.id
              ? { ...notification, read: true }
              : notification
          );

          this.busy = false;
          this.cdr.detectChanges();
        },

        error: () => {
          this.error = 'Could not mark this notification as read.';
          this.busy = false;
          this.cdr.detectChanges();
        }
      });
  }

  // Mark all notifications as read without clearing the UI
  async markAllRead(): Promise<void> {
    if (!this.unreadCount || this.busy) {
      return;
    }

    const result = await Swal.fire({
      title: 'Mark all as read?',
      text: 'All your notifications will be marked as read.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Yes, mark all read',
      cancelButtonText: 'Cancel',
      reverseButtons: true,
      focusCancel: true
    });

    if (!result.isConfirmed) {
      return;
    }

    this.busy = true;
    this.error = '';

    this.http
      .post(`${this.baseUrl}/notifications/mark-all-read/`, {})
      .subscribe({
        next: async () => {
          // Keep all notification cards and update their read state.
          this.notifications = this.notifications.map(notification => ({
            ...notification,
            read: true
          }));

          this.busy = false;
          this.cdr.detectChanges();

          await Swal.fire({
            icon: 'success',
            title: 'All caught up',
            text: 'All notifications are now marked as read.',
            timer: 1600,
            showConfirmButton: false
          });
        },

        error: async () => {
          this.error = 'Could not mark notifications as read.';
          this.busy = false;
          this.cdr.detectChanges();

          await Swal.fire({
            icon: 'error',
            title: 'Update failed',
            text: 'Unable to mark notifications as read. Please try again.',
            confirmButtonText: 'OK'
          });
        }
      });
  }

  // Filter by read status
  setFilter(value: string): void {
    this.filter = value === 'Unread' ? 'Unread' : 'All';
  }

  // Filter by notification event type
  setTypeFilter(value: string): void {
    const allowed: NotificationEventFilter[] = [
      'All',
      'Status Change',
      'Assignment',
      'Attachment Added',
      'Created',
      'Comment Added',
      'Other'
    ];

    this.typeFilter = allowed.includes(
      value as NotificationEventFilter
    )
      ? value as NotificationEventFilter
      : 'All';
  }

  // Reset filters
  clearFilters(): void {
    this.filter = 'All';
    this.typeFilter = 'All';
  }

  // Manual refresh button
  refresh(): void {
    if (!this.loading) {
      this.load();
    }
  }
}
