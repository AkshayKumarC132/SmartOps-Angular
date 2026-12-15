
import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../services/auth.service';
import { OrganizationContextService } from '../../services/organization-context.service';
import Swal from 'sweetalert2';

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
  helpful_count?: number;
  not_helpful_count?: number;
  current_user_feedback?: 'like' | 'dislike' | null;
}

interface KBArticleVersion {
  id?: number;
  version_number: number;
  title: string;
  content: string;
  summary?: string;
  category?: string;
  tags?: any;
  status?: string;
  changed_by?: any;
  created_at?: string;
}

@Component({
  selector: 'app-knowledge-base-details',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './knowledge-base-details.html',
  styleUrl: './knowledge-base-details.css'
})
export class KnowledgeBaseDetails implements OnInit {

  article: KBArticle | null = null;

  loading = true;
  errorMessage = '';
  unpublishing = false;
  publishing = false;

  feedback: 'like' | 'dislike' | null = null;
  feedbackSubmitted = false;
  feedbackSubmitting = false;

  // VERSION HISTORY
  versions: KBArticleVersion[] = [];
  versionsLoading = false;
  versionsError = '';
  versionsModalOpen = false;
  selectedVersion: KBArticleVersion | null = null;
  restoringVersion = false;

  private apiUrl = `${environment.apiUrl}/kb/articles/`;

  /**
   * Build article URLs using the selected organization for superusers.
   *
   * The backend intentionally scopes superuser KB queries by the
   * organization_id query parameter. Normal tenant users continue to
   * use their authenticated organization without an extra parameter.
   */
  private articleUrl(articleId: number | string, actionPath = ''): string {
    const currentUser = this.authService.getUser();

    const isSuperuser =
      currentUser?.is_superuser === true ||
      currentUser?.['Is Superuser'] === true ||
      currentUser?.['Is SuperUser'] === true;

    const baseUrl = `${this.apiUrl}${articleId}/${actionPath}`;

    if (!isSuperuser) {
      return baseUrl;
    }

    const organizationId =
      this.organizationContextService.getCurrentOrganizationId();

    if (!organizationId) {
      throw new Error(
        'Select an organization context to access this Knowledge Base article.'
      );
    }

    const separator = baseUrl.includes('?') ? '&' : '?';

    return `${baseUrl}${separator}organization_id=${encodeURIComponent(organizationId)}`;
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private http: HttpClient,
    private cdr: ChangeDetectorRef,
    private authService: AuthService,
    private organizationContextService: OrganizationContextService
  ) {}

  ngOnInit(): void {
    const articleId = this.route.snapshot.paramMap.get('id');

    if (!articleId) {
      this.loading = false;
      this.errorMessage = 'Article ID not found.';
      this.cdr.detectChanges();
      return;
    }

    this.loadArticle(articleId);
  }

  loadArticle(articleId: string): void {
    this.loading = true;
    this.errorMessage = '';

    let url: string;
    try {
      url = this.articleUrl(articleId);
    } catch (error) {
      this.loading = false;
      this.article = null;
      this.errorMessage = error instanceof Error ? error.message : 'Unable to determine the selected organization.';
      this.cdr.detectChanges();
      return;
    }

    this.http.get<KBArticle>(url).subscribe({
      next: (response) => {
        this.article = response;

        this.feedback = response.current_user_feedback ?? null;

        this.feedbackSubmitted =
          response.current_user_feedback === 'like' ||
          response.current_user_feedback === 'dislike';

        this.loading = false;
        this.errorMessage = '';

        this.cdr.detectChanges();
      },

      error: (error) => {
        console.error('Knowledge Base Article API Error:', error);

        this.loading = false;
        this.article = null;

        if (error.status === 401) {
          this.errorMessage =
            'Authentication failed. Please login again.';
        } else if (error.status === 403) {
          this.errorMessage =
            'You do not have permission to view this article.';
        } else if (error.status === 404) {
          this.errorMessage = 'Knowledge Base article not found.';
        } else if (error.status === 0) {
          this.errorMessage =
            'Unable to connect to the Knowledge Base API.';
        } else {
          this.errorMessage =
            `Unable to load article. Error: ${error.status}`;
        }

        this.cdr.detectChanges();
      }
    });
  }

  // =======================================================
  // VERSION HISTORY
  // =======================================================

  openVersionHistory(): void {
    if (!this.article) {
      return;
    }

    this.versionsModalOpen = true;
    this.versionsLoading = true;
    this.versionsError = '';
    this.selectedVersion = null;
    this.versions = [];

    let url: string;
    try {
      url = this.articleUrl(this.article.id, 'versions/');
    } catch (error) {
      this.versionsLoading = false;
      this.versionsError = error instanceof Error ? error.message : 'Unable to determine the selected organization.';
      this.cdr.detectChanges();
      return;
    }

    this.http.get<any>(url).subscribe({
      next: (response) => {
        if (Array.isArray(response)) {
          this.versions = response;
        } else if (Array.isArray(response?.results)) {
          this.versions = response.results;
        } else if (Array.isArray(response?.versions)) {
          this.versions = response.versions;
        } else {
          this.versions = [];
        }

        this.versions.sort(
          (a, b) => b.version_number - a.version_number
        );

        this.versionsLoading = false;

        if (this.versions.length > 0) {
          this.selectedVersion = this.versions[0];
        }

        this.cdr.detectChanges();
      },

      error: (error) => {
        console.error('Version history error:', error);

        this.versionsLoading = false;
        this.versionsError =
          error.error?.detail ||
          'Unable to load version history.';

        this.cdr.detectChanges();
      }
    });
  }

  closeVersionHistory(): void {
    this.versionsModalOpen = false;
    this.selectedVersion = null;
  }

  selectVersion(version: KBArticleVersion): void {
    this.selectedVersion = version;
  }

  // =======================================================
  // RESTORE VERSION
  // =======================================================

  async restoreVersion(version: KBArticleVersion): Promise<void> {
    if (!this.article || this.restoringVersion) {
      return;
    }

    const confirmation = await Swal.fire({
      title: `Restore Version ${version.version_number}?`,
      text: 'The selected version will become the current article content. The current content will remain in version history.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Restore Version',
      cancelButtonText: 'Cancel',
      reverseButtons: true,
      confirmButtonColor: '#239f99',
      cancelButtonColor: '#6b7280'
    });

    if (!confirmation.isConfirmed) {
      return;
    }

    this.restoringVersion = true;

    let url: string;
    try {
      url = this.articleUrl(this.article.id, 'restore/');
    } catch (error) {
      this.restoringVersion = false;
      this.versionsError = error instanceof Error ? error.message : 'Unable to determine the selected organization.';
      this.cdr.detectChanges();
      return;
    }

    const payload = {
      version_number: version.version_number
    };

    this.http.post<any>(url, payload).subscribe({
      next: (response) => {
        this.restoringVersion = false;
        this.versionsModalOpen = false;

        const articleId = String(this.article?.id);

        this.cdr.detectChanges();

        void Swal.fire({
          title: 'Version Restored!',
          text: `Version ${version.version_number} has been restored successfully.`,
          icon: 'success',
          confirmButtonColor: '#239f99'
        }).then(() => {
          this.loadArticle(articleId);
        });
      },

      error: (error) => {
        console.error('Restore version error:', error);

        this.restoringVersion = false;
        this.cdr.detectChanges();

        void Swal.fire({
          title: 'Restore Failed',
          text:
            error.error?.detail ||
            error.error?.message ||
            'Unable to restore this version.',
          icon: 'error',
          confirmButtonColor: '#d33'
        });
      }
    });
  }

  formatVersionDate(date: string | null | undefined): string {
    if (!date) {
      return 'Unknown date';
    }

    const parsedDate = new Date(date);

    if (isNaN(parsedDate.getTime())) {
      return 'Unknown date';
    }

    return parsedDate.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  getVersionAuthor(version: KBArticleVersion): string {
    const author = version.changed_by;

    if (!author) {
      return 'Unknown';
    }

    if (typeof author === 'string') {
      return author;
    }

    if (typeof author === 'object') {
      return (
        author.username ||
        author.email ||
        author.name ||
        'Unknown'
      );
    }

    return 'Unknown';
  }

  // =======================================================
  // BACK
  // =======================================================

  goBack(): void {
    this.router.navigate(['/knowledge-base']);
  }

  // =======================================================
  // EDIT ARTICLE
  // =======================================================

  editArticle(): void {
    if (!this.article) {
      return;
    }

    this.router.navigate([
      '/knowledge-base',
      this.article.id,
      'edit'
    ]);
  }

  // =======================================================
  // PUBLISHED STATUS
  // =======================================================

  isPublished(): boolean {
    if (!this.article?.status) {
      return false;
    }

    const status = this.article.status
      .toLowerCase()
      .replace(/[\s-]/g, '_');

    return status === 'published' || status === 'publish';
  }

  // =======================================================
  // DRAFT STATUS
  // =======================================================

  isDraft(): boolean {
    if (!this.article?.status) {
      return false;
    }

    const status = this.article.status
      .toLowerCase()
      .replace(/[\s-]/g, '_');

    return status === 'draft';
  }

  // =======================================================
  // UNPUBLISH
  // =======================================================

  async unpublishArticle(): Promise<void> {
    if (
      !this.article ||
      this.unpublishing ||
      this.publishing
    ) {
      return;
    }

    const result = await Swal.fire({
      title: 'Unpublish article?',
      text: 'Are you sure you want to unpublish this article? It will be moved to Draft.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Unpublish',
      cancelButtonText: 'Cancel',
      reverseButtons: true,
      focusCancel: true,
      confirmButtonColor: '#239f99',
      cancelButtonColor: '#6b7280'
    });

    if (!result.isConfirmed) {
      return;
    }

    this.unpublishing = true;

    const articleId = this.article.id;
    let url: string;
    try {
      url = this.articleUrl(articleId);
    } catch (error) {
      this.unpublishing = false;
      this.cdr.detectChanges();
      void Swal.fire({ title: 'Unpublish failed', text: error instanceof Error ? error.message : 'Unable to determine the selected organization.', icon: 'error' });
      return;
    }

    this.http.patch<any>(url, {
      status: 'draft'
    }).subscribe({
      next: (response) => {
        this.unpublishing = false;

        if (this.article) {
          this.article = {
            ...this.article,
            ...(response || {}),
            status: 'draft',
            published_at: null
          };
        }

        this.cdr.detectChanges();

        void Swal.fire({
          title: 'Article unpublished!',
          text: 'Article unpublished successfully. It is now a Draft.',
          icon: 'success',
          confirmButtonText: 'OK',
          confirmButtonColor: '#239f99'
        });
      },

      error: (error) => {
        console.error('Unpublish article error:', error);

        this.unpublishing = false;

        this.cdr.detectChanges();

        void Swal.fire({
          title: 'Unpublish failed',
          text:
            error.error?.detail ||
            error.error?.message ||
            'Unable to unpublish the article.',
          icon: 'error',
          confirmButtonText: 'OK',
          confirmButtonColor: '#d33'
        });
      }
    });
  }

  // =======================================================
  // PUBLISH
  // =======================================================

  async publishArticle(): Promise<void> {
    if (
      !this.article ||
      this.publishing ||
      this.unpublishing
    ) {
      return;
    }

    const result = await Swal.fire({
      title: 'Publish article?',
      text: 'Are you sure you want to publish this article?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Publish',
      cancelButtonText: 'Cancel',
      reverseButtons: true,
      focusCancel: true,
      confirmButtonColor: '#239f99',
      cancelButtonColor: '#6b7280'
    });

    if (!result.isConfirmed) {
      return;
    }

    this.publishing = true;

    const articleId = this.article.id;
    let url: string;
    try {
      url = this.articleUrl(articleId);
    } catch (error) {
      this.publishing = false;
      this.cdr.detectChanges();
      void Swal.fire({ title: 'Publish failed', text: error instanceof Error ? error.message : 'Unable to determine the selected organization.', icon: 'error' });
      return;
    }

    this.http.patch<any>(url, {
      status: 'published'
    }).subscribe({
      next: (response) => {
        this.publishing = false;

        if (this.article) {
          this.article = {
            ...this.article,
            ...response,
            status: 'published',
            published_at:
              response?.published_at ??
              this.article.published_at ??
              new Date().toISOString()
          };
        }

        this.cdr.detectChanges();

        void Swal.fire({
          title: 'Article published!',
          text: 'Article published successfully.',
          icon: 'success',
          confirmButtonText: 'OK',
          confirmButtonColor: '#239f99'
        });
      },

      error: (error) => {
        console.error('Publish article error:', error);

        this.publishing = false;

        this.cdr.detectChanges();

        void Swal.fire({
          title: 'Publish failed',
          text:
            error.error?.detail ||
            error.error?.message ||
            'Unable to publish the article.',
          icon: 'error',
          confirmButtonText: 'OK',
          confirmButtonColor: '#d33'
        });
      }
    });
  }

  // =======================================================
  // FEEDBACK
  // =======================================================

  submitFeedback(type: 'like' | 'dislike'): void {
    if (
      !this.article ||
      this.feedbackSubmitted ||
      this.feedbackSubmitting
    ) {
      return;
    }

    const articleId = this.article.id;
    let url: string;
    try {
      url = this.articleUrl(articleId, 'feedback/');
    } catch (error) {
      this.feedbackSubmitting = false;
      this.cdr.detectChanges();
      void Swal.fire({ title: 'Feedback Failed', text: error instanceof Error ? error.message : 'Unable to determine the selected organization.', icon: 'error' });
      return;
    }

    const payload = {
      is_helpful: type === 'like',
      feedback_type: type === 'like'
        ? 'helpful'
        : 'incomplete',
      remarks: ''
    };

    this.feedbackSubmitting = true;

    this.http.post<any>(url, payload).subscribe({
      next: () => {
        this.feedback = type;
        this.feedbackSubmitted = true;
        this.feedbackSubmitting = false;

        this.cdr.detectChanges();

        this.loadArticle(String(articleId));
      },

      error: (error) => {
        console.error('Feedback submission failed:', error);

        this.feedbackSubmitting = false;

        const message =
          error.error?.detail ||
          error.error?.message ||
          error.error?.feedback_type?.[0] ||
          error.error?.is_helpful?.[0] ||
          'Unable to submit feedback. Please try again.';

        this.cdr.detectChanges();

        void Swal.fire({
          title: 'Feedback Failed',
          text: message,
          icon: 'error',
          confirmButtonText: 'OK',
          confirmButtonColor: '#239f99'
        });
      }
    });
  }

  // =======================================================
  // FORMAT STATUS
  // =======================================================

  formatStatus(status: string | undefined): string {
    if (!status) {
      return '';
    }

    return status
      .replace(/_/g, ' ')
      .replace(/\b\w/g, char => char.toUpperCase());
  }

  // =======================================================
  // FORMAT DATE
  // =======================================================

  formatDate(date: string | null | undefined): string {
    if (!date) {
      return '—';
    }

    const parsedDate = new Date(date);

    if (isNaN(parsedDate.getTime())) {
      return '—';
    }

    return parsedDate.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  // =======================================================
  // AUTHOR
  // =======================================================

  getAuthor(article: KBArticle): string {
    const author = article.created_by;

    if (!author) {
      return 'admin';
    }

    if (typeof author === 'string') {
      return author;
    }

    if (typeof author === 'object') {
      return (
        author.username ||
        author.email ||
        author.name ||
        'admin'
      );
    }

    return 'admin';
  }

  // =======================================================
  // FEEDBACK COUNTS
  // =======================================================

  getLikes(article: KBArticle): number {
    return article.helpful_count ?? 0;
  }

  getDislikes(article: KBArticle): number {
    return article.not_helpful_count ?? 0;
  }

  // =======================================================
  // TAGS
  // =======================================================

  getTags(article: KBArticle): string[] {
    if (!article.tags) {
      return [];
    }

    if (Array.isArray(article.tags)) {
      return article.tags;
    }

    if (typeof article.tags === 'string') {
      return article.tags
        .split(',')
        .map(tag => tag.trim())
        .filter(tag => !!tag);
    }

    return [];
  }
}
