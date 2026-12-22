
import { Component, OnInit, OnDestroy } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { Sidebar } from '../sidebar/sidebar';
import { Navbar } from '../navbar/navbar';

import { AuthService } from '../../services/auth';
import { NotificationWebSocketService } from '../../../admin-portal/services/notification-websocket.service';

@Component({
  selector: 'app-super-admin-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    Sidebar,
    Navbar
  ],
  templateUrl: './super-admin-layout.html',
  styleUrl: './super-admin-layout.css'
})
export class SuperAdminLayout implements OnInit, OnDestroy {

  sidebarOpen = true;

  constructor(
    private authService: AuthService,
    private websocketService: NotificationWebSocketService
  ) {}

  ngOnInit(): void {
    const token = this.authService.getAccessToken();

    if (token && this.authService.isSuperAdminContext()) {
      this.websocketService.connect(token);
      console.log('Super Admin WebSocket connected');
    }
  }

  ngOnDestroy(): void {
    this.websocketService.disconnect();
  }

  toggleSidebar(): void {
    this.sidebarOpen = !this.sidebarOpen;
  }
}
