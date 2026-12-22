import React from 'react';
import { InventoryItem, SheetRecord, FormatRule, EventCategory } from '../../types';
import { DetailDrawerPosition } from '../../utils/appStorage';
import { ItemDetailDrawer } from '../drawers/ItemDetailDrawer';

export interface InlineItemDetailRowProps {
  product: InventoryItem;
  colSpan: number;
  onClose: () => void;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  currentIndex?: number;
  totalCount?: number;
  onEdit: (product: InventoryItem) => void;
  onCopy?: (product: InventoryItem) => void;
  onDeleteRow?: (product: InventoryItem) => void;
  onPrintBarcode?: (product: InventoryItem) => void;
  onPrintBluetooth?: (product: InventoryItem) => void;
  onNewEventForProduct?: (sku: string, category?: EventCategory) => void;
  allMainItems: InventoryItem[];
  policies: SheetRecord[];
  products?: SheetRecord[];
  customAliases?: Record<string, string[]>;
  formatRules?: FormatRule[];
  position?: DetailDrawerPosition;
  onChangePosition?: (pos: DetailDrawerPosition) => void;
  onOpenParentChildInspector?: (entityType: 'sku' | 'proveedor' | 'bodega', entityValue: string) => void;
  onSelectRelatedItem?: (item: InventoryItem) => void;
}

export const InlineItemDetailRow: React.FC<InlineItemDetailRowProps> = ({
  product,
  colSpan,
  onClose,
  onNavigatePrev,
  onNavigateNext,
  currentIndex,
  totalCount,
  onEdit,
  onCopy,
  onDeleteRow,
  onPrintBarcode,
  onPrintBluetooth,
  onNewEventForProduct = () => {},
  allMainItems,
  policies,
  products,
  customAliases,
  formatRules,
  position = 'inline',
  onChangePosition,
  onOpenParentChildInspector,
  onSelectRelatedItem,
}) => {
  return (
    <tr className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-blue-200/70 dark:border-blue-900/50">
      <td colSpan={colSpan} className="p-2 sm:p-3">
        <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm max-h-[60vh] overflow-y-auto">
          <ItemDetailDrawer
            product={product}
            onClose={onClose}
            onEdit={onEdit}
            onCopy={onCopy}
            onDeleteRow={onDeleteRow}
            onPrintBarcode={onPrintBarcode}
            onPrintBluetooth={onPrintBluetooth}
            onNewEventForProduct={onNewEventForProduct}
            onNavigatePrev={onNavigatePrev}
            onNavigateNext={onNavigateNext}
            currentIndex={currentIndex}
            totalCount={totalCount}
            allMainItems={allMainItems}
            policies={policies}
            products={products}
            customAliases={customAliases}
            formatRules={formatRules}
            position={position}
            onChangePosition={onChangePosition}
            onOpenParentChildInspector={onOpenParentChildInspector}
            onSelectRelatedItem={onSelectRelatedItem}
          />
        </div>
      </td>
    </tr>
  );
};
