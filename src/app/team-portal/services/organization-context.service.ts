import { Injectable } from '@angular/core';
@Injectable({providedIn:'root'})
export class OrganizationContextService {
  filterRecords<T extends Record<string, any>>(records:T[]):T[] {
    const stored = localStorage.getItem('user');
    let user:any={}; try { user=stored?JSON.parse(stored):{}; } catch {}
    const orgId = user?.organization_id ?? user?.['Organization Id'] ?? user?.organization?.id;
    if (orgId == null) return records;
    return records.filter(r => String(r['organization_id'] ?? r['organization']?.id ?? r['Organization Id'] ?? '') === String(orgId));
  }
}
