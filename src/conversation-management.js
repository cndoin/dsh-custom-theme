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
.cctConversationError { color: var(--dsw-alias-state-error-primary, #c53647); }
`;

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

function registerConversationManagement(ctx, t, requireModule) {
  ctx.inject(['workspaces'], scope => {
    const { Button, Modal } = requireModule('@deepseek-ai/dsh-client-ui-primitives');
    if (Button === undefined || Modal === undefined) return;
    const listeners = new Set();
    let state = { request: null, revision: 0 };
    const subscribe = listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    };
    const snapshot = () => state;
    const update = patch => {
      state = { ...state, ...patch };
      listeners.forEach(listener => listener());
    };
    const show = request => update({ request });
    const subscribeWorkspaces = listener => scope.workspaces.list.subscribe(listener);
    const getWorkspaces = () => scope.workspaces.list.getSnapshot();
    const errorLabel = error => {
      const reason = error?.message;
      const codes = ['active', 'dependent', 'unsupported', 'changed', 'missing', 'conflict', 'unavailable', 'failed'];
      return t(codes.includes(reason) ? `conversation.error.${reason}` : 'conversation.error.failed');
    };

    function Confirm({ request }) {
      const inFlight = React.useRef(false);
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);
      const [result, setResult] = useState(null);
      const verb = request.action;
      const close = () => { if (!inFlight.current) show(null); };
      async function submit() {
        if (inFlight.current) return;
        inFlight.current = true;
        setBusy(true);
        setError(null);
        try {
          if (verb === 'project') {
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
      return h(Modal, {
        open: true, onClose: close, closeLabel: t('conversation.close'),
        title: t(`conversation.action.${verb}`),
        description: format(t(`conversation.confirm.${verb}`), { name: request.title }),
        footer: h(React.Fragment, null,
          h(Button, { variant: 'outline', disabled: busy, onClick: close, 'data-modal-autofocus': true },
            t(result === null ? 'conversation.cancel' : 'conversation.close')),
          result === null && h(Button, {
            variant: 'outline', disabled: busy, onClick: submit,
            className: verb === 'restore' ? undefined : 'cctButtonDanger',
          }, t(`conversation.action.${verb}`))),
      },
      busy && h('p', { role: 'status' }, t('conversation.working')),
      result !== null && h('p', { role: 'status' }, result),
      error !== null && h('p', { role: 'alert', className: 'cctConversationError' }, error));
    }

    function Overlay() {
      const { request } = React.useSyncExternalStore(subscribe, snapshot);
      return request === null ? null : h(Confirm, { key: `${request.action}:${request.id}`, request });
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
