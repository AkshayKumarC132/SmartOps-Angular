import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
export interface User { id?: number; username?: string; Username?: string; email?: string; first_name?: string; last_name?: string; is_active?: boolean; role?: string; Role?: string; [key:string]: any; }
@Injectable({providedIn:'root'})
export class UserService {
  private readonly url = `${environment.apiUrl}/auth/users/`;
  constructor(private http: HttpClient) {}
  getUsers(): Observable<any> { return this.http.get<any>(this.url); }
  getUser(id:number): Observable<any> { return this.http.get<any>(`${this.url}${id}/`); }
  updateUser(id:number, data:any): Observable<any> { return this.http.patch<any>(`${this.url}${id}/`, data); }
  changePassword(data:any): Observable<any> { return this.http.post<any>(`${environment.apiUrl}/auth/change-password/`, data); }
}
