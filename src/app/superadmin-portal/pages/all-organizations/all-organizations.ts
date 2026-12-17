import {
  Component,
  OnInit,
  ChangeDetectorRef
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import {
  Organization,
  OrganizationService
} from '../../services/organization';

import Swal from 'sweetalert2';

@Component({
  selector: 'app-all-organizations',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink
  ],
  templateUrl: './all-organizations.html',
  styleUrl: './all-organizations.css'
})
export class AllOrganizations implements OnInit {

  organizations: Organization[] = [];

  searchText = '';
  loading = false;
  error = '';

  selectedOrganization: Organization | null = null;
  showViewModal = false;

  selectedEditOrganization: Organization | null = null;
  showEditModal = false;

  editOrganizationName = '';
  editAiEnabled = false;
  editIsActive = true;

  editLoading = false;
  editError = '';
  // =====================================
// PAGINATION
// =====================================

currentPage = 1;
pageSize = 10;

get totalPages(): number {
  return Math.ceil(
    this.filteredOrganizations.length / this.pageSize
  );
}

get paginatedOrganizations(): Organization[] {
  const startIndex = (this.currentPage - 1) * this.pageSize;

  return this.filteredOrganizations.slice(
    startIndex,
    startIndex + this.pageSize
  );
}

get pageNumbers(): number[] {
  return Array.from(
    { length: this.totalPages },
    (_, index) => index + 1
  );
}

get startRecord(): number {
  return this.filteredOrganizations.length === 0
    ? 0
    : (this.currentPage - 1) * this.pageSize + 1;
}

get endRecord(): number {
  return Math.min(
    this.currentPage * this.pageSize,
    this.filteredOrganizations.length
  );
}

onSearchChange(): void {
  this.currentPage = 1;
}

goToPage(page: number): void {
  if (page >= 1 && page <= this.totalPages) {
    this.currentPage = page;
  }
}

previousPage(): void {
  this.goToPage(this.currentPage - 1);
}

nextPage(): void {
  this.goToPage(this.currentPage + 1);
}

  constructor(
    private organizationService: OrganizationService,
    private changeDetectorRef: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadOrganizations();
  }

  // =====================================
  // LOAD ORGANIZATIONS
  // =====================================

  loadOrganizations(): void {

    this.loading = true;
    this.error = '';

    this.organizationService.getOrganizations().subscribe({

      next: (data: Organization[]) => {

        this.organizations = data;
        this.currentPage = 1;
        this.loading = false;

        this.changeDetectorRef.detectChanges();
      },

      error: (err: any) => {

        console.error('Failed to load organizations:', err);

        this.error =
          err?.error?.detail ||
          'Unable to load organizations. Please try again.';

        this.loading = false;

        this.changeDetectorRef.detectChanges();
      }

    });
  }

  // =====================================
  // SEARCH ORGANIZATIONS
  // =====================================

  get filteredOrganizations(): Organization[] {

    const search = this.searchText.trim().toLowerCase();

    if (!search) {
      return this.organizations;
    }

    return this.organizations.filter(organization =>
      organization.name.toLowerCase().includes(search)
    );
  }

  // =====================================
  // VIEW ORGANIZATION
  // =====================================

  viewOrganization(organization: Organization): void {

    this.selectedOrganization = organization;

    this.showViewModal = true;
  }

  closeViewModal(): void {

    this.showViewModal = false;

    this.selectedOrganization = null;
  }

  // =====================================
  // EDIT ORGANIZATION
  // =====================================

  editOrganization(organization: Organization): void {

    this.selectedEditOrganization = organization;

    // Load existing backend values
    this.editOrganizationName = organization.name;
    this.editAiEnabled = organization.ai_enabled;
    this.editIsActive = organization.is_active;

    this.editError = '';
    this.editLoading = false;

    this.showEditModal = true;
  }

  // =====================================
  // CLOSE EDIT POPUP
  // =====================================

  closeEditModal(): void {

    this.showEditModal = false;

    this.selectedEditOrganization = null;

    this.editOrganizationName = '';
    this.editAiEnabled = false;
    this.editIsActive = true;

    this.editError = '';
    this.editLoading = false;
  }

  // =====================================
  // SAVE ORGANIZATION
  // =====================================

  saveOrganization(): void {

    if (!this.selectedEditOrganization || this.editLoading) {
      return;
    }

    const name = this.editOrganizationName.trim();

    if (!name) {

      this.editError = 'Organization name is required.';

      return;
    }

    const organizationId = this.selectedEditOrganization.id;

    // Send updated values to existing PATCH API
    const updateData = {
      name: name,
      ai_enabled: this.editAiEnabled,
      is_active: this.editIsActive
    };

    this.editLoading = true;
    this.editError = '';

    this.organizationService
      .updateOrganization(organizationId, updateData)
      .subscribe({

        next: (response) => {

          console.log('Organization updated:', response);

          this.editLoading = false;

          this.closeEditModal();

          // Reload latest values from backend
          this.loadOrganizations();

          Swal.fire({
            icon: 'success',
            title: 'Organization Updated',
            text: 'Organization details and access settings updated successfully.',
            timer: 1800,
            showConfirmButton: false
          });

        },

        error: (err: any) => {

          console.error('Organization update error:', err);

          this.editError =
            err?.error?.detail ||
            err?.error?.message ||
            err?.error?.Error ||
            'Unable to update organization. Please try again.';

          this.editLoading = false;

          this.changeDetectorRef.detectChanges();
        }

      });
  }

}