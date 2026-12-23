import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { Observable } from 'rxjs';
import { SessionWebsocketService } from './session-websocket.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  readonly serverUnavailable$: Observable<boolean>;

  constructor(private readonly sessionWebsocket: SessionWebsocketService) {
    this.serverUnavailable$ = this.sessionWebsocket.serverUnavailable$;
  }
}
