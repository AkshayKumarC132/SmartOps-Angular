import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { environment } from '../../../../environments/environment';

@Component({ selector: 'app-requester-knowledge-article', standalone: true, imports: [CommonModule], templateUrl: './requester-knowledge-article.html', styleUrl: './requester-knowledge-article.css' })
export class RequesterKnowledgeArticle implements OnInit {
  article: any = null; loading = true; error = ''; feedback: 'like' | 'dislike' | null = null; submitting = false;
  private readonly apiUrl = `${environment.apiUrl.replace(/\/+$/, '')}/kb/articles/`;
  constructor(private route: ActivatedRoute, private router: Router, private http: HttpClient, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { const id = this.route.snapshot.paramMap.get('id'); if (!id) { this.loading = false; this.error = 'Article ID is missing.'; return; } this.load(id); }
  load(id: string): void { this.loading = true; this.http.get<any>(`${this.apiUrl}${id}/`).subscribe({ next: article => { if (String(article?.status || '').trim().toLowerCase() !== 'published') { this.article = null; this.error = 'This article is not published or is unavailable to your organization.'; } else { this.article = article; this.feedback = article.current_user_feedback || null; this.error = ''; } this.loading = false; this.cdr.detectChanges(); }, error: e => { this.loading = false; this.error = e?.status === 403 || e?.status === 404 ? 'This article is not available to your requester account.' : 'Unable to load this article.'; this.cdr.detectChanges(); } }); }
  submitFeedback(type: 'like' | 'dislike'): void { if (!this.article || this.feedback || this.submitting) return; this.submitting = true; this.error = ''; const payload = { is_helpful: type === 'like', feedback_type: type === 'like' ? 'helpful' : 'incomplete', remarks: '' }; this.http.post(`${this.apiUrl}${this.article.id}/feedback/`, payload).subscribe({ next: () => { this.submitting = false; this.feedback = type; this.load(String(this.article.id)); }, error: e => { this.submitting = false; this.error = e?.error?.detail || e?.error?.feedback_type?.[0] || 'Unable to submit feedback.'; this.cdr.detectChanges(); } }); }
  back(): void { void this.router.navigate(['/requester/knowledge-base']); }
}
