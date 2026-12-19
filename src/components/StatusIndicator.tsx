import React from 'react';
import type { AvailabilityStatus } from '../types/skillswap';

interface StatusIndicatorProps {
  status?: AvailabilityStatus;
}

const STATUS_MAP: Record<AvailabilityStatus, { label: string; icon: string; cls: string }> = {
  online: { label: 'Online', icon: 'bi-check-circle-fill', cls: 'ss-status-online' },
  unavailable: { label: 'Unavailable', icon: 'bi-clock-fill', cls: 'ss-status-unavailable' },
  offline: { label: 'Offline', icon: 'bi-dash-circle', cls: 'ss-status-offline' },
};

export const StatusIndicator: React.FC<StatusIndicatorProps> = ({ status = 'offline' }) => {
  const meta = STATUS_MAP[status] || STATUS_MAP.offline;
  return (
    <span className={`ss-status-label ${meta.cls}`}>
      <i className={`bi ${meta.icon}`} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
};
