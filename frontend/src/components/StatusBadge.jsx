/**
 * StatusBadge — Shows match status (LIVE, scheduled, finished) with localized labels.
 */
import { memo } from 'react';

function StatusBadge({ status, lang = 'pt' }) {
  if (status === 'live') {
    const liveText = lang === 'pt' ? 'AO VIVO' : 'LIVE';
    return (
      <span className="status-badge status-badge--live">
        <span className="status-badge__dot" />
        {liveText}
      </span>
    );
  }
  if (status === 'finished') {
    const endText = lang === 'pt' ? 'FIM' : 'FT';
    return <span className="status-badge status-badge--finished">{endText}</span>;
  }
  return null;
}

export default memo(StatusBadge);
