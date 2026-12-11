
import {
  Component,
  OnInit,
  ChangeDetectorRef
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  Organization,
  OrganizationService
} from '../../services/organization';

import { RouterLink } from '@angular/router';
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

  // VIEW POPUP
  selectedOrganization: Organization | null = null;
  showViewModal = false;

  // EDIT POPUP
  selectedEditOrganization: Organization | null = null;
  showEditModal = false;

  editOrganizationName = '';
  editAiEnabled = false;
  editLoading = false;
  editError = '';

  constructor(
    private organizationService: OrganizationService,
    private changeDetectorRef: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadOrganizations();
  }

  // LOAD ORGANIZATIONS
  loadOrganizations(): void {

    this.loading = true;
    this.error = '';

    this.organizationService.getOrganizations().subscribe({

      next: (data: Organization[]) => {
        this.organizations = data;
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

  // SEARCH
  get filteredOrganizations(): Organization[] {

    const search = this.searchText.trim().toLowerCase();

    if (!search) {
      return this.organizations;
    }

    return this.organizations.filter(organization =>
      organization.name.toLowerCase().includes(search)
    );
  }

  // VIEW ORGANIZATION
  viewOrganization(organization: Organization): void {
    this.selectedOrganization = organization;
    this.showViewModal = true;
  }

  // CLOSE VIEW POPUP
  closeViewModal(): void {
    this.showViewModal = false;
    this.selectedOrganization = null;
  }

  // OPEN EDIT POPUP
  editOrganization(organization: Organization): void {

    this.selectedEditOrganization = organization;

    this.editOrganizationName = organization.name;
    this.editAiEnabled = organization.ai_enabled;

    this.editError = '';
    this.editLoading = false;

    this.showEditModal = true;
  }

  // CLOSE EDIT POPUP
  closeEditModal(): void {

    this.showEditModal = false;

    this.selectedEditOrganization = null;

    this.editOrganizationName = '';
    this.editAiEnabled = false;

    this.editError = '';
    this.editLoading = false;
  }

  // SAVE ORGANIZATION
  saveOrganization(): void {

    if (!this.selectedEditOrganization) {
      return;
    }

    const name = this.editOrganizationName.trim();

    if (!name) {
      this.editError = 'Organization name is required.';
      return;
    }

    this.editLoading = true;
    this.editError = '';

    // Preserve values before closing the modal
    const organizationId = this.selectedEditOrganization.id;
    const aiEnabled = this.editAiEnabled;

    const updateData = {
      name: name,
      ai_enabled: aiEnabled
    };

    this.organizationService
      .updateOrganization(organizationId, updateData)
      .subscribe({

        next: (response) => {

          console.log('Organization updated:', response);

          // Update local table data
          const organization = this.organizations.find(
            org => org.id === organizationId
          );

          if (organization) {
            organization.name = name;
            organization.ai_enabled = aiEnabled;
          }

          this.editLoading = false;

          this.closeEditModal();

          this.changeDetectorRef.detectChanges();

          Swal.fire({
            icon: 'success',
            title: 'Organization Updated',
            text: aiEnabled
              ? 'AI features have been enabled.'
              : 'AI features have been disabled.',
            timer: 1800,
            showConfirmButton: false
          });

        },

        error: (err: any) => {

          console.error('Organization update error:', err);

          this.editError =
            err?.error?.detail ||
            err?.error?.Error ||
            'Unable to update organization.';

          this.editLoading = false;
        }

      });
  }

  // DEACTIVATE ORGANIZATION
  deleteOrganization(organization: Organization): void {

    if (!organization.is_active) {

      Swal.fire({
        icon: 'info',
        title: 'Already Inactive',
        text: `${organization.name} is already inactive.`
      });

      return;
    }

    Swal.fire({
      icon: 'warning',
      title: 'Deactivate Organization?',
      text: `Are you sure you want to deactivate ${organization.name}?`,
      showCancelButton: true,
      confirmButtonText: 'Deactivate Organization',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#6b7280',
      reverseButtons: true
    }).then((result) => {

      if (!result.isConfirmed) {
        return;
      }

      this.organizationService.updateOrganization(
        organization.id,
        { is_active: false }
      ).subscribe({

        next: () => {

          organization.is_active = false;

          if (this.selectedOrganization?.id === organization.id) {
            this.selectedOrganization.is_active = false;
          }

          this.changeDetectorRef.detectChanges();

          Swal.fire({
            icon: 'success',
            title: 'Organization Deactivated',
            text: `${organization.name} has been deactivated successfully.`,
            timer: 1800,
            showConfirmButton: false
          });

        },

        error: (err: any) => {

          console.error('Organization deactivation failed:', err);

          Swal.fire({
            icon: 'error',
            title: 'Deactivation Failed',
            text: err?.error?.Error ||
              'Unable to deactivate organization.'
          });

        }

      });

    });
  }

}
