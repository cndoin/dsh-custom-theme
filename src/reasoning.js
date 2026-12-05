// Slider visuals adapted from Bai-2008/dsh-better-panel (MIT).
// See LICENSE for the upstream copyright notices.
const EFFORT_TRACK_INSET = 10;
const REASONING_CSS = `
.cctEffort {
  --effort-blue: #4d93f8;
  --effort-violet: #9333ea;
  --effort-highlight: var(--dsw-alias-brand-primary, #a881ff);
  --effort-nebula: color-mix(in srgb, #ad49ea 78%, var(--effort-highlight));
  --effort-ink: var(--dsw-alias-label-primary, CanvasText);
  --effort-text-blue: #235daa;
  --effort-text-violet: #6633a8;
  margin: 6px 4px 4px;
  padding: 9px 10px 3px;
  border: 1px solid color-mix(in srgb, var(--effort-violet) 27%, transparent);
  border-radius: 12px;
  color: var(--effort-ink);
  background: color-mix(in srgb, var(--effort-ink) 6%, transparent);
}
body[data-ds-dark-theme] .cctEffort {
  --effort-text-blue: #78b2ff;
  --effort-text-violet: #bd9bff;
}
.cctEffortHeader {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  width: 100%; padding: 0 1px; border: 0; background: transparent;
  text-align: start; color: inherit; font: inherit; font-size: 13px;
  cursor: pointer;
}
.cctEffortHeader:focus-visible,
.cctEffortRail:has(.cctEffortRange:focus-visible):not(:has(.cctEffortThumb)) {
  outline: 2px solid var(--effort-text-blue); outline-offset: 2px; border-radius: 5px;
}
.cctEffort:not([data-dragging="true"]) .cctEffortRail:has(.cctEffortRange:focus-visible) .cctEffortThumb {
  outline: 2px solid var(--effort-text-blue); outline-offset: 2px;
}
.cctEffortValue {
  min-width: 0; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--dsw-alias-label-secondary, var(--effort-ink)); font-weight: 600;
}
.cctEffort[data-colored="true"] .cctEffortValue {
  color: color-mix(in srgb, var(--effort-text-blue), var(--effort-text-violet) var(--effort-depth));
}
.cctEffortRail { position: relative; height: 40px; }
.cctEffortVisual {
  --effort-offset: calc(${EFFORT_TRACK_INSET}px + (100% - ${2 * EFFORT_TRACK_INSET}px) * var(--effort-position));
  --effort-tone: color-mix(in srgb, var(--effort-blue), var(--effort-violet) var(--effort-depth));
  position: absolute; inset: 0 4px;
  pointer-events: none;
}
.cctEffortTrack {
  position: absolute; inset: 50% 0 auto; height: 20px;
  overflow: hidden; transform: translateY(-50%);
  border-radius: 999px; corner-shape: round;
  background: color-mix(in srgb, var(--effort-ink) 11%, transparent);
}
.cctEffortFill {
  position: absolute; inset: 0 auto 0 0; width: var(--effort-offset);
  background: linear-gradient(90deg, var(--effort-blue), var(--effort-tone));
}
.cctEffort[data-max="true"] .cctEffortFill {
  width: 100%;
  background:
    radial-gradient(ellipse at 69% 56%, #e1b9ff63, transparent 52%),
    linear-gradient(90deg, #3789f5, #6964fb 48%, var(--effort-nebula));
}
.cctEffort[data-colored="false"] .cctEffortFill { display: none; }
.cctEffortStars, .cctEffortSweep { position: absolute; inset: 0; }
.cctEffortSweep {
  background: linear-gradient(100deg, transparent 24%, #fff5 54%, transparent 83%);
  opacity: 0;
}
.cctEffortSpark { position: absolute; inset-inline: 0; height: 3px; opacity: 0; }
.cctEffortSpark::after {
  content: ""; position: absolute; left: 100%; top: 0; width: 3px; height: 3px;
  transform: translateX(-50%) scale(var(--effort-brightness));
  border-radius: 50%; corner-shape: round;
  background: #fff;
  box-shadow: 0 0 5px color-mix(in srgb, #ede0ff 65%, var(--effort-highlight));
  opacity: var(--effort-brightness);
}
.cctEffortStop {
  position: absolute; top: 50%; width: 3px; height: 3px;
  transform: translate(-50%, -50%); border-radius: 50%; corner-shape: round;
  background: color-mix(in srgb, var(--effort-ink) 38%, transparent);
}
.cctEffortStop[data-filled="true"] { background: #ffffff94; }
.cctEffort[data-max="true"] .cctEffortStop { visibility: hidden; }
.cctEffortThumb {
  position: absolute; top: 50%; left: var(--effort-offset);
  width: 26px; height: 26px; box-sizing: border-box;
  transform: translate(-50%, -50%); border-radius: 50%; corner-shape: round;
  background: linear-gradient(150deg, #fff 62%, #eff3fa);
  box-shadow: inset 0 1px 0 #fff, 0 1px 4px #0003, 0 0 0 1px #0001;
}
.cctEffort[data-max="true"] .cctEffortThumb {
  box-shadow: inset 0 1px 0 #fff, 0 0 0 1px #0001,
    0 0 10px color-mix(in srgb, var(--effort-nebula) 62%, transparent), 0 2px 4px #0002;
}
.cctEffortRange {
  position: absolute; inset: 0; width: 100%; height: 100%; box-sizing: border-box;
  margin: 0; appearance: none; background: transparent; outline: none;
  cursor: grab; touch-action: none;
}
.cctEffortRange::-webkit-slider-thumb { appearance: none; width: 26px; height: 26px; }
.cctEffortRange::-moz-range-thumb { width: 26px; height: 26px; border: 0; background: transparent; }
.cctEffort[data-dragging="true"] .cctEffortRange { cursor: grabbing; }
.cctEffortRange[aria-disabled="true"], .cctEffortHeader:disabled { cursor: default; }
@media (prefers-reduced-motion: no-preference) {
  .cctEffortSweep { animation: cctEffortNebula 2400ms linear infinite; opacity: 1; }
  .cctEffortSpark { animation: cctEffortStarDrift linear infinite; }
  @keyframes cctEffortNebula {
    from { transform: translateX(100%); }
    to { transform: translateX(-100%); }
  }
  @keyframes cctEffortStarDrift {
    0% { transform: translate3d(0,0,0); opacity: 0; }
    6%, 94% { opacity: 1; }
    100% { transform: translate3d(-100%,0,0); opacity: 0; }
  }
}
@media (forced-colors: active) {
  .cctEffortTrack, .cctEffortStop { forced-color-adjust: none; background: GrayText; }
  .cctEffortFill, .cctEffortThumb, .cctEffortStop[data-filled="true"] {
    forced-color-adjust: none; background: Highlight;
  }
  .cctEffortThumb { outline: 1px solid CanvasText; }
  .cctEffortStars, .cctEffortSweep { display: none; }
}
`;

// Distribute the upstream starfield over different heights, phases and speeds.
const EFFORT_STARS = Array.from({ length: 22 }, (_, index) => {
  const step = index + 1;
  const phase = (step * 0.6180339887498949) % 1;
  const height = 14 + ((step * 13) % 23) / 22 * 62;
  const duration = 1.5 * (0.92 + ((step * 17) % 23) / 22 * 0.16);
  const brightness = 0.5 + ((step * 7) % 23) / 44;
  return {
    top: `${height}%`, animationDuration: `${duration}s`,
    animationDelay: `${-phase * duration}s`, '--effort-brightness': brightness,
  };
});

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
  const effortId = choices[index].id;
  const colored = hasPosition && effortId !== undefined && !/^(?:off|none)$/i.test(effortId);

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
    const inset = EFFORT_TRACK_INSET + 4;
    return Math.min(1, Math.max(0, (event.clientX - rect.left - inset) / Math.max(1, rect.width - 2 * inset)));
  }

  function cancelGesture() {
    gesture.current = null;
    setPreview(null);
  }

  return h('div', {
    className: 'cctEffort', 'data-dragging': preview !== null, 'data-max': animate,
    'data-colored': colored, style: { '--effort-depth': `${depth * 100}%` },
  },
    h('button', {
      type: 'button', role: 'menuitem', className: 'cctEffortHeader', disabled: locked,
      onClick: () => range.current?.focus(),
    },
    h('span', null, t('reasoning.label')),
    h('span', { className: 'cctEffortValue', title: label }, label)),
    h('div', { className: 'cctEffortRail', dir: 'ltr' },
      h('div', {
        className: 'cctEffortVisual', 'aria-hidden': true,
        style: { '--effort-position': position },
      },
      h('div', { className: 'cctEffortTrack' },
        h('div', { className: 'cctEffortFill' },
          animate && h('span', { className: 'cctEffortSweep' }),
          animate && h('div', { className: 'cctEffortStars' }, EFFORT_STARS.map((style, star) => h('span', {
            key: star, className: 'cctEffortSpark', style,
          }))))),
      choices.map((choice, step) => {
        const stop = step / max;
        return h('span', {
          key: choice.id ?? 'provider-default', className: 'cctEffortStop',
          'data-filled': colored && stop <= position,
          style: { left: `calc(${stop * 100}% + ${(1 - 2 * stop) * EFFORT_TRACK_INSET}px)` },
        });
      }),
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

function registerReasoningSlider(ctx, t, controller) {
  const getEnabled = () => controller.get().reasoningSlider;
  ctx.inject(['modelDirectories', 'sessions'], scope => {
    scope.slots.inject('conversation.input.model.options', function* () {
      yield scope.slots.register({
        name: 'conversation.input.model.options',
        id: 'custom-theme-reasoning',
        inject: sessionId => ({ sessionId }),
      }, function ReasoningSlot({ sessionId, ...props }) {
        const enabled = React.useSyncExternalStore(controller.subscribe, getEnabled);
        if (!enabled || sessionId === undefined || scope.sessions.subagentAddress(sessionId) !== undefined) return null;
        return h(ReasoningControl, {
          ...props, key: sessionId, t, directory: scope.modelDirectories.directoryFor(sessionId),
        });
      });
    });
  });
}
