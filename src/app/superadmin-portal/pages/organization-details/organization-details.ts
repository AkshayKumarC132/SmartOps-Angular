import { Component, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin, switchMap, map, catchError, startWith, of } from 'rxjs';
import { Organization, OrganizationService, OrganizationUser, OrganizationTicket, OrganizationTeam, KBArticle, KBArticleVersion } from '../../services/organization';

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
  imports: [CommonModule,FormsModule,RouterLink],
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

  selectedUser: UserDetails | null = null;

  // Knowledge Base variables
  kbArticles: KBArticle[] = [];
  kbLoading = false;
  kbError = '';

  kbSearch = '';
  kbStatusFilter = '';
  kbCategoryFilter = '';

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

  // Load organization, users and tickets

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

      return forkJoin({

        organizations:
          this.organizationService.getOrganizations(),

        users:
          this.organizationService.getUsers(),

        ticketResponse:
          this.organizationService.getAllTickets(),
        teams:
          this.organizationService.getOrganizationTeams(id),

        kbResponse:
          this.organizationService.getKBArticles(id).pipe(
            catchError(error => {
              console.error('KB count API error:', error);
              return of([] as KBArticle[]);
            })
          )

      }).pipe(

        map(({ organizations, users, ticketResponse, teams, kbResponse }): PageData => {

          // Selected organization

          const organization = organizations.find(
            item => item.id === id
          ) ?? null;

          if (!organization) {
            return {
              ...this.emptyPage,
              error: 'Organization not found.'
            };
          }

          // Users API response

          const allUsers = Array.isArray(users)
            ? users
            : users.results;

          const organizationUsers = allUsers.filter(
            user => user.organization_id === id
          );

          // Selected organization tickets

          const organizationTickets = ticketResponse.Data.filter(
            ticket => ticket.organization_id === id
          );

          const usernames: Record<number, string> = {};

          allUsers.forEach(user => {
            usernames[user.id] = user.username;
          });

          // User-wise raised and assigned tickets

          const userDetails: UserDetails[] =
            organizationUsers.map(user => {

              const raisedTickets =
                organizationTickets.filter(
                  ticket => ticket.created_by_id === user.id
                );

              const assignedTickets =
                organizationTickets.filter(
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
                    !['Resolved', 'Closed', 'Invalid']
                      .includes(ticket.status)
                ).length
              };

            });

          // Ticket status summary

          const ticketSummary =
            ticketResponse['Organization Breakdown'].find(
              item => item['Organization ID'] === id
            );

          // Total KB articles for this organization
          const kbArticleList: KBArticle[] = Array.isArray(kbResponse)
            ? kbResponse
            : (kbResponse?.results ?? []);

          const totalKB = kbArticleList.length;

          return {
            organization,
            users: userDetails,
            tickets: organizationTickets,
            teams: teams,
            usernames,

            ticketStatuses:
              ticketSummary?.['Status Breakdown'] ?? {},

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

  // Search users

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

  // Search and filter tickets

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
        !this.statusFilter ||
        ticket.status === this.statusFilter;

      const matchesPriority =
        !this.priorityFilter ||
        ticket.priority === this.priorityFilter;

      const matchesAssignment =
        !this.assignmentFilter ||
        (
          this.assignmentFilter === 'assigned' &&
          ticket.assigned_to !== null
        ) ||
        (
          this.assignmentFilter === 'unassigned' &&
          ticket.assigned_to === null
        );

      return matchesSearch &&
        matchesStatus &&
        matchesPriority &&
        matchesAssignment;

    });

  }

  // Get username from user ID

  getUsername(
    id: number | null,
    usernames: Record<number, string>
  ): string {

    if (id === null) {
      return '—';
    }

    return usernames[id] || `User #${id}`;

  }

  // Get team members

  getTeamMembers(users: UserDetails[]): UserDetails[] {

    return users.filter(
      user => user.role === 'Team Member'
    );

  }

  // Open user information popup

  viewUser(user: UserDetails): void {

    this.selectedUser = user;

  }

  // Close user information popup

  closeUser(): void {

    this.selectedUser = null;

  }


  // Load KB Articles for selected organization
  loadKBArticles(organizationId: number): void {
    this.kbLoading = true;
    this.kbError = '';
    this.kbArticles = [];
    this.selectedKBArticle = null;
    this.kbVersions = [];

    this.organizationService.getKBArticles(organizationId).subscribe({
      next: (response) => {
        this.kbArticles = Array.isArray(response)
          ? response
          : response.results;

        this.kbLoading = false;

        console.log('KB Articles loaded:', this.kbArticles);

        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('KB Articles API error:', error);

        this.kbError = 'Unable to load Knowledge Base articles.';
        this.kbLoading = false;

        this.cdr.detectChanges();
      }
    });
  }

// Open KB Tab and Load Articles
openKB(organizationId: number): void {
  this.activeTab = 'kb';
  this.loadKBArticles(organizationId);
}
// Get article count by status
getKBCount(status: string): number {
  return this.kbArticles.filter(
    article => article.status?.toLowerCase() === status
  ).length;
}

// Get unique article categories
get kbCategories(): string[] {
  return [...new Set(
    this.kbArticles
      .map(article => article.category)
      .filter(category => !!category)
  )].sort();
}

// Search and filter KB articles
get filteredKBArticles(): KBArticle[] {
  const search = this.kbSearch.trim().toLowerCase();

  return this.kbArticles.filter(article => {
    const matchesSearch =
      !search ||
      article.title.toLowerCase().includes(search) ||
      (article.summary || '').toLowerCase().includes(search);

    const matchesCategory =
      !this.kbCategoryFilter ||
      article.category === this.kbCategoryFilter;

    const matchesStatus =
      !this.kbStatusFilter ||
      article.status.toLowerCase() === this.kbStatusFilter;

    return matchesSearch && matchesCategory && matchesStatus;
  });
}

// Clear KB filters
clearKBFilters(): void {
  this.kbSearch = '';
  this.kbCategoryFilter = '';
  this.kbStatusFilter = '';
}
  // Open tickets tab with filter

  openTickets(assignment = '', status = ''): void {

    this.activeTab = 'tickets';

    this.assignmentFilter = assignment;
    this.statusFilter = status;
    this.priorityFilter = '';
    this.ticketSearch = '';

  }
   getTeamTickets(
    team: OrganizationTeam,
    tickets: OrganizationTicket[]
  ): OrganizationTicket[] {
    return tickets.filter(
      ticket => ticket.team === team.team_name
    );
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

  // Open selected KB article and load its version history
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
      next: (details) => {
        this.selectedKBArticle = details;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Article details error:', error);
        this.kbVersionsError = 'Unable to load complete article details.';
      }
    });

    this.organizationService.getKBVersions(
      article.id,
      organizationId
    ).subscribe({
      next: (response) => {
        this.kbVersions = Array.isArray(response)
          ? response
          : response.results;

        this.kbVersionsLoading = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Article versions error:', error);
        this.kbVersionsError = 'Unable to load article versions.';
        this.kbVersionsLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  // View a previous version
  viewKBVersion(version: KBArticleVersion): void {
    this.selectedKBVersion = version;
  }

  // Return to current article content
  viewCurrentKBArticle(): void {
    this.selectedKBVersion = null;
  }

  // Close article details and return to article list
  closeKBArticle(): void {
    this.selectedKBArticle = null;
    this.selectedKBVersion = null;
    this.kbVersions = [];
    this.kbVersionsError = '';
  }

  // Get displayed article title
  get displayedKBTitle(): string {
    return this.selectedKBVersion?.title ||
      this.selectedKBArticle?.title || '';
  }

  // Get displayed article content
  get displayedKBContent(): string {
    return this.selectedKBVersion?.content ||
      this.selectedKBArticle?.content || '';
  }

  // Get displayed summary
  get displayedKBSummary(): string {
    return this.selectedKBVersion?.summary ||
      this.selectedKBArticle?.summary || '';
  }

}
