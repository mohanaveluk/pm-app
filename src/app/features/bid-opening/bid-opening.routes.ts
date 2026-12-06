import { Routes } from '@angular/router';

/**
 * Bid Opening, mounted at /bid-opening (permission bid-opening.view). Which
 * RFQs a user sees and may authorize is decided by the API from the
 * project's Bid Opening Authorizers — never by the screen.
 */
export const BID_OPENING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./bid-opening-list/bid-opening-list.component').then((m) => m.BidOpeningListComponent),
    data: { breadcrumb: '' },
  },
  {
    path: ':rfqId',
    loadComponent: () => import('./bid-opening-detail/bid-opening-detail.component').then((m) => m.BidOpeningDetailComponent),
    data: { breadcrumb: 'Opening' },
  },
];
