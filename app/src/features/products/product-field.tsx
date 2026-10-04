import { Autocomplete } from "@base-ui/react/autocomplete";
import { useRef, useState, type FocusEventHandler } from "react";
import { FieldFrame } from "../../components/ui/field-frame";
import controlStyles from "../../components/ui/control.module.css";
import styles from "../../components/ui/option-field.module.css";
import { normalizeProductName } from "./product-name";
import type { Product } from "./service";

export function ProductField({
  products,
  productID,
  name,
  onChange,
  onBlur,
  label = "Product",
  disabled = false,
  loading = false,
  loadError = false,
}: {
  products: Product[];
  productID: string;
  name: string;
  onChange: (name: string, product?: Product) => void;
  onBlur?: FocusEventHandler<HTMLInputElement>;
  label?: string;
  disabled?: boolean;
  loading?: boolean;
  loadError?: boolean;
}) {
  const highlighted = useRef<Product | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const suggestions = products.filter(
    (product) => !product.archived_at || String(product.id) === productID,
  );
  const normalized = normalizeProductName(name);
  const matches = suggestions.filter((product) => product.normalized_name.includes(normalized));
  const exactMatch = products.find((product) => product.normalized_name === normalized);
  const description = loading
    ? "Loading suggestions…"
    : loadError
      ? "Suggestions couldn’t load. You can still enter a product name."
      : normalized && !productID && !exactMatch
        ? `“${name.trim().replace(/\s+/g, " ")}” will be added when you save.`
        : exactMatch?.archived_at && !productID
          ? "This product is archived. Restore it in Products before using it."
          : "Choose a suggestion or enter a new product name.";

  return (
    <FieldFrame label={label} description={description}>
      <Autocomplete.Root
        items={suggestions}
        filteredItems={matches}
        open={open && matches.length > 0}
        onOpenChange={setOpen}
        value={name}
        itemToStringValue={(product) => product.name}
        onItemHighlighted={(product) => {
          highlighted.current = product;
        }}
        onValueChange={(value, details) => {
          const product =
            details.reason === "item-press"
              ? highlighted.current?.name === value
                ? highlighted.current
                : suggestions.find((item) => item.name === value)
              : undefined;
          onChange(value, product);
        }}
        openOnInputClick
        disabled={disabled}
        required
      >
        <Autocomplete.InputGroup className={controlStyles.group}>
          <Autocomplete.Input
            className={controlStyles.input}
            placeholder="e.g. Milk"
            onBlur={onBlur}
          />
          <Autocomplete.Trigger
            className={styles.trigger}
            aria-label={`Show ${label.toLowerCase()} suggestions`}
          >
            <span aria-hidden="true">⌄</span>
          </Autocomplete.Trigger>
        </Autocomplete.InputGroup>
        <Autocomplete.Portal>
          <Autocomplete.Positioner className={styles.positioner} sideOffset={4} align="start">
            <Autocomplete.Popup className={styles.popup}>
              <Autocomplete.List className={styles.list}>
                {(product: Product) => (
                  <Autocomplete.Item
                    key={product.id}
                    value={product}
                    className={styles.item}
                    onPointerDown={() => {
                      highlighted.current = product;
                    }}
                  >
                    {product.name}
                    {product.archived_at ? " (archived)" : ""}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    </FieldFrame>
  );
}
