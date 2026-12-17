
import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';

import { CommonModule } from '@angular/common';
import {
  ActivatedRoute,
  Router
} from '@angular/router';

import {
  HttpClient
} from '@angular/common/http';

import {
  FormsModule
} from '@angular/forms';
import Swal from 'sweetalert2';

import {
  environment
} from '../../../../environments/environment';

import { AuthService } from '../../services/auth.service';
import { OrganizationContextService } from '../../services/organization-context.service';


// =========================================================
// KNOWLEDGE BASE ARTICLE
// =========================================================

interface KBArticle {

  id: number;

  title: string;

  content: string;

  summary?: string;

  category?: string;

  tags?: any;

  status?: string;

  published_at?: string | null;

  created_by?: any;

  updated_by?: any;

  created_at?: string;

  updated_at?: string;

  slug?: string;

  rendered_content?: string;
}


// =========================================================
// COMPONENT
// =========================================================

@Component({
  selector: 'app-knowledge-base-edit',

  standalone: true,

  imports: [
    CommonModule,
    FormsModule
  ],

  templateUrl: './knowledge-base-edit.html',

  styleUrl: './knowledge-base-edit.css'
})


export class KnowledgeBaseEdit implements OnInit {


  // =======================================================
  // ARTICLE
  // =======================================================

  article: KBArticle | null = null;


  // =======================================================
  // FORM
  // =======================================================

  title = '';

  summary = '';

  content = '';

  category = '';

  status = 'draft';

  private originalForm: { title: string; summary: string; content: string; category: string; status: string } | null = null;


  // =======================================================
  // PAGE STATE
  // =======================================================

  loading = true;

  saving = false;

  errorMessage = '';

  successMessage = '';


  // =======================================================
  // API
  // =======================================================

  private apiUrl =
    `${environment.apiUrl}/kb/articles/`;


  // =======================================================
  // CONSTRUCTOR
  // =======================================================

  constructor(

    private route: ActivatedRoute,

    private router: Router,

    private http: HttpClient,

    private cdr: ChangeDetectorRef,

    private authService: AuthService,

    private organizationContextService: OrganizationContextService

  ) {}


  // =======================================================
  // INIT
  // =======================================================

  ngOnInit(): void {

    const articleId =
      this.route.snapshot.paramMap.get('id');


    // console.log(
    //   'Edit Article ID:',
    //   articleId
    // );


    if (!articleId) {

      this.loading = false;

      this.errorMessage =
        'Article ID not found.';

      return;
    }
    this.loadArticle(articleId);

  }


  // =======================================================
  // LOAD ARTICLE
  // =======================================================

  loadArticle(articleId: string): void {

    this.loading = true;

    this.errorMessage = '';

    const currentUser = this.authService.getUser();

    const isSuperuser =
      currentUser?.is_superuser === true ||
      currentUser?.['Is Superuser'] === true ||
      currentUser?.['Is SuperUser'] === true;

    const organizationId =
      this.organizationContextService.getCurrentOrganizationId();

    if (isSuperuser && !organizationId) {
      this.loading = false;
      this.article = null;
      this.errorMessage =
        'Select an organization context to edit this Knowledge Base article.';
      this.cdr.detectChanges();
      return;
    }

    const url = isSuperuser
      ? `${this.apiUrl}${articleId}/?organization_id=${encodeURIComponent(String(organizationId))}`
      : `${this.apiUrl}${articleId}/`;


    // console.log(
    //   'Edit Article API URL:',
    //   url
    // );


    this.http
      .get<KBArticle>(url)
      .subscribe({

        // ===================================================
        // SUCCESS
        // ===================================================

        next: (response) => {

          // console.log(
          //   'Article loaded for editing:',
          //   response
          // );


          this.article = response;


          // -----------------------------------------------
          // Populate form
          // -----------------------------------------------

          this.title =
            response.title || '';


          this.summary =
            response.summary || '';


          this.content =
            response.content || '';


          this.category =
            response.category || '';


          this.status =
            response.status || 'draft';

          this.originalForm = this.getFormSnapshot();


          this.loading = false;

          this.errorMessage = '';

          this.cdr.detectChanges();

        },


        // ===================================================
        // ERROR
        // ===================================================

        error: (error) => {

          console.error(
            'Load article error:',
            error
          );


          this.loading = false;


          if (error.status === 401) {

            this.errorMessage =
              'Authentication failed. Please login again.';

          }

          else if (error.status === 403) {

            this.errorMessage =
              'You do not have permission to edit this article.';

          }

          else if (error.status === 404) {

            this.errorMessage =
              'Knowledge Base article not found.';

          }

          else if (error.status === 0) {

            this.errorMessage =
              'Unable to connect to the Knowledge Base API.';

          }

          else {

            this.errorMessage =
              `Unable to load article. Error: ${error.status}`;

          }


          this.cdr.detectChanges();

        }

      });

  }


  // =======================================================
  // SAVE ARTICLE
  // =======================================================

  async saveArticle(): Promise<void> {

    if (!this.article || this.saving) {
      return;
    }

    // -----------------------------------------------
    // Basic validation
    // -----------------------------------------------

    if (!this.title.trim()) {

      this.errorMessage =
        'Title is required.';

      return;
    }


    if (!this.content.trim()) {

      this.errorMessage =
        'Content is required.';

      return;
    }


    const currentForm = this.getFormSnapshot();
    if (this.originalForm && JSON.stringify(currentForm) === JSON.stringify(this.originalForm)) {
      await Swal.fire({
        icon: 'info',
        title: 'No changes detected',
        text: 'Make at least one change before saving the article.',
        confirmButtonText: 'OK'
      });
      return;
    }

    const confirmation = await Swal.fire({
      title: 'Save changes?',
      text: 'Are you sure you want to save the changes to this Knowledge Base article?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Yes, save changes',
      cancelButtonText: 'Cancel',
      reverseButtons: true,
      focusCancel: true
    });

    if (!confirmation.isConfirmed) {
      return;
    }

    this.saving = true;

    this.errorMessage = '';

    this.successMessage = '';


    const payload = {

      title: this.title.trim(),

      summary: this.summary.trim(),

      content: this.content,

      category: this.category.trim(),


      status: this.status

    };


    const currentUser = this.authService.getUser();

    const isSuperuser =
      currentUser?.is_superuser === true ||
      currentUser?.['Is Superuser'] === true ||
      currentUser?.['Is SuperUser'] === true;

    const organizationId =
      this.organizationContextService.getCurrentOrganizationId();

    if (isSuperuser && !organizationId) {
      this.saving = false;
      this.errorMessage =
        'Select an organization context before updating this article.';
      this.cdr.detectChanges();
      return;
    }

    const url = isSuperuser
      ? `${this.apiUrl}${this.article.id}/?organization_id=${encodeURIComponent(String(organizationId))}`
      : `${this.apiUrl}${this.article.id}/`;


    // console.log(
    //   'Updating Knowledge Base Article:',
    //   payload
    // );


    this.http
      .patch<any>(
        url,
        payload
      )
      .subscribe({

        // =================================================
        // SUCCESS
        // =================================================

        next: (response) => {

          // The API now returns the version number created inside the same
          // database transaction as the article update. Do not report success
          // unless that version was actually persisted.
          if (!response || !Number.isInteger(Number(response.version_number)) || Number(response.version_number) < 1) {
            this.saving = false;
            this.errorMessage = 'The article response did not confirm that a new version was saved. Please refresh and check version history.';
            this.cdr.detectChanges();
            Swal.fire({
              icon: 'error',
              title: 'Version was not confirmed',
              text: this.errorMessage,
              confirmButtonText: 'OK'
            });
            return;
          }

          this.saving = false;
          this.successMessage = `Article updated successfully. Version ${response.version_number} was saved.`;
          this.originalForm = this.getFormSnapshot();
          this.cdr.detectChanges();

          Swal.fire({
            icon: 'success',
            title: 'Changes saved',
            text: 'The Knowledge Base article was updated successfully.',
            confirmButtonText: 'OK'
          }).then(() => {
            this.router.navigate([
              '/knowledge-base',
              this.article?.id
            ]);
          });

        },


        // =================================================
        // ERROR
        // =================================================

        error: (error) => {

          console.error(
            'Update article error:',
            error
          );


          console.error(
            'Status:',
            error.status
          );


          console.error(
            'Error body:',
            error.error
          );


          this.saving = false;


          this.errorMessage =
            error.error?.detail ||
            error.error?.message ||
            'Unable to update the article.';

          this.cdr.detectChanges();
          Swal.fire({
            icon: 'error',
            title: 'Unable to save changes',
            text: this.errorMessage,
            confirmButtonText: 'OK'
          });

        }

      });

  }


  private getFormSnapshot(): { title: string; summary: string; content: string; category: string; status: string } {
    return {
      title: this.title.trim(),
      summary: this.summary.trim(),
      content: this.content,
      category: this.category.trim(),
      status: this.status
    };
  }


  // =======================================================
  // CANCEL
  // =======================================================

  cancelEdit(): void {

    if (!this.article) {

      this.router.navigate([
        '/knowledge-base'
      ]);

      return;
    }


    this.router.navigate([
      '/knowledge-base',
      this.article.id
    ]);

  }


  // =======================================================
  // CONVERT TAGS TO STRING
  // =======================================================

  convertTagsToString(
    tags: any
  ): string {

    if (!tags) {

      return '';
    }


    if (Array.isArray(tags)) {

      return tags.join(', ');

    }


    if (typeof tags === 'string') {

      return tags;

    }


    return '';

  }


  // =======================================================
  // CONVERT STRING TO TAGS
  // =======================================================

  convertStringToTags(
    tags: string
  ): string[] {

    if (!tags) {

      return [];
    }


    return tags
      .split(',')
      .map(
        tag => tag.trim()
      )
      .filter(
        tag => !!tag
      );

  }

}
