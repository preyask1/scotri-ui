// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { Icon } from "./ui";

/**
 * In place of the composer on a conversation that isn't the viewer's: an admin (or a holder of the
 * history privilege) opened it, usually from the admin panel's Engagements page. The
 * server refuses a follow-up into someone else's conversation, so there is no box to type in; the
 * ticket sweep's own runs are continued from the Jira sweeps page instead.
 */
export function ReadOnlyBar({
  owner,
  onOpenSweeps,
}: {
  owner: { name: string; sweep: boolean } | null;
  onOpenSweeps?: () => void;
}) {
  const whose = owner?.sweep ? "the ticket sweep's" : owner ? `${owner.name}'s` : "someone else's";
  return (
    <div className="px-3 pb-3 pt-1 sm:px-5 sm:pb-5">
      <div
        role="status"
        className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-fg shadow-lift"
      >
        <Icon name="eye" className="h-4 w-4 shrink-0 text-muted" />
        <span className="min-w-0 flex-1 break-words">
          You're reading {whose} conversation, read-only.
          {/* a person's conversation read through a role is audited; the sweep's, a feature read, is not */}
          {owner && !owner.sweep && " Opening it was recorded in the admin audit log."}
        </span>
        {owner?.sweep && onOpenSweeps && (
          <button
            type="button"
            onClick={onOpenSweeps}
            className="rounded-lg border border-line px-2.5 py-1 text-xs font-medium hover:bg-sunken"
          >
            Continue it from Jira sweeps
          </button>
        )}
      </div>
    </div>
  );
}
