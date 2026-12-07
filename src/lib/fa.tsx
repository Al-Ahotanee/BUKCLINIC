import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { ComponentType } from "react";

/**
 * Adapt a Font Awesome icon to the { className } component shape used by
 * StatCard, EmptyState and the other shared UI, so FA icons can be dropped in
 * wherever a lucide icon was used before.
 */
export function faIco(icon: IconDefinition, solid = false): ComponentType<{ className?: string }> {
  const C = ({ className }: { className?: string }) => (
    <FontAwesomeIcon icon={icon} className={className} style={solid ? { fontWeight: 900 } : undefined} aria-hidden />
  );
  C.displayName = `Fa(${icon.iconName})`;
  return C;
}
