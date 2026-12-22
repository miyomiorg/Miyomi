interface FilterChipProps {
  label: string;
  selected?: boolean;
  onClick?: () => void;
}

export function FilterChip({ label, selected = false, onClick }: FilterChipProps) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 rounded-xl transition-all font-['Inter',sans-serif] ${
        selected
          ? 'brand-fill'
          : 'bg-[var(--chip-bg)] text-[var(--text-primary)] hover:brand-fill'
      }`}
      style={{ fontWeight: selected ? 600 : 400 }}
    >
      {label}
    </button>
  );
}
