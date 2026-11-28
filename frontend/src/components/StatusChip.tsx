import { MODES, type DataModeState } from '../data/dataMode';
import { Icon } from './Icon';

/**
 * Always-visible dataset status. Words + a distinct shape + tone; never colour alone (docs/TESTING.md).
 * The shell's chip is role="status" so a change of dataset mode is announced politely; the per-figure copies are not live regions.
 */
export function StatusChip({ mode, announce = true }: { mode: DataModeState; announce?: boolean }) {
  const m = MODES[mode];
  const icon = m.tone === 'official' ? 'official' : m.tone === 'caution' ? 'caution' : 'neutral';
  return (
    <p className="wl-chip" data-tone={m.tone} data-mode={mode} {...(announce ? { role: 'status' } : {})}>
      <span className="sr-only">Dataset status: </span>
      <Icon name={icon} size={14} />
      <span>{m.label}</span>
    </p>
  );
}
