import { PersistedSessionDataService } from '@deepseek-ai/dsh-session-data-persisted'
import { afterEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { AgentModel, modelSelectionProjectionDefinition, type Agent, type ModelSelection } from '@deepseek-ai/dsh-agent'
import { SessionId, buildSessionHeader, checkSessionLog } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { Session } from '@deepseek-ai/dsh-session-store'
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { initializeRoleModel } from '../src/app/role-models.ts'

const contexts: Context[] = []
afterEach(async () => { await Promise.all(contexts.splice(0).map(ctx => ctx.fiber.dispose())); vi.restoreAllMocks() })
function fixture() {
  const ctx = new Context(); contexts.push(ctx)
  const resolve = vi.fn(async (value: ModelSelection) => value)
  const flush = vi.fn(async () => {})
  ctx.reflect.provide('llm', { resolveCallConfig: resolve })
  ctx.reflect.provide('sessionPersistence', { flush })
  const id = SessionId('role-model')
  const data = new ArraySessionData(checkSessionLog(id, buildSessionHeader(id), [], undefined, 'snapshot'), new PersistedSessionDataService(ctx))
  const session = Session.fromData(data, { mode: 'create' })
  const state = () => session.snapshotEvents().reduce((value, event) => modelSelectionProjectionDefinition.apply(value, event), modelSelectionProjectionDefinition.init(session.header, session.inheritedEventCount))
  const model = new AgentModel(state, session, { provider: 'host', model: 'default', reasoningEffort: ReasoningEffortId('high') } as never)
  const agent = { ctx, session, model } as unknown as Agent
  return { ctx, agent, resolve, flush }
}
it('records a role selection in the real agent projection without changing host defaults', async () => {
  const { ctx, agent, flush } = fixture()
  await initializeRoleModel(ctx, agent, { provider: 'worker-provider', model: 'worker-model' })
  expect(agent.model.current()).toEqual({ provider: 'worker-provider', model: 'worker-model' })
  expect(agent.session.snapshotEvents().filter(event => event.type === 'model/selection')).toHaveLength(1)
  expect(flush).toHaveBeenCalledOnce()
})
it('keeps an explicit subsequent choice and the already captured route', async () => {
  const { ctx, agent } = fixture()
  await initializeRoleModel(ctx, agent, { provider: 'worker', model: 'one' })
  const captured = agent.model.current()
  const manual = { provider: 'manual', model: 'two', reasoningEffort: ReasoningEffortId('low') }
  agent.model.select(manual)
  expect(captured).toEqual({ provider: 'worker', model: 'one' })
  expect(agent.model.current()).toEqual(manual)
  await initializeRoleModel(ctx, agent, { provider: 'worker', model: 'new' })
  expect(agent.model.current()).toEqual(manual)
})
it.each(['header', 'selection'])('preserves a resumed Session with existing %s', async kind => {
  const { ctx, agent, resolve } = fixture()
  const existing = { provider: 'existing', model: 'keep' }
  if (kind === 'header') agent.session.append('request/header', { header: { config: existing }, reason: 'initial' })
  else agent.model.select(existing)
  await initializeRoleModel(ctx, agent, { provider: 'worker', model: 'new' })
  expect(resolve).not.toHaveBeenCalled()
  expect(agent.model.current()).toEqual(existing)
})
it('inherits the host when unset and fails unavailable routes before recording', async () => {
  const { ctx, agent, resolve } = fixture()
  await initializeRoleModel(ctx, agent, null)
  expect(agent.model.current()).toMatchObject({ provider: 'host', model: 'default' })
  resolve.mockRejectedValueOnce(new Error('unknown provider'))
  await expect(initializeRoleModel(ctx, agent, { provider: 'unknown', model: 'x' })).rejects.toThrow('unknown provider')
  expect(agent.session.snapshotEvents().some(event => event.type === 'model/selection')).toBe(false)
})
