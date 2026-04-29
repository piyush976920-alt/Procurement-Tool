import React from "react";

export const StatusBadge = ({ status }) => {
  if (!status) return null;
  const cls = `status-${status.toLowerCase()}`;
  return (
    <span className={`status-badge ${cls}`} data-testid={`status-${status.toLowerCase()}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
};
