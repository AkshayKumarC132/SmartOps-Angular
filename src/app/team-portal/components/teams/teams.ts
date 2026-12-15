
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';

import { finalize } from 'rxjs';

import { TeamMemberDashboardService } from '../../services/team-member-dashboard.service';

interface TeamMember {
  user_id: number | string;
  name: string;
}

interface Team {
  id: number;
  team_name: string;
  description?: string;
  members: TeamMember[];
  member_count: number;
}

@Component({
  selector: 'app-team-member-teams-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './teams.html',
  styleUrl: './teams.css'
})
export class TeamMemberTeamsPage implements OnInit {

  teams: Team[] = [];
  searchText = '';
  selectedTeam: Team | null = null;

  membersLoading = false;
  membersError = '';

  loading = false;
  error = '';

  constructor(
    private readonly dashboardService: TeamMemberDashboardService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadTeams();
  }

  /**
   * Load the overview first to render the team cards,
   * then load /teams/ to get the real member counts
   * and member details.
   */
  loadTeams(): void {
  this.loading = true;
  this.error = '';

  this.dashboardService.getTeams()
    .pipe(
      finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      })
    )
    .subscribe({
      next: (response: any) => {
        const data = response?.Data ?? response?.data ?? response;

        const rawTeams = Array.isArray(data)
          ? data
          : data?.results ?? data?.teams ?? data?.team_list ?? [];

        const teamList = Array.isArray(rawTeams)
          ? rawTeams
          : Array.isArray(rawTeams?.results)
            ? rawTeams.results
            : [];

        this.teams = teamList.map((team: any, index: number) => {
          const memberDetails = Array.isArray(team?.team_member_details)
            ? team.team_member_details
            : [];

          const rawMembers = memberDetails.length
            ? memberDetails
            : Array.isArray(team?.team_members)
              ? team.team_members
              : Array.isArray(team?.members)
                ? team.members
                : [];

          const members: TeamMember[] = rawMembers.map((member: any) => {
            const user = member?.user ?? member?.member ?? member;

            const firstName = user?.first_name ?? '';
            const lastName = user?.last_name ?? '';
            const fullName = `${firstName} ${lastName}`.trim();

            return {
              user_id: user?.user_id ?? user?.id ?? member?.user_id ?? member?.id ?? '—',
              name:
                fullName ||
                user?.name ||
                user?.username ||
                user?.email ||
                'Unnamed user'
            };
          });

          return {
            id: Number(team?.id ?? team?.team_id ?? index),
            team_name: team?.team_name ?? team?.name ?? team?.team ?? 'Unnamed Team',
            description: team?.description ?? '',
            members,
            member_count: members.length
          };
        });

        this.cdr.detectChanges();
      },
      error: (error: any) => {
        console.error('Teams API error:', error);
        this.teams = [];
        this.error =
          error?.error?.detail ||
          'Unable to load your teams.';
      }
    });
}

  get filteredTeams(): Team[] {
    const query = this.searchText.trim().toLowerCase();
    if (!query) return this.teams;
    return this.teams.filter(team =>
      team.team_name.toLowerCase().includes(query) ||
      (team.description || '').toLowerCase().includes(query) ||
      team.members.some(member => member.name.toLowerCase().includes(query))
    );
  }

  clearSearch(): void { this.searchText = ''; }

  /**
   * Supports API responses that are:
   * - an array
   * - { data: [...] }
   * - { Data: [...] }
   * - { results: [...] }
   * - { teams: [...] }
   */
  private extractTeams(response: any): any[] {
    const data =
      response?.Data ??
      response?.data ??
      response;

    const rawTeams = Array.isArray(data)
      ? data
      : data?.results ??
        data?.teams ??
        data?.team_list ??
        data?.teamList ??
        [];

    if (Array.isArray(rawTeams)) {
      return rawTeams;
    }

    if (Array.isArray(rawTeams?.results)) {
      return rawTeams.results;
    }

    return [];
  }

  /**
   * Your API returns team_member_details with user
   * objects containing id, first_name and last_name.
   */
  private mapTeamMembers(apiTeam: any): TeamMember[] {
    const rawMembers =
      apiTeam?.team_member_details ??
      apiTeam?.members ??
      apiTeam?.team_members ??
      apiTeam?.member_list ??
      apiTeam?.users ??
      [];

    const memberList = Array.isArray(rawMembers)
      ? rawMembers
      : Array.isArray(rawMembers?.results)
        ? rawMembers.results
        : [];

    return memberList.map((member: any): TeamMember => {
      const user =
        member?.user ??
        member?.member ??
        member;

      const userId =
        user?.user_id ??
        user?.id ??
        member?.user_id ??
        member?.id ??
        '—';

      const firstName =
        user?.first_name ??
        member?.first_name ??
        '';

      const lastName =
        user?.last_name ??
        member?.last_name ??
        '';

      const fullName =
        `${firstName} ${lastName}`.trim();

      return {
        user_id: userId,
        name:
          fullName ||
          user?.name ||
          user?.username ||
          user?.email ||
          member?.name ||
          member?.username ||
          (userId !== '—' ? `User ${userId}` : 'Unnamed user')
      };
    });
  }

  /**
   * Member details and count are already loaded when
   * the page opens, so the popup can use the selected
   * team directly without another API request.
   */
  openTeamMembers(team: Team): void {
    this.selectedTeam = team;
    this.membersLoading = false;
    this.membersError = '';
  }

  closeTeamMembers(): void {
    this.selectedTeam = null;
    this.membersLoading = false;
    this.membersError = '';
  }

  trackByTeamId(index: number, team: Team): number {
    return team.id;
  }
}
