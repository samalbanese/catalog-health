import type { Row } from "@samalbanese/catalog-rules";
import type { Case, Decisions } from "./engine";
import { decisionLabel, productNameOf } from "./helpers";

const SPRITE_POSITIONS: Record<number, string> = {
  64: "100% 0%",
  259: "0% 0%",
  285: "50% 100%",
};

export function ProductArt({ item, isCustom }: { item: Case; isCustom: boolean }) {
  if (isCustom) {
    return <div className="typeArt">{item.row.fields.size_name}</div>;
  }
  return (
    <div
      className="art"
      style={{ backgroundPosition: SPRITE_POSITIONS[item.row.rowNumber] }}
      aria-hidden="true"
    />
  );
}

export function StatusPill({ item, decisions }: { item: Case; decisions: Decisions }) {
  const decision = decisions[item.row.rowNumber];
  const tone = decision?.after ? "good" : decision || item.reason ? "warn" : "";
  return <span className={`pill ${tone}`.trim()}>{decisionLabel(item, decisions)}</span>;
}

interface ProductFigureProps {
  item: Case;
  activeRow: Row;
  family: Row[];
  isCustom: boolean;
  showSizePicker: boolean;
  onSelectSize: (rowNumber: number) => void;
}

export function ProductFigure({
  item,
  activeRow,
  family,
  isCustom,
  showSizePicker,
  onSelectSize,
}: ProductFigureProps) {
  const rowNumber = item.row.rowNumber;
  const fields = item.row.fields;

  return (
    <aside className={`figure ${isCustom ? "own" : `p${rowNumber}`}`}>
      <div className="figTop">
        <span>{isCustom ? "Catalog item" : "Sample product"}</span>
        <span>{activeRow.fields.item_sku || "No SKU"}</span>
      </div>
      <ProductArt item={item} isCustom={isCustom} />
      <div className="legend">
        <div>
          <div className="productName">{productNameOf(item)}</div>
          <span className="color">
            <i />
            {fields.color_name}
          </span>
        </div>
        {showSizePicker && family.length > 1 ? (
          <div className="sizes" aria-label="Available sizes">
            {family.map((row) => (
              <button
                type="button"
                key={row.rowNumber}
                aria-pressed={row === activeRow}
                onClick={() => onSelectSize(row.rowNumber)}
              >
                {row.fields.size_name}
              </button>
            ))}
          </div>
        ) : (
          <b className="size">{fields.size_name}</b>
        )}
      </div>
    </aside>
  );
}
