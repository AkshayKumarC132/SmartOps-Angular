import { Injectable, OnDestroy } from '@angular/core';
import { Subject, Subscription, debounceTime } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class TicketRefreshService implements OnDestroy {

  private readonly refreshSubject = new Subject<void>();

  private readonly debouncedRefreshSubject = new Subject<void>();

  private readonly refreshSubscription: Subscription;

  readonly refresh$ = this.debouncedRefreshSubject.asObservable();

  constructor() {
    this.refreshSubscription = this.refreshSubject
      .pipe(debounceTime(500))
      .subscribe(() => {
        this.debouncedRefreshSubject.next();
      });
  }

  refreshTickets(): void {
    this.refreshSubject.next();
  }

  ngOnDestroy(): void {
    this.refreshSubscription.unsubscribe();
  }
}