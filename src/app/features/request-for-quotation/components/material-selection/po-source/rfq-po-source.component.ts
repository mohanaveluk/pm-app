import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { PURCHASE_ORDER_SOURCE_HINT } from '../../../models/rfq.model';

/**
 * Purchase Orders source. There is no Purchase Order module yet (the API
 * refuses PURCHASE_ORDER lines), so this tab explains that; once purchase
 * orders exist, their lines are listed here to pick from, like the other tabs.
 */
@Component({
  selector: 'app-rfq-po-source',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div class="ms-placeholder">
      <mat-icon>receipt_long</mat-icon>
      <strong>Purchase Orders</strong>
      <span>{{ hint }}</span>
    </div>
  `,
  styleUrls: ['../material-selection.shared.scss'],
})
export class RfqPoSourceComponent {
  protected readonly hint = PURCHASE_ORDER_SOURCE_HINT;
}
