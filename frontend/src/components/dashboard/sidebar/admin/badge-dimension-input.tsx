export function DimensionInput({ label, value, min, max, step = 'any', onChange }: {
  label: string; value: number; min: number; max: number; step?: string; onChange: (value: number) => void;
}) {
  return <label>{label}
    <input type="number" required min={min} max={max} step={step} value={Number.isNaN(value) ? '' : value}
      onChange={event => onChange(event.target.valueAsNumber)} />
  </label>;
}
