import { Routes } from '@angular/router';

/** Bids, mounted at /bids (permission bids.view): RFQs with bids, then one RFQ's revisions and bid records. */
export const BIDS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./bid-list/bid-list.component').then((m) => m.BidListComponent),
    data: { breadcrumb: '' },
  },
  {
    path: ':rfqId',
    loadComponent: () => import('./bid-detail/bid-detail.component').then((m) => m.BidDetailComponent),
    data: { breadcrumb: 'Revisions' },
  },
];
