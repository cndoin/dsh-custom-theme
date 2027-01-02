import { conversationTrashRoute, createConversationTrash } from './conversation-trash.js';

/** Cordis plugin name used by loader diagnostics. */
export const name = 'custom-theme'

/** @param ctx - host cordis context. */
export function apply(ctx) {
  ctx.inject(['connection', 'workspaceRegistry', 'sessionPersistence', 'sessions'], scope => {
    if (typeof scope.connection.fetch?.register !== 'function') return;
    const service = createConversationTrash({
      persistence: scope.sessionPersistence, workspaces: scope.workspaceRegistry,
      sessions: scope.sessions, log: scope.logger,
      activity: id => scope.waterfall('workspace/session-activity', { sessionId: id }, () => Promise.resolve([])),
    });
    scope.effect(() => scope.connection.fetch.register(conversationTrashRoute(service, scope.logger)),
      'custom-theme: conversation trash route');
    void service.list().catch(error => scope.logger.warn('Conversation trash could not load: %s', error.message));
  });
}
