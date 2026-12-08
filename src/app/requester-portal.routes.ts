import { Routes } from '@angular/router';
import { authGuard } from './requester-portal/auth/auth.guard';
import { roleGuard } from './requester-portal/auth/role.guard';

export const requesterPortalRoutes: Routes = [
  {
    path: 'requester',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['Requester', 'REQUESTER'] },
    loadComponent: () => import('./requester-portal/components/requester-layout/requester-layout').then(m => m.RequesterLayout),
    children: [
      { path: 'dashboard', loadComponent: () => import('./requester-portal/components/requester-dashboard/requester-dashboard').then(m => m.RequesterDashboard) },
      { path: 'tickets', pathMatch: 'full', loadComponent: () => import('./requester-portal/components/requester-tickets/requester-tickets').then(m => m.RequesterTickets) },
      { path: 'create-ticket', loadComponent: () => import('./requester-portal/components/requester-tickets/requester-tickets').then(m => m.RequesterTickets) },
      { path: 'tickets/:id', loadComponent: () => import('./requester-portal/components/requester-ticket-detail/requester-ticket-detail').then(m => m.RequesterTicketDetail) },
      { path: 'knowledge-base', loadComponent: () => import('./requester-portal/components/knowledge-base/knowledge-base').then(m => m.KnowledgeBase) },
      { path: 'knowledge-base/:id', loadComponent: () => import('./requester-portal/components/requester-knowledge-article/requester-knowledge-article').then(m => m.RequesterKnowledgeArticle) },
      { path: 'notifications', loadComponent: () => import('./requester-portal/components/requester-notifications/requester-notifications').then(m => m.RequesterNotifications) },
      { path: 'settings', loadComponent: () => import('./requester-portal/components/requester-settings/requester-settings').then(m => m.RequesterSettings) },
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' }
    ]
  }
];
