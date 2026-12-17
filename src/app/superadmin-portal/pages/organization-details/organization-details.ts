import { Component, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {forkJoin,combineLatest,timer,switchMap,map,catchError,startWith,of} from 'rxjs';

import {
  Organization,
  OrganizationService,
  OrganizationUser,
  OrganizationTicket,
  OrganizationTeam,
  KBArticle,
  KBArticleVersion,
  KBCategory,
   TicketStatusOption
} from '../../services/organization';

interface UserDetails extends OrganizationUser {
  raisedTickets: OrganizationTicket[];
  assignedTickets: OrganizationTicket[];
  resolvedCount: number;
  pendingCount: number;
}

interface PageData {
  organization: Organization | null;
  users: UserDetails[];
  tickets: OrganizationTicket[];
  teams: OrganizationTeam[];
  usernames: Record<number, string>;
  ticketStatuses: Record<string, number>;
  ticketStatusOptions: TicketStatusOption[];

  totalUsers: number;
  totalTeams: number;
  totalKB: number;
  totalTickets: number;
  assignedTickets: number;
  unassignedTickets: number;
  openTickets: number;
  loading: boolean;
  error: string;
}

@Component({
  selector: 'app-organization-details',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './organization-details.html',
  styleUrl: './organization-details.css'
})
export class OrganizationDetails {
  private route = inject(ActivatedRoute);
  private organizationService = inject(OrganizationService);
  private cdr = inject(ChangeDetectorRef);

  activeTab: 'users' | 'tickets' | 'workload' | 'kb' = 'users';

  userSearch = '';
  ticketSearch = '';
  statusFilter = '';
  priorityFilter = '';
  assignmentFilter = '';

  // USERS PAGINATION
  usersCurrentPage = 1;
  usersPageSize = 10;

  // TICKETS PAGINATION
  ticketsCurrentPage = 1;
  ticketsPageSize = 10;

  selectedUser: UserDetails | null = null;

  kbArticles: KBArticle[] = [];
  kbCategories: KBCategory[] = [];
  kbLoading = false;
  kbError = '';
  private kbCategoriesLoaded = false;

  kbSearch = '';
  kbStatusFilter = '';
  kbCategoryFilter = '';
  kbCurrentPage = 1;
  kbPageSize = 10;

  selectedKBArticle: KBArticle | null = null;
  kbVersions: KBArticleVersion[] = [];
  kbVersionsLoading = false;
  kbVersionsError = '';
  selectedKBVersion: KBArticleVersion | null = null;

  private emptyPage: PageData = {
    organization: null,
    users: [],
    tickets: [],
    teams: [],
    usernames: {},
    ticketStatuses: {},
    ticketStatusOptions: [],
    totalUsers: 0,
    totalTeams: 0,
    totalKB: 0,
    totalTickets: 0,
    assignedTickets: 0,
    unassignedTickets: 0,
    openTickets: 0,
    loading: false,
    error: ''
  };

  page$ = this.route.paramMap.pipe(
    switchMap(params => {
      const id = Number(params.get('id'));

      this.activeTab = 'users';
      this.selectedUser = null;
      this.userSearch = '';
      this.ticketSearch = '';
      this.statusFilter = '';
      this.priorityFilter = '';
      this.assignmentFilter = '';

      if (!Number.isSafeInteger(id) || id <= 0) {
        return of({
          ...this.emptyPage,
          error: 'Invalid organization ID.'
        });
      }

      return combineLatest({
  organizations: this.organizationService.getOrganizations(),

  users: this.organizationService.getOrganizationUsers(id),

  // Refresh tickets automatically every 15 seconds
  ticketResponse: timer(0, 15000).pipe(
    switchMap(() => this.organizationService.getAllTickets())
  ),

  teams: this.organizationService.getOrganizationTeams(id),

  kbResponse: this.organizationService.getKBArticles(id).pipe(
    catchError(error => {
      console.error('KB count API error:', error);
      return of([] as KBArticle[]);
    })
  )
}).pipe(
        map(({ organizations, users, ticketResponse, teams, kbResponse }): PageData => {
          const organization =
            organizations.find(item => item.id === id) ?? null;

          if (!organization) {
            return {
              ...this.emptyPage,
              error: 'Organization not found.'
            };
          }

         const organizationUsers = users;
          const organizationTickets = (
  ticketResponse.Data ?? []
).filter(ticket =>
  ticket.organization_name?.trim().toLowerCase() ===
  organization.name.trim().toLowerCase()
);
         const usernames: Record<number, string> = {};

           organizationUsers.forEach(user => {
            usernames[user.id] = user.username;
           });
          const userDetails: UserDetails[] = organizationUsers.map(user => {
            const raisedTickets = organizationTickets.filter(
              ticket => ticket.created_by_id === user.id
            );

            const assignedTickets = organizationTickets.filter(
              ticket => ticket.assigned_to === user.id
            );

            return {
              ...user,
              raisedTickets,
              assignedTickets,
              resolvedCount: assignedTickets.filter(
                ticket =>
                  ticket.status === 'Resolved' ||
                  ticket.status === 'Closed'
              ).length,
              pendingCount: assignedTickets.filter(
                ticket =>
                  !['Resolved', 'Closed', 'Invalid'].includes(ticket.status)
              ).length
            };
          });

          const ticketSummary =
            ticketResponse['Organization Breakdown']?.find(
              item => item['Organization ID'] === id
            );

          const totalKB = kbResponse.length;
          this.kbArticles = kbResponse;
          this.kbLoading = false;
          this.kbError = '';
          return {
            organization,
            users: userDetails,
            tickets: organizationTickets,
            teams,
            usernames,
            ticketStatuses: ticketSummary?.['Status Breakdown'] ?? {},
            ticketStatusOptions: ticketResponse.status_options ?? [],
            totalUsers: userDetails.length,
            totalTeams: teams.length,
            totalKB,
            totalTickets: organizationTickets.length,
            assignedTickets: organizationTickets.filter(
              ticket => ticket.assigned_to !== null
            ).length,
            unassignedTickets: organizationTickets.filter(
              ticket => ticket.assigned_to === null
            ).length,
            openTickets: organizationTickets.filter(
              ticket => ticket.status === 'Open'
            ).length,
            loading: false,
            error: ''
          };
        }),
        startWith({
          ...this.emptyPage,
          loading: true
        }),
        catchError(err => {
          console.error('Organization details error:', err);
          return of({
            ...this.emptyPage,
            error: 'Unable to load organization details.'
          });
        })
      );
    })
  );

  // USER SEARCH
  filterUsers(users: UserDetails[]): UserDetails[] {
    const search = this.userSearch.trim().toLowerCase();

    return users.filter(user =>
      [
        user.username,
        user.first_name,
        user.last_name,
        user.email,
        user.role
      ].join(' ').toLowerCase().includes(search)
    );
  }

  // USERS PAGINATION
  getPaginatedUsers(users: UserDetails[]): UserDetails[] {
    const filteredUsers = this.filterUsers(users);

    const startIndex =
      (this.usersCurrentPage - 1) * this.usersPageSize;

    return filteredUsers.slice(
      startIndex,
      startIndex + this.usersPageSize
    );
  }

  getUsersTotalPages(users: UserDetails[]): number {
    return Math.max(
      1,
      Math.ceil(this.filterUsers(users).length / this.usersPageSize)
    );
  }

  getUsersPageNumbers(users: UserDetails[]): number[] {
    return Array.from(
      { length: this.getUsersTotalPages(users) },
      (_, index) => index + 1
    );
  }

  getUsersStartItem(users: UserDetails[]): number {
    const total = this.filterUsers(users).length;

    return total === 0
      ? 0
      : (this.usersCurrentPage - 1) * this.usersPageSize + 1;
  }

  getUsersEndItem(users: UserDetails[]): number {
    return Math.min(
      this.usersCurrentPage * this.usersPageSize,
      this.filterUsers(users).length
    );
  }

  previousUsersPage(): void {
    if (this.usersCurrentPage > 1) {
      this.usersCurrentPage--;
    }
  }

  nextUsersPage(users: UserDetails[]): void {
    if (this.usersCurrentPage < this.getUsersTotalPages(users)) {
      this.usersCurrentPage++;
    }
  }

  goToUsersPage(page: number, users: UserDetails[]): void {
    if (page >= 1 && page <= this.getUsersTotalPages(users)) {
      this.usersCurrentPage = page;
    }
  }

  // TICKET FILTERING
  filterTickets(
    tickets: OrganizationTicket[],
    usernames: Record<number, string>
  ): OrganizationTicket[] {
    const search = this.ticketSearch.trim().toLowerCase();

    return tickets.filter(ticket => {
      const matchesSearch = [
        ticket.ticket_id,
        ticket.ticket_name,
        this.getUsername(ticket.created_by_id, usernames),
        this.getUsername(ticket.assigned_to, usernames)
      ].join(' ').toLowerCase().includes(search);

      const matchesStatus =
        !this.statusFilter || ticket.status === this.statusFilter;

      const matchesPriority =
        !this.priorityFilter || ticket.priority === this.priorityFilter;

      const matchesAssignment =
        !this.assignmentFilter ||
        (this.assignmentFilter === 'assigned' && ticket.assigned_to !== null) ||
        (this.assignmentFilter === 'unassigned' && ticket.assigned_to === null);

      return matchesSearch &&
        matchesStatus &&
        matchesPriority &&
        matchesAssignment;
    });
  }
  

  // TICKETS PAGINATION
  getPaginatedTickets(
    tickets: OrganizationTicket[],
    usernames: Record<number, string>
  ): OrganizationTicket[] {
    const filteredTickets = this.filterTickets(tickets, usernames);

    const startIndex =
      (this.ticketsCurrentPage - 1) * this.ticketsPageSize;

    return filteredTickets.slice(
      startIndex,
      startIndex + this.ticketsPageSize
    );
  }

  getTicketsTotalPages(
    tickets: OrganizationTicket[],
    usernames: Record<number, string>
  ): number {
    return Math.max(
      1,
      Math.ceil(
        this.filterTickets(tickets, usernames).length / this.ticketsPageSize
      )
    );
  }

  getTicketsPageNumbers(
    tickets: OrganizationTicket[],
    usernames: Record<number, string>
  ): number[] {
    return Array.from(
      { length: this.getTicketsTotalPages(tickets, usernames) },
      (_, index) => index + 1
    );
  }

  getTicketsStartItem(
    tickets: OrganizationTicket[],
    usernames: Record<number, string>
  ): number {
    const total = this.filterTickets(tickets, usernames).length;

    return total === 0
      ? 0
      : (this.ticketsCurrentPage - 1) * this.ticketsPageSize + 1;
  }

  getTicketsEndItem(
    tickets: OrganizationTicket[],
    usernames: Record<number, string>
  ): number {
    return Math.min(
      this.ticketsCurrentPage * this.ticketsPageSize,
      this.filterTickets(tickets, usernames).length
    );
  }

  previousTicketsPage(): void {
    if (this.ticketsCurrentPage > 1) {
      this.ticketsCurrentPage--;
    }
  }

  nextTicketsPage(
    tickets: OrganizationTicket[],
    usernames: Record<number, string>
  ): void {
    if (
      this.ticketsCurrentPage <
      this.getTicketsTotalPages(tickets, usernames)
    ) {
      this.ticketsCurrentPage++;
    }
  }

  goToTicketsPage(
    page: number,
    tickets: OrganizationTicket[],
    usernames: Record<number, string>
  ): void {
    if (
      page >= 1 &&
      page <= this.getTicketsTotalPages(tickets, usernames)
    ) {
      this.ticketsCurrentPage = page;
    }
  }

  // USERNAME
  getUsername(
    id: number | null,
    usernames: Record<number, string>
  ): string {
    if (id === null) {
      return '—';
    }

    return usernames[id] || `User #${id}`;
  }

  getTeamMembers(users: UserDetails[]): UserDetails[] {
    return users.filter(user => user.role === 'Team Member');
  }

  // TAB SWITCHING
  selectTab(tab: 'users' | 'tickets' | 'workload' | 'kb'): void {
    this.activeTab = tab;
    this.selectedUser = null;
  }

  // OPEN SELECTED USER DETAILS
  viewUser(user: UserDetails): void {
    this.activeTab = 'users';
    this.selectedUser = user;
  }

  // CLOSE USER DETAILS
  closeUser(): void {
    this.selectedUser = null;
  }

  // LOAD KB ARTICLES
  loadKBArticles(organizationId: number): void {
    this.kbLoading = true;
    this.kbError = '';
    this.kbArticles = [];
    this.selectedKBArticle = null;
    this.selectedKBVersion = null;
    this.kbVersions = [];
    this.kbSearch = '';
    this.kbCategoryFilter = '';
    this.kbStatusFilter = '';

    this.organizationService.getKBArticles(organizationId).subscribe({
      next: articles => {
        this.kbArticles = Array.isArray(articles) ? articles : [];
        this.kbLoading = false;

        console.log('KB Articles API response:', articles);
        console.log('KB Articles count:', this.kbArticles.length);
        console.log('Filtered KB Articles:', this.filteredKBArticles.length);

        this.cdr.detectChanges();
      },
      error: error => {
        console.error('KB Articles API error:', error);

        this.kbError =
          error.status === 401
            ? 'Session expired. Please login again.'
            : error.status === 403
              ? 'You do not have permission to view KB articles.'
              : 'Unable to load Knowledge Base articles.';

        this.kbLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  // OPEN KB TAB
openKB(organizationId: number): void {
  this.selectedUser = null;
  this.activeTab = 'kb';

  this.kbCurrentPage = 1;
  this.kbSearch = '';
  this.kbCategoryFilter = '';
  this.kbStatusFilter = '';

  this.loadKBCategories();
}
  getKBCount(status: string): number {
    return this.kbArticles.filter(
      article => (article.status || '').toLowerCase() === status.toLowerCase()
    ).length;
  }
// LOAD KB CATEGORIES FROM BACKEND
loadKBCategories(): void {

  // Already loaded ayithe API malli call avvadu
  if (this.kbCategoriesLoaded) {
    return;
  }

  this.organizationService.getKBCategories().subscribe({
    next: categories => {
      this.kbCategories = Array.isArray(categories)
        ? categories
        : [];

      // API successful ga load ayyindi
      this.kbCategoriesLoaded = true;

      this.cdr.detectChanges();
    },
    error: error => {
      console.error('KB Categories API error:', error);
      this.kbCategories = [];
      this.cdr.detectChanges();
    }
  });
}
  // SEARCH AND FILTER KB ARTICLES
  get filteredKBArticles(): KBArticle[] {
    const search = this.kbSearch.trim().toLowerCase();

    return this.kbArticles.filter(article => {
      const matchesSearch =
        !search ||
        (article.title || '').toLowerCase().includes(search) ||
        (article.summary || '').toLowerCase().includes(search);

      const matchesCategory =
        !this.kbCategoryFilter ||
        article.category === this.kbCategoryFilter;

      const matchesStatus =
        !this.kbStatusFilter ||
        article.status?.toLowerCase() === this.kbStatusFilter;

      return matchesSearch && matchesCategory && matchesStatus;
    });
  }

  get kbTotalPages(): number {
    return Math.max(
      1,
      Math.ceil(this.filteredKBArticles.length / this.kbPageSize)
    );
  }

  get paginatedKBArticles(): KBArticle[] {
    const startIndex =
      (this.kbCurrentPage - 1) * this.kbPageSize;

    return this.filteredKBArticles.slice(
      startIndex,
      startIndex + this.kbPageSize
    );
  }

  get kbPageNumbers(): number[] {
    return Array.from(
      { length: this.kbTotalPages },
      (_, index) => index + 1
    );
  }

  get kbStartItem(): number {
    return this.filteredKBArticles.length === 0
      ? 0
      : (this.kbCurrentPage - 1) * this.kbPageSize + 1;
  }

  get kbEndItem(): number {
    return Math.min(
      this.kbCurrentPage * this.kbPageSize,
      this.filteredKBArticles.length
    );
  }

  previousKBPage(): void {
    if (this.kbCurrentPage > 1) {
      this.kbCurrentPage--;
    }
  }

  nextKBPage(): void {
    if (this.kbCurrentPage < this.kbTotalPages) {
      this.kbCurrentPage++;
    }
  }

  goToKBPage(page: number): void {
    if (page >= 1 && page <= this.kbTotalPages) {
      this.kbCurrentPage = page;
    }
  }

  clearKBFilters(): void {
    this.kbSearch = '';
    this.kbCategoryFilter = '';
    this.kbStatusFilter = '';
  }
  clearTicketFilters(): void {
  this.ticketSearch = '';
  this.statusFilter = '';
  this.priorityFilter = '';
  this.assignmentFilter = '';
  this.ticketsCurrentPage = 1;
}

  // OPEN TICKETS TAB
  openTickets(assignment = '', status = ''): void {
    this.selectedUser = null;
    this.activeTab = 'tickets';
    this.assignmentFilter = assignment;
    this.statusFilter = status;
    this.priorityFilter = '';
    this.ticketSearch = '';
    this.ticketsCurrentPage = 1;
  }

  // TEAM TICKET DETAILS
  getTeamTickets(
    team: OrganizationTeam,
    tickets: OrganizationTicket[]
  ): OrganizationTicket[] {
    return tickets.filter(ticket => ticket.team === team.team_name);
  }

  getTeamAssignedCount(
    team: OrganizationTeam,
    tickets: OrganizationTicket[]
  ): number {
    return this.getTeamTickets(team, tickets).filter(
      ticket => ticket.assigned_to !== null
    ).length;
  }

  getTeamPendingCount(
    team: OrganizationTeam,
    tickets: OrganizationTicket[]
  ): number {
    return this.getTeamTickets(team, tickets).filter(
      ticket => !['Resolved', 'Closed', 'Invalid'].includes(ticket.status)
    ).length;
  }

  getTeamResolvedCount(
    team: OrganizationTeam,
    tickets: OrganizationTicket[]
  ): number {
    return this.getTeamTickets(team, tickets).filter(
      ticket => ['Resolved', 'Closed'].includes(ticket.status)
    ).length;
  }

  getMemberTeamTickets(
    memberId: number,
    team: OrganizationTeam,
    tickets: OrganizationTicket[]
  ): OrganizationTicket[] {
    return this.getTeamTickets(team, tickets).filter(
      ticket => ticket.assigned_to === memberId
    );
  }

  getMemberPendingCount(
    memberId: number,
    team: OrganizationTeam,
    tickets: OrganizationTicket[]
  ): number {
    return this.getMemberTeamTickets(memberId, team, tickets).filter(
      ticket => !['Resolved', 'Closed', 'Invalid'].includes(ticket.status)
    ).length;
  }

  getMemberResolvedCount(
    memberId: number,
    team: OrganizationTeam,
    tickets: OrganizationTicket[]
  ): number {
    return this.getMemberTeamTickets(memberId, team, tickets).filter(
      ticket => ['Resolved', 'Closed'].includes(ticket.status)
    ).length;
  }

  // OPEN KB ARTICLE
  openKBArticle(article: KBArticle, organizationId: number): void {
    this.selectedKBArticle = article;
    this.selectedKBVersion = null;
    this.kbVersions = [];
    this.kbVersionsLoading = true;
    this.kbVersionsError = '';

    this.organizationService.getKBArticle(
      article.id,
      organizationId
    ).subscribe({
      next: details => {
        this.selectedKBArticle = details;
        this.cdr.detectChanges();
      },
      error: error => {
        console.error('Article details error:', error);
        this.kbVersionsError = 'Unable to load complete article details.';
        this.cdr.detectChanges();
      }
    });

    this.organizationService.getKBVersions(
      article.id,
      organizationId
    ).subscribe({
      next: versions => {
       this.kbVersions = Array.isArray(versions)
  ? [...versions].sort(
      (a, b) => b.version_number - a.version_number
    )
  : [];
        this.kbVersionsLoading = false;

        console.log('KB Versions:', this.kbVersions);
        this.cdr.detectChanges();
      },
      error: error => {
        console.error('Article versions error:', error);
        this.kbVersionsError = 'Unable to load article versions.';
        this.kbVersionsLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  viewKBVersion(version: KBArticleVersion): void {
    this.selectedKBVersion = version;
  }

  viewCurrentKBArticle(): void {
    this.selectedKBVersion = null;
  }

  closeKBArticle(): void {
    this.selectedKBArticle = null;
    this.selectedKBVersion = null;
    this.kbVersions = [];
    this.kbVersionsError = '';
  }

  get displayedKBTitle(): string {
    return this.selectedKBVersion?.title ||
      this.selectedKBArticle?.title || '';
  }

  get displayedKBContent(): string {
    return this.selectedKBVersion?.content ||
      this.selectedKBArticle?.content || '';
  }

  get displayedKBSummary(): string {
    return this.selectedKBVersion?.summary ||
      this.selectedKBArticle?.summary || '';
  }
  get displayedKBCategory(): string {
  const value =
    this.selectedKBVersion?.category ||
    this.selectedKBArticle?.category ||
    '';

  return this.kbCategories.find(
    category => category.value === value
  )?.label || value || '—';
}

get displayedKBUpdatedAt(): string | null {
  return this.selectedKBVersion?.created_at ||
    this.selectedKBArticle?.updated_at ||
    null;
}

get displayedKBVersionNumber(): number | null {
  if (this.selectedKBVersion) {
    return this.selectedKBVersion.version_number;
  }

  if (!this.kbVersions.length) {
    return null;
  }

  return Math.max(
    ...this.kbVersions.map(version => version.version_number)
  );
}

getKBCategoryLabel(value: string | null | undefined): string {
  if (!value) return '—';

  return this.kbCategories.find(
    category => category.value === value
  )?.label || value;
}
}