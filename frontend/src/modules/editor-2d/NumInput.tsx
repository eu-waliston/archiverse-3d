import { useEffect, useState } from 'react';

/** Campo numérico que só confirma ao sair do campo ou com Enter (evita um passo de desfazer por tecla). */
export function NumInput({ value, onCommit, min, max, step = 0.1, label, width = 64 }: { value: number; onCommit: (v: number) => void; min?: number; max?: number; step?: number; label?: string; width?: number }) {
  const [txt, setTxt] = useState(String(+value.toFixed(3)));
  useEffect(() => setTxt(String(+value.toFixed(3))), [value]);
  const commit = () => {
    let v = parseFloat(txt.replace(',', '.'));
    if (!Number.isFinite(v)) return setTxt(String(+value.toFixed(3)));
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    setTxt(String(+v.toFixed(3)));
    if (v !== value) onCommit(v);
  };
  return (
    <label>{label}
      <input type="number" inputMode="decimal" style={{ width }} min={min} max={max} step={step} value={txt}
        onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
    </label>
  );
}
