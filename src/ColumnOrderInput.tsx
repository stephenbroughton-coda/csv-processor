import { useState } from 'react';

export function ColumnOrderInput({
  id,
  position,
  count,
  columnName,
  onMove,
}: {
  id: string;
  position: number;
  count: number;
  columnName: string;
  onMove: (position: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    const requested = Number.parseInt(draft ?? '', 10);
    setDraft(null);
    if (Number.isNaN(requested)) return;
    const target = Math.min(Math.max(requested, 1), count);
    if (target !== position) onMove(target);
  };

  return (
    <div className='field column-order'>
      <label htmlFor={`order-${id}`}>Order</label>
      <input
        id={`order-${id}`}
        type='text'
        inputMode='numeric'
        pattern='[0-9]*'
        autoComplete='off'
        aria-label={`Order of ${columnName || 'column'}`}
        value={draft ?? String(position)}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') setDraft(null);
        }}
      />
    </div>
  );
}
