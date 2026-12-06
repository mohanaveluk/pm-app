import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ActivationCheck, AuthorizedUserProfile } from './authorized-user-security.model';

interface Envelope<T> { data: T; message?: string }

/** pm-api /authorized-user-security — activation, password reset and change for external bid openers. */
@Injectable({ providedIn: 'root' })
export class AuthorizedUserSecurityService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/v1/authorized-user-security`;

  checkActivation(token: string): Promise<ActivationCheck> {
    return this.unwrap(this.http.get<Envelope<ActivationCheck>>(`${this.baseUrl}/activate`, { params: new HttpParams().set('token', token) }));
  }

  activate(token: string, password: string, confirmPassword: string): Promise<{ message: string }> {
    return this.unwrap(this.http.post<Envelope<{ message: string }>>(`${this.baseUrl}/activate`, { token, password, confirmPassword }));
  }

  forgotPassword(email: string): Promise<{ message: string }> {
    return this.unwrap(this.http.post<Envelope<{ message: string }>>(`${this.baseUrl}/forgot-password`, { email }));
  }

  resetPassword(token: string, password: string, confirmPassword: string): Promise<{ message: string }> {
    return this.unwrap(this.http.post<Envelope<{ message: string }>>(`${this.baseUrl}/reset-password`, { token, password, confirmPassword }));
  }

  changePassword(currentPassword: string, newPassword: string, confirmPassword: string): Promise<{ message: string }> {
    return this.unwrap(this.http.post<Envelope<{ message: string }>>(`${this.baseUrl}/change-password`, { currentPassword, newPassword, confirmPassword }));
  }

  profile(): Promise<AuthorizedUserProfile> {
    return this.unwrap(this.http.get<Envelope<AuthorizedUserProfile>>(`${this.baseUrl}/profile`));
  }

  private unwrap<T>(o: import('rxjs').Observable<Envelope<T>>): Promise<T> {
    return firstValueFrom(o.pipe(map((r) => r.data)));
  }
}
