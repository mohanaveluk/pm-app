import { RfqItemSource, RfqMaterialListRow, RfqMaterialOption, RfqRequisitionOption, RfqSourceItem } from '../../models/rfq.model';

/** The tabs of the Select Materials popup — one per material source. */
export type RfqMaterialSourceTab = 'MATERIAL_REQUISITION' | 'MATERIAL_MASTER' | 'PURCHASE_ORDER' | 'FILE_UPLOAD';

/** A material already on the RFQ, and where it came from. */
export interface RfqExistingMaterial {
  materialId: string;
  source: RfqItemSource;
}

/** Material Requisitions: the requisitions on the RFQ and which of their lines are quoted. */
export interface RfqMrSelection {
  requisitionIds: string[];
  /** The requisition lines to quote (the others of those requisitions stay unquoted). */
  lineIds: string[];
  /** Every line of the chosen requisitions, as loaded (for the selected-items summary). */
  lines: RfqSourceItem[];
}

/** An uploaded material list: the file, and the lines picked from it (none for a PDF). */
export interface RfqUploadSelection {
  file: File;
  pdf: boolean;
  rows: RfqMaterialListRow[];
}

/** A line already on the price schedule from an uploaded material list. */
export interface RfqExistingUploadLine {
  /** The price-schedule row key (kept or dropped by the popup). */
  key: string;
  listName: string;
  itemCode: string | null;
  description: string;
  uom: string | null;
  quantity: number | null;
}

/** What the Select Materials popup hands back: every source at once, collected into one price schedule. */
export interface RfqMaterialSelection {
  requisitions: RfqMrSelection;
  /** The Material Master lines wanted — those already on the RFQ that stay, and new ones. */
  materials: RfqMaterialOption[];
  /** New uploaded lists. */
  uploads: RfqUploadSelection[];
  /** Uploaded lines already on the RFQ that stay (the others are removed). */
  keptUploadKeys: string[];
}

export interface RfqMaterialSelectionData {
  /** The RFQ being edited (its own reservation is not counted against the balance); null for a new RFQ. */
  rfqId: string | null;
  projectId: string | null;
  /** The approved requisitions of the RFQ's project. */
  requisitionOptions: RfqRequisitionOption[];
  /** Requisitions already on the RFQ, and their quoted lines. */
  requisitionIds: string[];
  includedLineIds: string[];
  /** Materials already on the price schedule (from any source). */
  existing: RfqExistingMaterial[];
  /** Material Master lines already on the RFQ: shown ticked in the Material Master tab. */
  masterMaterials: RfqMaterialOption[];
  /** Uploaded lines already on the RFQ: shown ticked in the Upload File tab. */
  uploadLines: RfqExistingUploadLine[];
  /** The tab to open on. */
  tab?: RfqMaterialSourceTab;
}

export const EMPTY_MR_SELECTION: RfqMrSelection = { requisitionIds: [], lineIds: [], lines: [] };
