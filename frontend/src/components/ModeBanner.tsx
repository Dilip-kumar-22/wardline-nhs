import { MODES, type DataModeState } from '../data/dataMode';
import { Icon } from './Icon';

/** Page-level notice for any dataset that is not final official data (fixture, imported, provisional). */
export function ModeBanner({ mode }: { mode: DataModeState }) {
  const text = MODES[mode].banner;
  if (!text) return null;
  return (
    <div className="wl-banner" role="note" aria-label="Dataset notice" data-mode={mode}>
      <Icon name="caution" size={18} />
      <p>
        <strong>{MODES[mode].label}.</strong> {text}
      </p>
    </div>
  );
}
