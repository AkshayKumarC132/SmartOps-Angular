export interface NotificationPreferences {
  in_app: {
    ticket_created: boolean;
    ticket_assigned: boolean;
    ticket_status_changed: boolean;
    ticket_priority_changed: boolean;
    ticket_category_changed: boolean;
    comment_added: boolean;
    tag_added: boolean;
    tag_removed: boolean;
    attachment_added: boolean;
    attachment_deleted: boolean;
    sla_warning: boolean;
    ai_suggestion: boolean;
  };

  email: {
    ticket_updates: boolean;
    weekly_digest: boolean;
    mentions: boolean;
  };

  slack: {
    critical_alerts: boolean;
    sla_alerts: boolean;
    team_mentions: boolean;
  };
}

export interface User {
  id: number;
  Username: string;
  Email?: string;
  Role: 'Admin' | 'Team Member' | 'Requester';
  Team?: number | null;

  notification_preferences?: NotificationPreferences;
}