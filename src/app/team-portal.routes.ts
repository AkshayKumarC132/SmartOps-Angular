import { Routes } from '@angular/router';
import { authGuard } from './team-portal/auth/auth.guard';
import { roleGuard } from './team-portal/auth/role.guard';

export const teamPortalRoutes: Routes = [
  {
    path: 'team-member',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['Team Member', 'TEAM_MEMBER', 'TeamMember'] },
    loadComponent: () => import('./team-portal/components/team-member-layout/team-member-layout').then(m => m.TeamMemberLayout),
    children: [
      { path: 'dashboard', loadComponent: () => import('./team-portal/components/dashboard/dashboard').then(m => m.Dashboard) },
      { path: 'tickets', loadComponent: () => import('./team-portal/components/ticket/ticket').then(m => m.Tickets) },
      { path: 'ticket/:id', loadComponent: () => import('./team-portal/components/ticket-details/ticket-details').then(m => m.TicketDetails) },
      { path: 'teams', loadComponent: () => import('./team-portal/components/teams/teams').then(m => m.TeamMemberTeamsPage) },
      { path: 'knowledge-base', loadComponent: () => import('./team-portal/components/knowledge-base/knowledge-base').then(m => m.KnowledgeBase) },
      { path: 'knowledge-base/:id', loadComponent: () => import('./team-portal/components/knowledge-base-details/knowledge-base-details').then(m => m.KnowledgeBaseDetails) },
      { path: 'knowledge-base/:id/edit', loadComponent: () => import('./team-portal/components/knowledge-base-edit/knowledge-base-edit').then(m => m.KnowledgeBaseEdit) },
      { path: 'ai-results', loadComponent: () => import('./team-portal/components/ai-results/ai-results').then(m => m.AiResults) },
      { path: 'audit-log', loadComponent: () => import('./team-portal/components/audit-log/audit-log').then(m => m.AuditLog) },
      { path: 'sla-configuration', loadComponent: () => import('./team-portal/components/sla-config/sla-config').then(m => m.SlaConfig) },
      { path: 'notifications', loadComponent: () => import('./team-portal/components/notifications/notifications').then(m => m.Notifications) },
      { path: 'settings', loadComponent: () => import('./team-portal/components/settings/settings').then(m => m.Settings) },
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' }
    ]
  }
];
