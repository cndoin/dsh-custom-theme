const REASONING_CSS = `
.cctEffort {
  --effort-accent: var(--dsw-alias-brand-primary, Highlight);
  --effort-ink: var(--dsw-alias-label-primary, CanvasText);
  margin: 6px 4px 2px;
  padding: 7px 6px 0;
  border-top: 1px solid var(--dsw-alias-border-l2, GrayText);
  color: var(--effort-ink);
}
.cctEffortHeader {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  width: 100%; padding: 2px 0; border: 0; background: transparent;
  text-align: start; color: inherit; font: inherit; font-size: 12px;
  cursor: pointer;
}
.cctEffortHeader:focus-visible,
.cctEffortRail:has(.cctEffortRange:focus-visible):not(:has(.cctEffortThumb)) {
  outline: 2px solid var(--effort-accent); outline-offset: 1px; border-radius: 5px;
}
.cctEffort:not([data-dragging="true"]) .cctEffortRail:has(.cctEffortRange:focus-visible) .cctEffortThumb {
  outline: 1px solid var(--effort-accent); outline-offset: 3px;
}
.cctEffortValue {
  min-width: 0; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--dsw-alias-label-secondary, var(--effort-ink)); font-weight: 600;
}
.cctEffort[data-max="true"] .cctEffortValue {
  color: color-mix(in srgb, var(--effort-accent) 61%, var(--effort-ink));
}
.cctEffortRail { position: relative; height: 34px; }
.cctEffortVisual {
  --effort-neutral: color-mix(in srgb, var(--effort-ink) 32%, transparent);
  --effort-tone: color-mix(in srgb, var(--effort-neutral), var(--effort-accent) var(--effort-depth));
  position: absolute; inset: 0 8px;
  pointer-events: none;
}
.cctEffortTrack {
  position: absolute; inset: 50% 0 auto; height: 12px;
  overflow: hidden; transform: translateY(-50%);
  border-radius: 4px;
  background: color-mix(in srgb, var(--effort-ink) 12%, transparent);
  box-shadow: inset 0 1px color-mix(in srgb, var(--effort-ink) 12%, transparent);
}
.cctEffortFill {
  position: absolute; inset: 0;
  clip-path: inset(0 calc(100% - var(--effort-position)) 0 0);
  background-color: var(--effort-tone);
  background-image: linear-gradient(180deg, #fff2, transparent 48%, #0003);
}
.cctEffortSweep {
  position: absolute; inset: 0 auto 0 0; width: 42%;
  background: linear-gradient(96deg, transparent 3%, #fff4 42%, #fff 86%, #fff0);
  mix-blend-mode: screen;
  opacity: 0;
}
.cctEffortSpark {
  position: absolute; top: 0; left: 0; width: var(--effort-spark-size);
  height: var(--effort-spark-size);
  opacity: 0; background: white;
}
.cctEffortStop {
  position: absolute; top: calc(50% + 10px);
  width: 1px; height: 4px; border-radius: 1px; transform: translateX(-50%);
  background: color-mix(in srgb, var(--effort-ink) 35%, transparent);
}
.cctEffortStop[data-active="true"] {
  width: 4px; background: var(--effort-tone);
}
.cctEffortThumb {
  position: absolute; top: 50%; left: var(--effort-position);
  width: 16px; height: 16px; box-sizing: border-box;
  transform: translate(-50%, -50%);
  border: 2px solid color-mix(in srgb, white 90%, var(--effort-tone));
  border-radius: 2px;
  background: color-mix(in srgb, var(--effort-tone) 59%, var(--dsw-specific-input-major, Canvas));
  box-shadow: inset 0 0 0 1px #fff3,
    0 0 0 1px color-mix(in srgb, var(--effort-tone) 75%, var(--effort-ink)), 0 1px 4px #0004;
}
.cctEffortRange {
  position: absolute; inset: 0; width: 100%; height: 100%; box-sizing: border-box;
  margin: 0; appearance: none; background: transparent; outline: none;
  cursor: grab; touch-action: none;
}
.cctEffortRange::-webkit-slider-thumb { appearance: none; width: 16px; height: 16px; }
.cctEffortRange::-moz-range-thumb { width: 16px; height: 16px; border: 0; background: transparent; }
.cctEffort[data-dragging="true"] .cctEffortRange { cursor: grabbing; }
.cctEffortRange[aria-disabled="true"], .cctEffortHeader:disabled { cursor: default; }
@media (prefers-reduced-motion: no-preference) {
  .cctEffortSweep {
    animation: cctEffortFlow 2200ms cubic-bezier(.35, .05, .45, 1) infinite;
  }
  .cctEffortSpark {
    animation: cctEffortShimmer 2200ms ease-out infinite;
    animation-delay: var(--effort-spark-delay);
  }
  .cctEffort[data-max="true"] .cctEffortThumb::before,
  .cctEffort[data-max="true"] .cctEffortThumb::after {
    content: ""; position: absolute; border-radius: 2px; opacity: 0;
  }
  .cctEffort[data-max="true"] .cctEffortThumb::before {
    inset: 1px; background: white;
    animation: cctEffortCharge 2200ms ease-out infinite;
  }
  .cctEffort[data-max="true"] .cctEffortThumb::after {
    inset: -3px; border: 1px solid var(--effort-tone);
    box-shadow: 0 0 7px var(--effort-tone);
    animation: cctEffortRadiate 2200ms ease-out infinite;
  }
  @keyframes cctEffortFlow {
    0% { opacity: 0; transform: translateX(-105%); }
    12% { opacity: .95; }
    58% { opacity: .85; }
    76%, 100% { opacity: 0; transform: translateX(255%); }
  }
  @keyframes cctEffortShimmer {
    0%, 12% { opacity: 0; transform: translateX(0) scale(.4); }
    22% { opacity: .95; transform: translateX(3px) scale(1); }
    40%, 100% { opacity: 0; transform: translate(12px, var(--effort-spark-drift)) scale(.6); }
  }
  @keyframes cctEffortCharge {
    0%, 49%, 88%, 100% { opacity: 0; }
    64% { opacity: .86; }
  }
  @keyframes cctEffortRadiate {
    0%, 54% { opacity: 0; transform: scale(.82); }
    63% { opacity: .8; transform: scale(1.08); }
    90%, 100% { opacity: 0; transform: scale(1.68); }
  }
}
@media (forced-colors: active) {
  .cctEffortTrack, .cctEffortStop { forced-color-adjust: none; background: GrayText; }
  .cctEffortFill, .cctEffortThumb, .cctEffortStop[data-active="true"] {
    forced-color-adjust: none; background: Highlight;
  }
  .cctEffortThumb { border-color: Canvas; outline: 1px solid CanvasText; }
  .cctEffortSweep, .cctEffortSpark, .cctEffortThumb::before, .cctEffortThumb::after { display: none; }
}
`;

const EFFORT_SPARKS = [[7, 54], [13, 26], [21, 68], [27, 38], [35, 16], [41, 62],
  [48, 36], [54, 71], [60, 20], [66, 52], [73, 34], [80, 65], [88, 25], [95, 57]];

export function reasoningView(state, t) {
  const { current } = state;
  if (current == null || state.routable === false) return null;
  const model = state.groups.find(group => group.id === current.provider)
    ?.models.find(entry => entry.id === current.model);
  const reasoning = model?.reasoning;
  if (!reasoning?.efforts.length) return null;
  // DSH's adapter contract orders the explicit levels from least to greatest.
  const lastLevel = reasoning.efforts.length - 1;
  const choices = reasoning.efforts.map((effort, level) => ({
    id: effort.id, label: effort.name, depth: lastLevel === 0 ? 1 : level / lastLevel,
  }));
  if (reasoning.defaultEffort === undefined) {
    choices.unshift({ id: undefined, label: t('reasoning.default'), depth: 0 });
  }
  if (choices.length < 2) return null;
  const key = JSON.stringify([current.provider, current.model, choices.map(choice => choice.id)]);
  const selected = choices.findIndex(choice => choice.id === (current.reasoningEffort ?? reasoning.defaultEffort));
  const pending = state.pending;
  const pendingIndex = pending?.provider === current.provider && pending.model === current.model
    ? choices.findIndex(choice => choice.id === (pending.reasoningEffort ?? reasoning.defaultEffort)) : -1;
  return { current, choices, key, selected, pendingIndex };
}

export function reasoningAppearance({ choices, selected, pendingIndex }, preview, locked) {
  const last = choices.length - 1;
  const visibleIndex = pendingIndex >= 0 ? pendingIndex : selected;
  const position = preview ?? Math.max(0, visibleIndex) / last;
  const index = Math.round(position * last);
  const hasPosition = preview !== null || visibleIndex >= 0;
  const depth = hasPosition ? choices[index].depth : 0;
  const animate = !locked && preview === null && pendingIndex < 0 && selected === last;
  return { position, index, hasPosition, depth, animate };
}

function ReasoningControl({ directory, locked, reportFailure, t }) {
  const { store } = directory;
  const state = React.useSyncExternalStore(store.subscribe, store.getSnapshot);
  const view = reasoningView(state, t);
  if (view === null) return null;
  return h(ReasoningRange, { key: view.key, view, directory, locked: locked || state.pending != null, reportFailure, t });
}

function ReasoningRange({ view, directory, locked, reportFailure, t }) {
  const [preview, setPreview] = useState(null);
  const gesture = React.useRef(null);
  const range = React.useRef(null);
  const saving = React.useRef(false);
  const { choices, selected } = view;
  const max = choices.length - 1;
  const { position, index, hasPosition, depth, animate } = reasoningAppearance(view, preview, locked);
  const label = hasPosition ? choices[index].label : view.current.reasoningEffort;

  async function commit(nextIndex, startedAt = selected) {
    const latest = directory.store.getSnapshot();
    const currentView = reasoningView(latest, t);
    if (locked || saving.current || latest.pending != null || currentView?.key !== view.key
      || currentView.selected !== startedAt || nextIndex === currentView.selected) return;
    const effort = currentView.choices[nextIndex];
    if (effort === undefined) return;
    const { provider, model } = currentView.current;
    saving.current = true;
    try {
      const result = await directory.select({
        provider, model, ...(effort.id === undefined ? {} : { reasoningEffort: effort.id }),
      });
      if (!result?.ok) reportFailure(t('reasoning.error'));
    } catch {
      reportFailure(t('reasoning.error'));
    } finally {
      saving.current = false;
    }
  }

  function pointerPosition(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - rect.left - 8) / Math.max(1, rect.width - 16)));
  }

  function cancelGesture() {
    gesture.current = null;
    setPreview(null);
  }

  return h('div', { className: 'cctEffort', 'data-dragging': preview !== null, 'data-max': animate },
    h('button', {
      type: 'button', role: 'menuitem', className: 'cctEffortHeader', disabled: locked,
      onClick: () => range.current?.focus(),
    },
    h('span', null, t('reasoning.label')),
    h('span', { className: 'cctEffortValue', title: label }, label)),
    h('div', { className: 'cctEffortRail', dir: 'ltr' },
      h('div', {
        className: 'cctEffortVisual', 'aria-hidden': true,
        style: { '--effort-position': `${position * 100}%`, '--effort-depth': `${depth * 100}%` },
      },
      h('div', { className: 'cctEffortTrack' },
        h('div', { className: 'cctEffortFill' },
          animate && h('span', { className: 'cctEffortSweep' }),
          animate && EFFORT_SPARKS.map(([x, y], spark) => h('span', {
            key: x, className: 'cctEffortSpark',
            style: {
              left: `${x}%`, top: `${y}%`,
              '--effort-spark-delay': `${x * 10 + (spark % 3) * 30 - 250}ms`,
              '--effort-spark-size': spark % 4 === 0 ? '3px' : '2px',
              '--effort-spark-drift': spark % 2 === 0 ? '-3px' : '3px',
            },
          })))),
      choices.map((_, step) => h('span', {
        key: step, className: 'cctEffortStop', 'data-active': hasPosition && index === step,
        style: { left: `${step / max * 100}%` },
      })),
      hasPosition && h('span', { className: 'cctEffortThumb' })),
      h('input', {
        ref: range, className: 'cctEffortRange', type: 'range', min: 0, max, step: 1, value: index,
        'aria-label': t('reasoning.label'), 'aria-valuetext': label, 'aria-disabled': locked,
        onKeyDown: event => {
          if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
            event.stopPropagation();
            if (locked || gesture.current !== null) event.preventDefault();
          } else if (event.key === 'Escape' && gesture.current !== null) {
            event.stopPropagation();
            event.preventDefault();
            cancelGesture();
          }
        },
        onChange: event => { if (gesture.current === null) void commit(event.currentTarget.valueAsNumber); },
        onPointerDown: event => {
          if (locked || saving.current || gesture.current !== null || !event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          gesture.current = { pointerId: event.pointerId, selected };
          setPreview(pointerPosition(event));
        },
        onPointerMove: event => {
          if (gesture.current?.pointerId === event.pointerId) setPreview(pointerPosition(event));
        },
        onPointerUp: event => {
          if (gesture.current?.pointerId !== event.pointerId) return;
          const startedAt = gesture.current.selected;
          cancelGesture();
          void commit(Math.round(pointerPosition(event) * max), startedAt);
        },
        onPointerCancel: event => {
          if (gesture.current?.pointerId === event.pointerId) cancelGesture();
        },
        onLostPointerCapture: event => {
          if (gesture.current?.pointerId === event.pointerId) cancelGesture();
        },
      })),
  );
}

function registerReasoningSlider(ctx, t) {
  ctx.inject(['modelDirectories', 'sessions'], scope => {
    scope.slots.inject('conversation.input.model.options', function* () {
      yield scope.slots.register({
        name: 'conversation.input.model.options',
        id: 'custom-theme-reasoning',
        inject: sessionId => ({
          t,
          directory: sessionId === undefined || scope.sessions.subagentAddress(sessionId) !== undefined
            ? null : scope.modelDirectories.directoryFor(sessionId),
          sessionId,
        }),
      }, function ReasoningSlot({ sessionId, directory, ...props }) {
        return directory === null ? null : h(ReasoningControl, { ...props, key: sessionId, directory });
      });
    });
  });
}
