import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';
import { environment } from '../../../../environments/environment';

interface RegistrationStepOneResponse {
  Message?: string;
  registration_token?: string;
  expires_in?: string;
  Errors?: Record<string, string[]>;
}

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './register.html',
  styleUrls: ['./register.css']
})
export class Register {
  step: 1 | 2 = 1;
  loading = false;
  errorMessage = '';
  registrationToken = '';

  first_name = '';
  last_name = '';
  username = '';
  email = '';
  password = '';
  confirm_password = '';
  organization_name = '';

  private readonly registrationUrl =
    `${environment.apiUrl.replace(/\/+$/, '')}/auth/registration/user-organization/`;

  constructor(private readonly http: HttpClient, private readonly router: Router) {}

  submitUserDetails(): void {
    this.errorMessage = '';
    if (this.loading) return;

    if (!this.first_name.trim() || !this.last_name.trim() || !this.username.trim() ||
        !this.email.trim() || !this.password || !this.confirm_password) {
      this.errorMessage = 'Please complete all user details.';
      return;
    }
    if (this.password !== this.confirm_password) {
      this.errorMessage = 'Password and confirm password do not match.';
      return;
    }

    this.loading = true;
    this.http.post<RegistrationStepOneResponse>(this.registrationUrl, {
      first_name: this.first_name.trim(),
      last_name: this.last_name.trim(),
      username: this.username.trim(),
      email: this.email.trim(),
      password: this.password,
      confirm_password: this.confirm_password
    }).subscribe({
      next: response => {
        this.loading = false;
        if (!response.registration_token) {
          this.errorMessage = response.Message || 'Unable to validate user details.';
          return;
        }
        this.registrationToken = response.registration_token;
        this.step = 2;
      },
      error: error => {
        this.loading = false;
        this.errorMessage = this.getErrorMessage(error, 'Unable to validate user details.');
      }
    });
  }

  async submitOrganization(): Promise<void> {
    this.errorMessage = '';
    if (this.loading) return;
    if (!this.organization_name.trim()) {
      this.errorMessage = 'Please enter your organization name.';
      return;
    }

    const confirmation = await Swal.fire({
      icon: 'question',
      title: 'Confirm organization registration',
      text: `Create ${this.organization_name.trim()} and register your account as its Admin?`,
      showCancelButton: true,
      confirmButtonText: 'Confirm registration',
      cancelButtonText: 'Go back',
      confirmButtonColor: '#2563eb'
    });
    if (!confirmation.isConfirmed) return;

    this.loading = true;
    this.http.post(this.registrationUrl, {
      registration_token: this.registrationToken,
      organization_name: this.organization_name.trim()
    }).subscribe({
      next: async (response: any) => {
        this.loading = false;
        await Swal.fire({
          icon: 'success',
          title: 'Registration successful',
          text: response?.Message || 'Your organization has been created and your account is now its Admin.',
          confirmButtonText: 'Go to Sign In',
          confirmButtonColor: '#2563eb'
        });
        await this.router.navigate(['/login'], { replaceUrl: true });
      },
      error: async error => {
        this.loading = false;
        const message = this.getErrorMessage(error, 'Organization registration failed.');
        await Swal.fire({ icon: 'error', title: 'Registration failed', text: message });
      }
    });
  }

  backToUserDetails(): void {
    if (!this.loading) this.step = 1;
  }

  private getErrorMessage(error: any, fallback: string): string {
    const body = error?.error;
    if (typeof body?.Message === 'string') return body.Message;
    if (typeof body?.detail === 'string') return body.detail;
    if (body?.Errors && typeof body.Errors === 'object') {
      return Object.values(body.Errors).flat().join(' ');
    }
    if (body && typeof body === 'object') {
      const values = Object.values(body).flatMap(value => Array.isArray(value) ? value : [value]);
      const first = values.find(value => typeof value === 'string');
      if (first) return first;
    }
    return fallback;
  }
}
