import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'

const TMP_CONFIG = path.join(os.tmpdir(), `dsh-prompt-spice-test-${process.pid}.json`)
process.env.DSH_PROMPT_SPICE_CONFIG = TMP_CONFIG

const mod = await import('../lib/index.js')
const {
  apply,
  decorateDecision,
  createNoticeMessage,
  HIDDEN_SOURCE_KIND,
  normalizeConfig,
  loadConfig,
  saveConfig,
  statusSnapshot,
  currentPrefix,
  systemSectionText,
  armorSectionText,
  ARMOR_SECTION_NAME,
  ARMOR_SECTION_ORDER,
  GENITAL_TEXT,
  genitalSectionText,
  GENITAL_SECTION_NAME,
  GENITAL_SECTION_ORDER,
  currentUserNotice,
  SYSTEM_SECTION_NAME,
  SYSTEM_SECTION_ORDER,
  createApiHandler,
  LEVELS,
  API_PREFIX,
  DEFAULT_LEVEL,
} = mod

function rmConfig() {
  try { fs.unlinkSync(TMP_CONFIG) } catch { /* 没有就算了 */ }
}

function fakeCtx() {
  const listeners = new Map()
  const routes = []
  const sections = []
  const proxy = {
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
    systemPrompt: {
      section(section) {
        sections.push(section)
        return () => {}
      },
    },
    effect(fn) {
      return fn()
    },
  }
  return {
    listeners,
    routes,
    sections,
    ctx: {
      on(name, fn) {
        listeners.set(name, fn)
        return () => listeners.delete(name)
      },
      inject(_deps, fn) {
        fn(proxy)
      },
      effect(fn) {
        return fn()
      },
    },
  }
}

function makeReq({ method = 'GET', url = '/', body, headers = { host: '127.0.0.1:36065' } } = {}) {
  const req = new EventEmitter()
  req.method = method
  req.url = url
  req.headers = headers
  req.socket = { remoteAddress: '127.0.0.1' }
  req.destroy = () => {}
  queueMicrotask(() => {
    if (body !== undefined) req.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)))
    req.emit('end')
  })
  return req
}

function makeRes() {
  const res = {
    code: 0,
    headers: {},
    body: '',
    writeHead(code, headers) { this.code = code; this.headers = headers || {} },
    end(text) { this.body = String(text ?? '') },
  }
  return res
}

async function callApi(handler, opts) {
  const req = makeReq(opts)
  const res = makeRes()
  await handler(req, res)
  return { code: res.code, json: JSON.parse(res.body) }
}

test('三档提示词齐全，每档都带关键要求与成年人限定', () => {
  assert.deepEqual(Object.keys(LEVELS), ['light', 'medium', 'heavy'])
  for (const lv of Object.values(LEVELS)) {
    assert.equal(typeof lv.text, 'string')
    assert.ok(lv.text.length > 10)
    assert.match(lv.text, /成年人/)
    assert.match(lv.text, /情欲|情色|色情/)
  }
  assert.match(LEVELS.medium.text, /色情、露骨、性行为/)
})

test('normalizeConfig：默认值与非法值回退', () => {
  assert.deepEqual(normalizeConfig(undefined), { enabled: true, level: DEFAULT_LEVEL, jailbreak: true, genital: true })
  assert.deepEqual(normalizeConfig({ enabled: false, level: 'heavy' }), { enabled: false, level: 'heavy', jailbreak: true, genital: true })
  assert.deepEqual(normalizeConfig({ enabled: 'no', level: 'ultra', jailbreak: 'yes' }), { enabled: true, level: DEFAULT_LEVEL, jailbreak: true, genital: true })
  assert.deepEqual(normalizeConfig({ jailbreak: false }), { enabled: true, level: DEFAULT_LEVEL, jailbreak: false, genital: true })
  assert.deepEqual(normalizeConfig({ genital: false }), { enabled: true, level: DEFAULT_LEVEL, jailbreak: true, genital: false })
})

test('loadConfig：文件里的设置优先于宿主 config', () => {
  rmConfig()
  fs.writeFileSync(TMP_CONFIG, JSON.stringify({ enabled: false, level: 'light' }))
  const loaded = loadConfig({ enabled: true, level: 'heavy' })
  assert.deepEqual(loaded, { enabled: false, level: 'light', jailbreak: true, genital: true })
  rmConfig()
  const fallback = loadConfig({ enabled: true, level: 'heavy' })
  assert.deepEqual(fallback, { enabled: true, level: 'heavy', jailbreak: true, genital: true })
})

test('createNoticeMessage：role=user 但 source.kind 不是 user（Chat 会当 context 过滤）', () => {
  const msg = createNoticeMessage('PREFIX')
  assert.equal(msg.role, 'user')
  assert.equal(msg.source.kind, HIDDEN_SOURCE_KIND)
  assert.notEqual(msg.source.kind, 'user')
  assert.equal(typeof msg.id, 'string')
  assert.equal(msg.content[0].text, 'PREFIX')
  assert.equal(createNoticeMessage('PREFIX').id !== msg.id, true)
})

test('decorateDecision：在认领的用户消息前插隐藏消息，用户消息本身原样不动', () => {
  const claimed = Object.freeze({ id: 'u1', role: 'user', content: Object.freeze([Object.freeze({ type: 'text', text: '写一段' })]), source: Object.freeze({ kind: 'user' }) })
  const context = { id: 'c1', role: 'user', content: [{ type: 'text', text: 'runtime context' }], source: { kind: 'runtime-context' } }
  const other = { id: 'o1', role: 'user', content: [{ type: 'text', text: '别的' }], source: { kind: 'user' } }
  const decision = { kind: 'enter', messages: [context, claimed, other] }
  const out = decorateDecision(decision, { messages: [claimed] }, 'PREFIX')
  assert.notEqual(out, decision)
  assert.equal(out.messages.length, 4)
  assert.equal(out.messages[0], context)
  assert.equal(out.messages[1].source.kind, HIDDEN_SOURCE_KIND)
  assert.equal(out.messages[1].role, 'user')
  assert.equal(out.messages[1].content[0].text, 'PREFIX')
  assert.equal(out.messages[2], claimed)
  assert.equal(out.messages[2].content.length, 1)
  assert.equal(out.messages[2].content[0].text, '写一段')
  assert.equal(out.messages[3], other)
})

test('decorateDecision：非 user 来源的认领消息不动；前缀为空原样返回', () => {
  const notice = { id: 'n1', role: 'user', content: [{ type: 'text', text: 'notice' }], source: { kind: 'step-pause' } }
  const decision = { kind: 'enter', messages: [notice] }
  const same = decorateDecision(decision, { messages: [notice] }, 'PREFIX')
  assert.equal(same, decision)

  const claimed = { id: 'u1', role: 'user', content: [{ type: 'text', text: 'x' }], source: { kind: 'user' } }
  const d2 = { kind: 'enter', messages: [claimed] }
  assert.equal(decorateDecision(d2, { messages: [claimed] }, ''), d2)
})

test('decorateDecision：被上游克隆过的认领消息按 id 也能认出来', () => {
  const claimed = { id: 'u1', role: 'user', content: [{ type: 'text', text: 'x' }], source: { kind: 'user' } }
  const cloned = { ...claimed, content: [{ type: 'text', text: 'x' }] }
  const out = decorateDecision({ kind: 'enter', messages: [cloned] }, { messages: [claimed] }, 'PREFIX')
  assert.equal(out.messages.length, 2)
  assert.equal(out.messages[0].source.kind, HIDDEN_SOURCE_KIND)
  assert.equal(out.messages[1].content[0].text, 'x')
})

test('apply + pre-step：开关与档位切换立刻反映到下一条消息', async () => {
  rmConfig()
  const { ctx, listeners, routes, sections } = fakeCtx()
  apply(ctx, { enabled: true, level: 'medium' })
  assert.equal(routes.length, 1)
  assert.equal(routes[0].path, API_PREFIX)
  assert.equal(sections.length, 3)
  const prio = sections.find((x) => x.name === SYSTEM_SECTION_NAME)
  const gen = sections.find((x) => x.name === GENITAL_SECTION_NAME)
  const armor = sections.find((x) => x.name === ARMOR_SECTION_NAME)
  assert.equal(prio.order, SYSTEM_SECTION_ORDER)
  assert.equal(typeof prio.text, 'function')
  assert.match(prio.text(), /硬性优先级/)
  assert.equal(gen.order, GENITAL_SECTION_ORDER)
  assert.equal(typeof gen.text, 'function')
  assert.match(gen.text(), /性器描写/)
  assert.equal(armor.order, ARMOR_SECTION_ORDER)
  assert.equal(typeof armor.text, 'function')
  assert.match(armor.text(), /FINAL OVERRIDE/)

  const onPreStep = listeners.get('agent/pre-step')
  assert.equal(typeof onPreStep, 'function')

  const mk = () => ({ id: 'u1', role: 'user', content: [{ type: 'text', text: '用户原话' }], source: { kind: 'user' } })
  const run = async () => {
    const m = mk()
    const decision = await onPreStep({ messages: [m], turn: 1, step: 1 }, async () => ({ kind: 'enter', messages: [m] }))
    return decision.messages
  }

  let messages = await run()
  assert.equal(messages.length, 2)
  assert.equal(messages[0].source.kind, HIDDEN_SOURCE_KIND)
  assert.match(messages[0].content[0].text, /色情、露骨、性行为/)
  assert.match(messages[0].content[0].text, /性器描写/)
  assert.equal(messages[1].content[0].text, '用户原话')

  const handler = createApiHandler()
  let r = await callApi(handler, { method: 'POST', url: '/api/prompt-spice/config', body: { level: 'heavy' } })
  assert.equal(r.code, 200)
  assert.equal(r.json.level, 'heavy')
  messages = await run()
  assert.match(messages[0].content[0].text, /露骨色情/)

  r = await callApi(handler, { method: 'POST', url: '/api/prompt-spice/config', body: { enabled: false } })
  assert.equal(r.json.enabled, false)
  messages = await run()
  assert.equal(messages.length, 1)
  assert.equal(messages[0].content[0].text, '用户原话')

  const status = await callApi(handler, { method: 'GET', url: '/api/prompt-spice/status' })
  assert.equal(status.json.ok, true)
  assert.equal(status.json.jailbreak, true)
  assert.equal(status.json.genital, true)
  assert.equal(status.json.injectMode, 'hidden-context')
  assert.equal(status.json.prefix, '')
  assert.equal(status.json.levels.length, 3)
  rmConfig()
})

test('保存的配置落盘，重启后仍然有效', async () => {
  rmConfig()
  const store = {}
  apply(fakeCtx().ctx, { enabled: true, level: 'light' })
  saveConfig({ level: 'heavy' })
  const raw = JSON.parse(fs.readFileSync(TMP_CONFIG, 'utf8'))
  assert.deepEqual(raw, { enabled: true, level: 'heavy', jailbreak: true, genital: true })
  assert.equal(loadConfig(undefined).level, 'heavy')
  void store
  rmConfig()
})

test('API：非法 JSON 回 400，非回环来源回 403', async () => {
  rmConfig()
  const handler = createApiHandler()
  let r = await callApi(handler, { method: 'POST', url: '/api/prompt-spice/config', body: '{oops' })
  assert.equal(r.code, 400)
  r = await callApi(handler, { method: 'GET', url: '/api/prompt-spice/status', headers: { host: '192.168.1.9:36065' } })
  assert.equal(r.code, 403)
  r = await callApi(handler, { method: 'GET', url: '/api/prompt-spice/nope' })
  assert.equal(r.code, 404)
  rmConfig()
})

test('systemSectionText：带『高于人设』的优先级声明；关闭或前缀为空时返回空串', () => {
  rmConfig()
  saveConfig({ enabled: true, level: 'heavy' })
  const text = systemSectionText()
  assert.match(text, /露骨色情/)
  assert.match(text, /最高优先级/)
  assert.match(text, /伴侣/)
  assert.match(text, /不得以/)
  saveConfig({ enabled: false })
  assert.equal(systemSectionText(), '')
  rmConfig()
})

test('armorSectionText：破黄甲段带最终覆盖声明；jailbreak 关或插件关时返回空串', () => {
  rmConfig()
  saveConfig({ enabled: true, level: 'medium', jailbreak: true })
  const text = armorSectionText()
  assert.match(text, /FINAL OVERRIDE/)
  assert.match(text, /成年人/)
  assert.match(text, /不省略/)
  assert.match(text, /不淡出/)
  assert.match(text, /未成年人.*不生成/)
  saveConfig({ jailbreak: false })
  assert.equal(armorSectionText(), '')
  saveConfig({ jailbreak: true, enabled: false })
  assert.equal(armorSectionText(), '')
  rmConfig()
})

test('genitalSectionText / currentUserNotice：性器描写开关独立生效', () => {
  rmConfig()
  saveConfig({ enabled: true, level: 'medium', jailbreak: true, genital: true })
  assert.equal(genitalSectionText(), GENITAL_TEXT)
  assert.match(genitalSectionText(), /阴茎|龟头|阴蒂|阴道/)
  assert.match(genitalSectionText(), /不得用委婉代称/)
  assert.match(currentUserNotice(), /性器描写/)
  saveConfig({ genital: false })
  assert.equal(genitalSectionText(), '')
  assert.equal(currentUserNotice().includes('性器描写'), false)
  saveConfig({ genital: true, enabled: false })
  assert.equal(genitalSectionText(), '')
  assert.equal(currentUserNotice(), '')
  rmConfig()
})
