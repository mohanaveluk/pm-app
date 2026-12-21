import { Routes } from '@angular/router';

/**
 * "Submit for Quotation" (vendor accounts), mounted at /submit-quotations: the
 * same list as Requests for Quotation, limited to the RFQs the vendor has
 * already acknowledged. An RFQ opens straight on the Commercial Terms tab —
 * where the vendor's own part starts; the other tabs stay one click away.
 */
export const SUBMIT_QUOTATION_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./vendor-rfq-list/vendor-rfq-list.component').then((m) => m.VendorRfqListComponent),
    data: { breadcrumb: '', vendorListMode: 'submit' },
  },
  {
    path: ':id',
    loadComponent: () => import('./rfq-vendor-response/rfq-vendor-response.component').then((m) => m.RfqVendorResponseComponent),
    data: { breadcrumb: 'Quotation', initialTab: 'commercial', backTo: '/submit-quotations' },
  },
];
