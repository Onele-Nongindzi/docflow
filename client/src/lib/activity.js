/**
 * Turns an audit event into a sentence. With `inDocument`, the document title
 * is left out because the event is already shown on that document.
 */
export function describeEvent(e, { inDocument = false } = {}) {
  const who = e.actor?.name ?? 'Someone';
  const doc = inDocument ? '' : ` "${e.document?.title ?? 'a deleted document'}"`;
  const target = e.targetUser?.name ?? 'a user';
  switch (e.action) {
    case 'document.uploaded': return `${who} uploaded${doc}`;
    case 'document.resubmitted': return `${who} resubmitted${doc}`;
    case 'document.approved': return `${who} approved${doc}`;
    case 'document.rejected': return `${who} rejected${doc}`;
    case 'document.archived': return `${who} archived${doc}`;
    case 'document.restored': return `${who} restored${doc}`;
    case 'user.role_changed': return `${who} changed ${target}'s role`;
    case 'user.deactivated': return `${who} deactivated ${target}`;
    case 'user.reactivated': return `${who} reactivated ${target}`;
    case 'folder.created': return `${who} created the folder "${e.detail}"`;
    case 'folder.renamed': return `${who} renamed a folder`;
    case 'folder.deleted': return `${who} deleted the folder "${e.detail}"`;
    default: return `${who}: ${e.action}`;
  }
}

/** Extra line under the sentence: a reason, a note or a before → after change. */
export function eventDetail(e) {
  if (!e.detail || e.action === 'folder.created' || e.action === 'folder.deleted') return '';
  if (e.action === 'document.rejected') return `Reason: ${e.detail}`;
  if (e.action === 'document.resubmitted') return `“${e.detail}”`;
  return e.detail;
}

export const EVENT_DOT = {
  'document.uploaded': 'bg-indigo-500',
  'document.resubmitted': 'bg-indigo-500',
  'document.approved': 'bg-emerald-500',
  'document.rejected': 'bg-rose-500',
  'document.archived': 'bg-slate-400',
  'document.restored': 'bg-sky-500',
};
