import { Routes } from '@angular/router';
import { AdminLayout } from './admin-portal/components/admin-layout/admin-layout';
import { authGuard } from './admin-portal/auth/auth.guard';
import { roleGuard } from './admin-portal/auth/role.guard';
import { navigationLockCanActivateChild } from './admin-portal/auth/navigation-lock.guard';
import { superadminGuard } from './superadmin-portal/auth/superadmin.guard';
import { SuperAdminLayout } from './superadmin-portal/components/super-admin-layout/super-admin-layout';

import { teamPortalRoutes } from './team-portal.routes';
import { requesterPortalRoutes } from './requester-portal.routes';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', loadComponent: () => import('./admin-portal/components/login/login').then(m => m.Login) },
  { path: 'register', loadComponent: () => import('./admin-portal/components/register/register').then(m => m.Register) },
  // Backward-compatible old login URLs all lead to the single shared login page.
  { path: 'admin-login', redirectTo: 'login' },
  { path: 'teammember-login', redirectTo: 'login' },
  { path: 'requester-login', redirectTo: 'login' },
  {
    path: 'super-admin',
    component: SuperAdminLayout,
    canActivate: [superadminGuard],
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./superadmin-portal/pages/dashboard/dashboard').then(m => m.Dashboard) },
      { path: 'requests', loadComponent: () => import('./superadmin-portal/pages/org-requests/org-requests').then(m => m.OrgRequests) },
      {path: 'ai-provider-requests',loadComponent: () => import('./superadmin-portal/pages/ai-provider-requests/ai-provider-requests').then(m => m.AiProviderRequests)},
      { path: 'organizations', loadComponent: () => import('./superadmin-portal/pages/all-organizations/all-organizations').then(m => m.AllOrganizations) },
      { path: 'organizations/:id', loadComponent: () => import('./superadmin-portal/pages/organization-details/organization-details').then(m => m.OrganizationDetails) },
      { path: 'tickets', loadComponent: () => import('./superadmin-portal/tickets/tickets').then(m => m.Tickets) },
      { path: 'tickets/:id', loadComponent: () => import('./superadmin-portal/tickets/ticket-detail').then(m => m.TicketDetail) },
      { path: 'notifications', loadComponent: () => import('./superadmin-portal/pages/notifications/notifications').then(m => m.Notifications) },
      { path: 'settings', loadComponent: () => import('./superadmin-portal/pages/settings/settings').then(m => m.Settings) },
      { path: 'system-settings', loadComponent: () => import('./superadmin-portal/pages/system settings/system settings').then(m => m.SystemSettings) }
    ]
  },
  {
    path: '',
    component: AdminLayout,
    canActivate: [authGuard, roleGuard],
    canActivateChild: [navigationLockCanActivateChild],
    data: { roles: ['Admin', 'Additional Admin'] },
    children: [
      {
        path: 'request-organization',
        loadComponent: () => import('./admin-portal/components/request-organization/request-organization').then(m => m.RequestOrganization)
      },
      {
        path: 'dashboard',
        loadComponent: () => import('./admin-portal/components/dashboard/dashboard').then(m => m.Dashboard)
      },
      {
        path: 'tickets',
        loadComponent: () => import('./admin-portal/components/ticket/ticket').then(m => m.Tickets)
      },
      {
        path: 'ticket/:id',
        loadComponent: () => import('./admin-portal/components/ticket-details/ticket-details').then(m => m.TicketDetails)
      },
      {
        path: 'teams',
        loadComponent: () => import('./admin-portal/components/teams/teams').then(m => m.Teams)
      },
      {
        path: 'knowledge-base',
        loadComponent: () => import('./admin-portal/components/knowledge-base/knowledge-base').then(m => m.KnowledgeBase)
      },
      {
        path: 'knowledge-base/:id',
        loadComponent: () => import('./admin-portal/components/knowledge-base-details/knowledge-base-details').then(m => m.KnowledgeBaseDetails)
      },
      {
        path: 'ai-results',
        loadComponent: () => import('./admin-portal/components/ai-results/ai-results').then(m => m.AiResults)
      },
      {
        path: 'ai-providers',
        loadComponent: () => import('./admin-portal/components/ai-providers/ai-providers').then(m => m.AiProviders)
      },
      {
        path: 'knowledge-base/:id/edit',
        loadComponent: () => import('./admin-portal/components/knowledge-base-edit/knowledge-base-edit').then(m => m.KnowledgeBaseEdit)
      },
      {
        path: 'user-management',
        loadComponent: () => import('./admin-portal/components/user-management/user-management').then(m => m.UserManagement)
      },
      {
        path: 'sla-config',
        loadComponent: () => import('./admin-portal/components/sla-config/sla-config').then(m => m.SlaConfig)
      },
      {
        path: 'audit-log',
        loadComponent: () => import('./admin-portal/components/audit-log/audit-log').then(m => m.AuditLog)
      },
      {
        path: 'integrations',
        loadComponent: () => import('./admin-portal/components/integrations/integrations').then(m => m.Integrations)
      },
      {
        path: 'notifications',
        loadComponent: () => import('./admin-portal/components/notifications/notifications').then(m => m.Notifications)
      },
      {
        path: 'settings',
        loadComponent: () => import('./admin-portal/components/settings/settings').then(m => m.Settings)
      }
    ]
  },
  ...teamPortalRoutes,
  ...requesterPortalRoutes,
  { path: '**', redirectTo: 'login' }
];
