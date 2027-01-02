const CONVERSATION_MANAGEMENT_CSS = `
.cctConversationRow {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 9px 0; border-top: 1px solid var(--dsw-alias-border-l2);
}
.cctConversationRowText { min-width: 0; overflow-wrap: anywhere; }
.cctConversationRow button { flex: none; }
.cctConversationMenuAction {
  display: block; width: 100%; padding: 7px 9px; border: 0; border-radius: 6px;
  background: none; color: var(--dsw-alias-state-error-primary, #c53647);
  font: inherit; text-align: start; cursor: pointer;
}
.cctConversationMenuAction:hover, .cctConversationMenuAction:focus-visible {
  background: var(--dsw-alias-interactive-bg-hover);
}
.cctConversationError { margin: 8px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary, #c53647); }
.cctModalStatus { margin: 8px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
/* Owned confirmation surface: DSH rc.4 documents ui-primitives as replaceable
   internals that plugins must not import. These tokens keep the dialog native
   in both schemes without depending on the primitive package's private API. */
.cctModalBackdrop {
  position: fixed; inset: 0; z-index: 2147482000;
  display: flex; align-items: center; justify-content: center;
  box-sizing: border-box; padding: 24px;
  background: rgba(0, 0, 0, 0.46);
  -webkit-app-region: no-drag;
}
.cctModal {
  box-sizing: border-box; width: min(420px, 100%); max-height: calc(100vh - 48px); overflow: auto;
  padding: 20px; border-radius: var(--dsw-radius-lg, 14px);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-prominent, 0 16px 48px rgba(0, 0, 0, 0.32));
  outline: none;
}
.cctModalTitle { margin: 0 0 8px; color: var(--dsw-alias-label-primary); font-size: 16px; line-height: 24px; font-weight: 600; }
.cctModalDescription { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
.cctModalFooter { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.cctModalFooter .cctButton { min-width: 72px; }
/* Expand only our own active action in the host's 36px workspace header.
   Other sidebar tools and native chat actions return when selection ends. */
[data-sidebar-workspace-header]:has(.cctBatchBar) {
  padding-inline: 4px !important; margin-inline: 0 !important; gap: 0;
}
[data-sidebar-workspace-header]:has(.cctBatchBar) > :not(:has(.cctBatchBar)),
[data-sidebar-workspace-header]:has(.cctBatchBar) [data-slot-item]:not(:has(.cctBatchBar)) {
  display: none !important;
}
[data-sidebar-workspace-header] > :has(.cctBatchBar),
[data-sidebar-workspace-header] :is([data-slot], [data-slot-item]):has(.cctBatchBar) {
  flex: 1; width: 100%; max-width: none !important; min-width: 0; visibility: visible;
  opacity: 1; pointer-events: auto; transform: none; transition: none;
}
.cctBatchStart, .cctBatchBar, .cctBatchPick { -webkit-app-region: no-drag; }
.cctBatchBar {
  container-type: inline-size; box-sizing: border-box; width: 100%; display: flex;
  align-items: center; gap: 4px; padding: 2px 3px; border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 7%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-state-business-primary) 15%, transparent);
  color: var(--dsw-alias-label-primary); font-size: 12px; white-space: nowrap;
}
[data-sidebar-workspace-header] .cctBatchBar button, button.cctBatchPick {
  display: inline-flex; flex: none; justify-content: center; align-items: center;
  gap: 5px; width: auto; min-width: 28px; height: 28px; padding: 0 6px;
  border: none; border-radius: 7px; color: inherit; font: inherit; background: none; cursor: pointer;
}
[data-sidebar-workspace-header] .cctBatchBar .cctBatchExit { padding: 0; color: var(--dsw-alias-label-secondary); }
[data-sidebar-workspace-header] .cctBatchBar .cctBatchDelete {
  color: var(--dsw-alias-state-error-primary); font-weight: 500;
  background: color-mix(in srgb, currentColor 10%, transparent);
}
[data-sidebar-workspace-header] .cctBatchBar .cctBatchDelete:hover:not(:disabled) {
  background: color-mix(in srgb, currentColor 18%, transparent);
}
[data-sidebar-workspace-header] .cctBatchBar button:disabled { opacity: .45; cursor: default; }
.cctBatchCount {
  flex: 1; min-width: 0; text-align: center; font-variant-numeric: tabular-nums;
  overflow: hidden; text-overflow: ellipsis; font-weight: 500;
}
@container (max-width: 232px) {
  .cctBatchBar .cctBatchCaption { display: none; }
}
.cctBatchBox {
  box-sizing: border-box; display: inline-grid; place-items: center; width: 16px; height: 16px;
  border: 1.25px solid var(--dsw-alias-label-tertiary); border-radius: 5px;
}
.cctBatchBox svg { width: 14px; height: 14px; stroke-width: 2.5; }
[aria-checked="true"] > .cctBatchBox, [aria-checked="mixed"] > .cctBatchBox {
  border-color: transparent; color: var(--dsw-alias-label-primary-foreground);
  background: var(--dsw-alias-button-primary-fill);
}
/* A row's action strip normally appears only on hover. Keep the checkbox
   visible on mouse, touch and keyboard, without hiding the leading activity. */
[data-row-key^="session:"] > :has(.cctBatchPick) { display: inline-flex !important; gap: 0; }
[data-row-key^="session:"] > :has(.cctBatchPick) > :not(:has(.cctBatchPick)),
[data-row-key^="session:"] > :has(.cctBatchPick) [data-slot-item]:not(:has(.cctBatchPick)),
[data-row-key^="session:"]:has(.cctBatchPick) > :nth-last-child(2) { display: none !important; }
[data-row-key^="session:"] :is([data-slot], [data-slot-item]):has(.cctBatchPick),
[data-row-key^="session:"] button.cctBatchPick { display: inline-flex !important; }
[data-row-key^="session:"]:has(.cctBatchPick[aria-checked="true"]) {
  background-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 13%, transparent);
}
.cctBatchPick:focus-visible, .cctBatchBar button:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px;
}
.cctBatchList {
  margin: 12px 0 0; padding: 0; list-style: none; overflow: auto; max-height: min(32vh, 260px);
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; font-size: 13px; line-height: 19px;
}
.cctBatchList li { padding: 8px 12px; overflow-wrap: anywhere; }
.cctBatchList li + li { border-top: 1px solid var(--dsw-alias-border-l2); }
.cctBatchDetail { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.cctBatchList .cctConversationError { margin: 2px 0 0; }
.cctBatchProgress { width: 100%; height: 6px; accent-color: var(--dsw-alias-state-business-primary); }
.cctConversationMenuAction.cctBatchMenu { color: var(--dsw-alias-label-primary); }
@media (forced-colors: active) {
  .cctBatchBox { border-color: ButtonText !important; color: ButtonText !important; }
  .cctBatchPick:focus-visible, .cctBatchBar button:focus-visible { outline-color: Highlight; }
}
`;

// The order is the host's current row order, never a workspace's full history.
// Project rows, placeholders and collapsed groups have no mounted picker.
function selectChats(previous, rows, target, range = false) {
  const ids = rows.map(row => row.id);
  const selected = new Set(ids.filter(id => previous.selected.has(id)));
  let anchor = ids.includes(previous.anchor) ? previous.anchor : null;
  if (target === 'all') {
    return { selected: selected.size === ids.length ? new Set() : new Set(ids), anchor: null, count: ids.length };
  }
  const end = ids.indexOf(target);
  if (end !== -1) {
    const start = range && anchor !== null ? ids.indexOf(anchor) : end;
    const remove = selected.has(target);
    for (let i = Math.min(start, end); i <= Math.max(start, end); i++) {
      if (remove) selected.delete(ids[i]);
      else selected.add(ids[i]);
    }
    if (!range || anchor === null) anchor = target;
  }
  return { selected, anchor, count: ids.length };
}

// Add context to the review, without storing it in trash or sending paths.
function reviewChats(rows, projects) {
  const byId = new Map();
  const titles = new Set();
  const repeated = new Set();
  for (const project of projects) {
    for (const id of project.sessionIds ?? []) byId.set(id, project);
  }
  for (const { title } of rows) {
    if (titles.has(title)) repeated.add(title);
    titles.add(title);
  }
  const multiple = new Set(rows.map(row => byId.get(row.id))).size > 1;
  return rows.map(row => {
    const duplicate = repeated.has(row.title);
    const project = multiple || duplicate ? byId.get(row.id)?.title : '';
    const detail = [project, duplicate && `…${row.id.slice(-6)}`].filter(Boolean).join(' · ');
    return { ...row, detail };
  });
}

// Reuse the same protected, size-bounded request as single-chat deletion.
// One outstanding request at a time lets the host finish its archive/rollback
// and keeps later rows independent of an active chat or a failed file move.
async function trashChats(rows, send, onProgress) {
  const report = { moved: 0, queued: 0, failures: [] };
  const unique = new Map(rows.map(row => [row.id, row]));
  let completed = 0;
  for (const row of unique.values()) {
    const { id, title } = row;
    try {
      const result = await send('queue', { id, title: title.slice(0, 300), skipArchived: true });
      if (result?.moved === true) report.moved++;
      else if (result?.moved === false) report.queued++;
      else throw new Error('failed');
    } catch (error) {
      report.failures.push({ ...row, error });
    }
    onProgress(++completed);
  }
  return report;
}

export { selectChats, reviewChats, trashChats };

async function conversationTrashRequest(action, target = {}) {
  const response = await fetch('/api/custom-theme/conversation-trash', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-dsh-custom-theme': 'conversation-trash' },
    body: JSON.stringify({ action, ...target }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.value === undefined) {
    throw new Error(data?.error ?? (response.status === 404 ? 'unavailable' : 'failed'));
  }
  return data.value;
}

function registerConversationManagement(ctx, t) {
  ctx.inject(['workspaces'], scope => {
    const listeners = new Set();
    let state = { request: null, revision: 0, batch: null };
    const subscribe = listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    };
    const snapshot = () => state;
    const update = patch => {
      state = { ...state, ...patch };
      listeners.forEach(listener => listener());
    };
    const show = request => {
      if (request && state.request) return;
      update({ request });
      if (!request && state.batch) rowsChanged();
    };
    const subscribeWorkspaces = listener => scope.workspaces.list.subscribe(listener);
    const getWorkspaces = () => scope.workspaces.list.getSnapshot();
    const errorLabel = error => {
      const reason = error?.message;
      const codes = ['active', 'archived', 'dependent', 'unsupported', 'changed', 'missing', 'conflict', 'unavailable', 'failed'];
      return t(codes.includes(reason) ? `conversation.error.${reason}` : 'conversation.error.failed');
    };

    const emptyBatch = () => ({ selected: new Set(), anchor: null, count: 0 });
    let browser = null;
    const pickers = new WeakMap();
    const batchRows = () => {
      const rows = new Map();
      const archived = new Set(getWorkspaces().archivedSessionIds);
      // Take IDs and titles only from our own slot props. The DOM supplies
      // display order, including pinned rows and the host's flat-list mode.
      for (const mark of browser?.querySelectorAll('[data-sidebar-list-area] .cctBatchPick') ?? []) {
        const item = pickers.get(mark);
        if (!item || archived.has(item.id) || mark.closest('[hidden], [inert], [aria-hidden="true"]')) continue;
        rows.set(item.id, item);
      }
      return [...rows.values()];
    };
    const select = (id, range) => {
      if (!state.batch || state.request) return;
      const next = selectChats(state.batch, batchRows(), id, range);
      if (id === undefined && next.count === state.batch.count
        && next.selected.size === state.batch.selected.size && next.anchor === state.batch.anchor) return;
      update({ batch: next });
    };
    let scheduled = false;
    const rowsChanged = () => {
      if (scheduled) return;
      scheduled = true;
      // All pickers for a workspace mount/unmount in the same React commit.
      queueMicrotask(() => {
        scheduled = false;
        if (browser) select();
        else if (state.batch && !state.request) update({ batch: null });
      });
    };
    const startBatch = id => {
      if (state.request) return;
      const batch = emptyBatch();
      if (id) {
        batch.selected.add(id);
        batch.anchor = id;
      }
      update({ batch });
    };
    const exitBatch = () => {
      if (!state.request) update({ batch: null });
    };
    const reviewBatch = () => {
      if (!state.batch || state.request) return;
      const rows = batchRows().filter(row => state.batch.selected.has(row.id));
      if (rows.length) show({ action: 'batch', rows: reviewChats(rows, getWorkspaces().items) });
      else select();
    };
    const icon = d => h('svg', {
      viewBox: '0 0 20 20', width: 17, height: 17, fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
    }, h('path', { d }));
    const tick = checked => h('span', { className: 'cctBatchBox', 'aria-hidden': true },
      checked && icon(checked === 'mixed' ? 'M5 10h10' : 'M4.5 10l3.5 3.5 7.5-8'));

    function BatchBar() {
      const ref = React.useRef(null);
      const { batch } = React.useSyncExternalStore(subscribe, snapshot);
      React.useLayoutEffect(() => {
        const root = ref.current?.closest('[data-sidebar-workspace-header]')?.parentElement;
        if (!root) return;
        browser = root;
        rowsChanged();
        // The host normally opens, drags or renames a chat when its row is
        // activated. Intercept only mounted chat pickers while selecting.
        const handleRow = event => {
          const row = event.target.closest?.('[data-row-key^="session:"]');
          const mark = row?.querySelector('.cctBatchPick');
          const item = pickers.get(mark);
          if (!item || !row.closest('[data-sidebar-list-area]')) return;
          if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          if ((event.type === 'click' && event.detail <= 1) || (event.type === 'keydown' && !event.repeat)) {
            mark.focus({ preventScroll: true });
            select(item.id, event.shiftKey);
          }
        };
        const escape = event => {
          if (event.key !== 'Escape' || state.request || event.isComposing || event.defaultPrevented) return;
          event.preventDefault();
          event.stopPropagation();
          exitBatch();
        };
        const events = ['click', 'keydown', 'dblclick', 'dragstart', 'contextmenu'];
        events.forEach(name => root.addEventListener(name, handleRow, true));
        document.addEventListener('keydown', escape, true);
        ref.current.querySelector('button')?.focus({ preventScroll: true });
        return () => {
          events.forEach(name => root.removeEventListener(name, handleRow, true));
          document.removeEventListener('keydown', escape, true);
          browser = null;
          rowsChanged();
        };
      }, []);
      if (!batch) return null;
      const size = batch.selected.size;
      const checked = size === 0 ? false : size === batch.count ? true : 'mixed';
      const allLabel = t(checked === true ? 'conversation.batch.clear' : 'conversation.batch.allHint');
      return h('div', { className: 'cctBatchBar', ref, role: 'group', 'aria-label': t('conversation.batch.start') },
        h('button', {
          type: 'button', role: 'checkbox', 'aria-checked': checked, 'aria-label': allLabel, title: allLabel,
          className: 'cctBatchAll', onClick: () => select('all'),
        }, tick(checked), h('span', { className: 'cctBatchCaption' }, t('conversation.batch.all'))),
        h('span', { className: 'cctBatchCount', role: 'status', 'aria-atomic': true },
          format(t('conversation.batch.count'), { count: size })),
        h('button', {
          type: 'button', className: 'cctBatchDelete', disabled: !size, onClick: reviewBatch,
          'aria-label': t('conversation.batch.delete'), title: t('conversation.batch.delete'),
        }, icon('M3 5h14M7 5V3h6v2M5 5l1 12h8l1-12M8.5 8.5v5m3-5v5'),
        h('span', { className: 'cctBatchCaption' }, t('conversation.batch.delete'))),
        h('button', {
          type: 'button', className: 'cctBatchExit', onClick: exitBatch,
          'aria-label': t('conversation.batch.exit'), title: t('conversation.batch.exit'), 'aria-keyshortcuts': 'Escape',
        }, icon('M5 5l10 10M15 5 5 15')));
    }

    const selecting = () => state.batch !== null;
    function BatchHeader() {
      const active = React.useSyncExternalStore(subscribe, selecting);
      const button = React.useRef(null);
      const wasActive = React.useRef(false);
      React.useLayoutEffect(() => {
        if (!active && wasActive.current) button.current?.focus({ preventScroll: true });
        wasActive.current = active;
      }, [active]);
      return active ? h(BatchBar) : h('button', {
        ref: button, type: 'button', className: 'cctBatchStart',
        title: t('conversation.batch.start'), 'aria-label': t('conversation.batch.start'),
        onClick: () => startBatch(),
      }, icon('M2.5 5l1.7 1.7L7.3 3.5M10 5.2h7.5M2.5 12l1.7 1.7 3.1-3.2M10 12.2h7.5M10 16.5h7.5'));
    }

    function BatchPick({ sessionId, displayTitle, checked }) {
      const ref = React.useRef(null);
      const title = displayTitle || t('conversation.untitled');
      const archived = React.useSyncExternalStore(subscribeWorkspaces,
        () => getWorkspaces().archivedSessionIds.includes(sessionId));
      React.useLayoutEffect(() => {
        const mark = ref.current;
        if (!mark) return;
        pickers.set(mark, { id: sessionId, title });
        rowsChanged();
        return () => { pickers.delete(mark); rowsChanged(); };
      }, [archived, sessionId, title]);
      if (archived) return null;
      return h('button', {
        ref, type: 'button', role: 'checkbox', className: 'cctBatchPick',
        'aria-label': title, 'aria-checked': checked,
        onClick: event => { event.stopPropagation(); select(sessionId, event.shiftKey); },
      }, tick(checked));
    }

    function BatchRow(props) {
      const checked = React.useSyncExternalStore(subscribe, () => state.batch?.selected.has(props.sessionId));
      return checked === undefined ? null : h(BatchPick, { ...props, checked });
    }

    function Confirm({ request }) {
      const inFlight = React.useRef(false);
      const dialog = React.useRef(null);
      const restoreFocus = React.useRef(null);
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);
      const [result, setResult] = useState(null);
      const [completed, setCompleted] = useState(0);
      const verb = request.action;
      const batch = verb === 'batch';
      const failures = batch && result ? result.failures : [];
      const preview = batch && !result ? request.rows : failures;
      const close = () => { if (!inFlight.current) show(null); };
      useEffect(() => {
        restoreFocus.current = typeof document !== 'undefined' ? document.activeElement : null;
        const root = dialog.current;
        const initial = root?.querySelector?.('[data-modal-autofocus]');
        initial?.focus?.();
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (!inFlight.current) show(null);
            return;
          }
          if (event.key !== 'Tab' || root === null || root === undefined) return;
          const focusable = Array.from(root.querySelectorAll?.(
            'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ) ?? []).filter(element => !element.hidden);
          if (focusable.length === 0) {
            event.preventDefault();
            root.focus?.();
            return;
          }
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          const active = document.activeElement;
          if (event.shiftKey && (active === first || !root.contains?.(active))) {
            event.preventDefault();
            last.focus?.();
          } else if (!event.shiftKey && (active === last || !root.contains?.(active))) {
            event.preventDefault();
            first.focus?.();
          }
        };
        document.addEventListener('keydown', onKeyDown, true);
        return () => {
          document.removeEventListener('keydown', onKeyDown, true);
          try { restoreFocus.current?.focus?.(); } catch { /* opener is gone */ }
        };
      }, []);
      useEffect(() => {
        if (result !== null) dialog.current?.querySelector?.('[data-modal-autofocus]')?.focus?.();
      }, [result]);
      async function submit() {
        if (inFlight.current) return;
        inFlight.current = true;
        setBusy(true);
        setError(null);
        try {
          if (batch) {
            const report = await trashChats(request.rows, conversationTrashRequest, setCompleted);
            const retry = new Set(report.failures.map(item => item.id));
            update({ batch: retry.size && browser ? { ...emptyBatch(), selected: retry } : null });
            setResult(report);
          } else if (verb === 'project') {
            await scope.workspaces.delete(request.id);
            setResult(t('conversation.removedProject'));
          } else {
            const done = await conversationTrashRequest(verb, { id: request.id, title: request.title });
            setResult(t(verb === 'restore' ? 'conversation.restored'
              : (done.moved ? 'conversation.trashed' : 'conversation.queued')));
          }
          update({ revision: snapshot().revision + 1 });
        } catch (cause) { setError(errorLabel(cause)); }
        finally { inFlight.current = false; setBusy(false); }
      }
      return h('div', {
        className: 'cctModalBackdrop',
        onMouseDown: (event) => { if (event.target === event.currentTarget) close(); },
      },
      h('div', {
        ref: dialog, className: 'cctModal', role: 'dialog', 'aria-modal': 'true',
        'aria-labelledby': 'cctConfirmTitle', 'aria-describedby': 'cctConfirmDescription', tabIndex: -1,
      },
      h('h2', { id: 'cctConfirmTitle', className: 'cctModalTitle' },
        batch ? format(t(result ? 'conversation.batch.done' : 'conversation.batch.title'), { count: request.rows.length })
          : t(`conversation.action.${verb}`)),
      h('p', { id: 'cctConfirmDescription', className: 'cctModalDescription' },
        batch && result
          ? format(t('conversation.batch.summary'), { ...result, failed: failures.length })
          : format(t(`conversation.confirm.${verb}`), { name: request.title })),
      preview.length > 0 && h('ul', { className: 'cctBatchList', tabIndex: 0 },
        preview.map(row => h('li', { key: row.id }, row.title,
          row.detail && h('div', { className: 'cctBatchDetail' }, row.detail),
          row.error && h('div', { className: 'cctConversationError' }, errorLabel(row.error))))),
      busy && h('p', { role: 'status', className: 'cctModalStatus' },
        batch ? format(t('conversation.batch.progress'), { done: completed, count: request.rows.length }) : t('conversation.working')),
      busy && batch && h('progress', { className: 'cctBatchProgress', value: completed, max: request.rows.length,
        'aria-label': t('conversation.working') }),
      batch && result?.queued > 0 && h('p', { className: 'cctModalStatus' }, t('conversation.queued')),
      batch && failures.length > 0 && h('p', { className: 'cctModalStatus' }, t('conversation.batch.retry')),
      !batch && result !== null && h('p', { role: 'status', className: 'cctModalStatus' }, result),
      error !== null && h('p', { role: 'alert', className: 'cctConversationError' }, error),
      h('div', { className: 'cctModalFooter' },
        h('button', {
          type: 'button', className: 'cctButton', disabled: busy, onClick: close,
          'data-modal-autofocus': true,
        }, t(result === null ? 'conversation.cancel' : 'conversation.close')),
        result === null && h('button', {
          type: 'button', disabled: busy, onClick: submit,
          className: verb === 'restore' ? 'cctButton' : 'cctButton cctButtonDanger',
        }, t(batch ? 'conversation.action.queue' : `conversation.action.${verb}`)))));
    }

    function Overlay() {
      const { request } = React.useSyncExternalStore(subscribe, snapshot);
      return request === null ? null : h(Confirm, { key: `${request.action}:${request.id ?? ''}`, request });
    }

    function ManagementSection() {
      const { revision } = React.useSyncExternalStore(subscribe, snapshot);
      const workspaces = React.useSyncExternalStore(subscribeWorkspaces, getWorkspaces);
      const [trash, setTrash] = useState({ rows: [], status: 'loading', error: null });
      useEffect(() => {
        let current = true;
        // Retry while any row is still waiting to move. A chat that is open when
        // you delete it cannot be moved until it closes, and nothing else would
        // wake this page up again — without the poll the user sees "waiting to
        // move" forever and concludes the delete did nothing.
        //
        // Bounded on purpose: a row that can never move (a permission error, a
        // session held open elsewhere) must not turn into an endless 4-second
        // request loop while this page is open. After the cap the row keeps its
        // "waiting" label and the user can reload to try again.
        const MAX_POLLS = 30;
        let timer = null;
        let polls = 0;
        let inFlight = false;
        const load = () => {
          // Never overlap two list requests: a slow host plus a 4 s timer would
          // otherwise queue up calls faster than they complete.
          if (inFlight) return;
          inFlight = true;
          conversationTrashRequest('list').then(rows => {
            if (!current) return;
            setTrash({ rows, status: 'ready', error: null });
            const waiting = rows.some(row => row.moved === false);
            if (waiting && polls < MAX_POLLS) {
              polls += 1;
              timer = setTimeout(load, 4000);
            }
          }).catch(cause => {
            if (current) setTrash({ rows: [], status: 'error', error: errorLabel(cause) });
          }).finally(() => { inFlight = false; });
        };
        load();
        return () => { current = false; if (timer !== null) clearTimeout(timer); };
      }, [revision]);

      const row = (id, title, detail, action) => h('div', { className: 'cctConversationRow', key: id },
        h('div', { className: 'cctConversationRowText' },
          h('div', { className: 'cctTitle' }, title),
          h('div', { className: 'cctHint' }, detail)),
        h('button', {
          type: 'button', className: action === 'project' ? 'cctButton cctButtonDanger' : 'cctButton',
          onClick: () => show({ id, title, action }),
          'aria-label': `${t(`conversation.action.${action}`)} · ${title}`,
        }, t(`conversation.action.${action}`)));

      return h('div', { className: 'cctRoot' },
        h('section', { className: 'cctCard' },
          h('h3', { className: 'cctTitle' }, t('conversation.trash')),
          h('div', { className: 'cctHint' }, t('conversation.trashHint')),
          trash.status === 'loading' && h('div', { role: 'status' }, t('conversation.working')),
          trash.error !== null && h('div', { role: 'alert', className: 'cctConversationError' }, trash.error),
          trash.status === 'ready' && trash.rows.length === 0 && h('div', { className: 'cctHint' }, t('conversation.empty')),
          trash.rows.map(entry => row(entry.id, entry.title || t('conversation.untitled'),
            t(entry.moved ? 'conversation.trashed' : 'conversation.waiting'), 'restore'))),
        h('section', { className: 'cctCard' },
          h('h3', { className: 'cctTitle' }, t('conversation.projects')),
          h('div', { className: 'cctHint' }, t('conversation.projectsHint')),
          workspaces.items.map(project => row(project.workspaceId, project.title || project.path, project.path, 'project'))));
    }

    const register = (name, id, Component, options = {}) => {
      scope.slots.inject(name, function* () { yield scope.slots.register({ name, id, ...options }, Component); });
    };
    register('settings.section', 'custom-theme-conversations', ManagementSection, {
      order: 33, label: () => t('conversation.nav'),
    });
    register('shell.overlay', 'custom-theme-conversation-confirm', Overlay);
    register('sidebar.workspaces.header.action', 'custom-theme-batch-header', BatchHeader);
    register('sidebar.workspaces.session.row.action', 'custom-theme-batch-row', BatchRow, { order: 10 });
    register('sidebar.workspaces.session.menu.item', 'custom-theme-select-conversations',
      function SelectChatsItem({ sessionId, useMenuOpenState }) {
        const [, setOpen] = useMenuOpenState();
        const archived = React.useSyncExternalStore(subscribeWorkspaces,
          () => getWorkspaces().archivedSessionIds.includes(sessionId));
        return archived ? null : h('button', {
          type: 'button', role: 'menuitem', className: 'cctConversationMenuAction cctBatchMenu',
          onClick: () => { setOpen(false); startBatch(sessionId); },
        }, t('conversation.batch.start'));
      }, { order: 405 });
    register('sidebar.workspaces.session.menu.item', 'custom-theme-trash-conversation',
      function TrashMenuItem({ sessionId, displayTitle, useMenuOpenState }) {
        const [, setOpen] = useMenuOpenState();
        return h('button', {
          type: 'button', role: 'menuitem', className: 'cctConversationMenuAction',
          onClick: () => {
            setOpen(false);
            show({ action: 'queue', id: sessionId, title: displayTitle || t('conversation.untitled') });
          },
        }, t('conversation.menu'));
      }, { order: 410 });
  });
}
