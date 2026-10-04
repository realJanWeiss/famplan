import controlStyles from "./control.module.css";
import styles from "./search-field.module.css";

export function SearchField({
  label,
  placeholder = label,
  value,
  onValueChange,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onValueChange: (value: string) => void;
}) {
  return (
    <label className={`${controlStyles.group} ${styles.search}`}>
      <span aria-hidden="true">⌕</span>
      <input
        className={`${controlStyles.input} ${styles.input}`}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onValueChange(event.currentTarget.value)}
      />
    </label>
  );
}
