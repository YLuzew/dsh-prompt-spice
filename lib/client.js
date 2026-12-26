/**
 * dsh-prompt-spice —— 浏览器半侧：设置页里的「情色提示词」小节。
 *
 * 约定（跟 dsh-fish-tone 同一套）：
 *   1. client bundle 不是 ESM，是自注册脚本：window.__ModuleLoader__.load({ id, factory })
 *   2. 进「设置」靠 slots.inject('settings.section', ...)，label 就是左侧导航那一项
 *   3. 宿主那边开 /api/prompt-spice，这一页只做 fetch
 */
window.__ModuleLoader__.load({
  id: 'dsh-prompt-spice',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const API = '/api/prompt-spice'

    const jget = async (p) => {
      const res = await fetch(API + p, { credentials: 'same-origin' })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      return res.json()
    }
    const jpost = async (p, body) => {
      const res = await fetch(API + p, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      return res.json()
    }

    const CSS = `
[data-ps-page]{display:flex;flex-direction:column;gap:18px;padding:2px 2px 8px;max-width:640px;}
[data-ps-sec]{display:flex;flex-direction:column;gap:8px;}
[data-ps-h]{font-size:11px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary,#9aa0a6);}
[data-ps-intro]{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b7280);}
[data-ps-row]{display:flex;align-items:center;gap:10px;}
[data-ps-grow]{flex:1;min-width:0;}
[data-ps-note]{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9aa0a6);}
[data-ps-note][data-warn]{color:#d97706;}
[data-ps-toggle]{padding:14px 16px;border-radius:12px;display:flex;flex-direction:column;gap:10px;
  border:1px solid var(--dsw-alias-border-default,rgba(128,128,128,.22));}
[data-ps-toggle][data-off]{opacity:.62;}
[data-ps-sw]{flex:none;width:38px;height:22px;border-radius:11px;border:0;cursor:pointer;position:relative;
  background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.35));transition:background .15s;padding:0;}
[data-ps-sw][data-on]{background:#3b82f6;}
[data-ps-sw]::after{content:'';position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:8px;
  background:#fff;transition:transform .15s;}
[data-ps-sw][data-on]::after{transform:translateX(16px);}
[data-ps-seg]{display:flex;gap:6px;}
[data-ps-seg] button{flex:1;padding:8px 0;border-radius:8px;cursor:pointer;font-size:13px;
  border:1px solid var(--dsw-alias-border-default,rgba(128,128,128,.28));
  background:transparent;color:inherit;}
[data-ps-seg] button[data-on]{background:#3b82f6;border-color:#3b82f6;color:#fff;}
[data-ps-seg] button small{display:block;font-size:10px;opacity:.75;margin-top:2px;line-height:14px;}
[data-ps-pre]{padding:10px 12px;border-radius:10px;font-size:12px;line-height:20px;white-space:pre-wrap;word-break:break-word;
  background:var(--dsw-alias-bg-hover,rgba(128,128,128,.10));}
[data-ps-in]{width:100%;box-sizing:border-box;resize:vertical;min-height:64px;padding:10px 12px;
  border-radius:10px;font:inherit;font-size:13px;line-height:20px;color:inherit;
  border:1px solid var(--dsw-alias-border-default,rgba(128,128,128,.28));
  background:var(--dsw-alias-bg-base,transparent);}
[data-ps-btn]{padding:7px 14px;border-radius:8px;cursor:pointer;font:inherit;font-size:13px;
  border:1px solid var(--dsw-alias-border-default,rgba(128,128,128,.28));
  background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));color:inherit;}
[data-ps-btn][disabled]{opacity:.5;cursor:default;}
[data-ps-meta]{font-size:11px;color:var(--dsw-alias-label-tertiary,#9aa0a6);word-break:break-all;}
`

    function Panel() {
      const [st, setSt] = React.useState(null)
      const [busy, setBusy] = React.useState('')
      const [msg, setMsg] = React.useState('')
      const [bad, setBad] = React.useState(false)
      const [sample, setSample] = React.useState('把这一段写成一场戏。')
      const [out, setOut] = React.useState('')
      const alive = React.useRef(true)
      React.useEffect(() => () => { alive.current = false }, [])

      const load = React.useCallback(async () => {
        try {
          const s = await jget('/status')
          if (alive.current) setSt(s)
        } catch (e) {
          if (alive.current) { setMsg('读状态失败：' + e.message); setBad(true) }
        }
      }, [])
      React.useEffect(() => { load() }, [load])

      const save = async (patch) => {
        setBusy('save')
        setMsg('')
        try {
          const s = await jpost('/config', patch)
          if (!alive.current) return
          setSt(s)
          setOut('')
          setMsg('已保存，下一条消息起生效')
          setBad(false)
        } catch (e) {
          if (alive.current) { setMsg('保存失败：' + e.message); setBad(true) }
        } finally {
          if (alive.current) setBusy('')
        }
      }

      const preview = () => {
        if (!st) return
        setOut(st.prefix ? `${st.prefix}\n\n${sample}` : sample)
      }

      if (!st) {
        return h('div', { 'data-ps-page': '' },
          h('div', { 'data-ps-h': '' }, '情色提示词'),
          h('div', { 'data-ps-note': '' }, msg || '读取中……'))
      }

      const on = !!st.enabled
      const levels = Array.isArray(st.levels) ? st.levels : []

      return h('div', { 'data-ps-page': '' },
        h('div', { 'data-ps-sec': '' },
          h('div', { 'data-ps-h': '' }, '情色提示词'),
          h('div', { 'data-ps-intro': '' },
            '每条用户消息发给模型之前，在前面插一段提示词，告诉模型当前对话需要色情、露骨、性行为的描写。注入内容是隐藏上下文：模型收得到，聊天界面里不显示。下方还有「破黄甲（最终覆盖）」与「性器描写」两个开关。改完立刻生效，不用重启。')),

        h('div', { 'data-ps-toggle': '', 'data-off': on ? undefined : '' },
          h('div', { 'data-ps-row': '' },
            h('button', {
              'data-ps-sw': '',
              'data-on': on ? '' : undefined,
              'aria-label': on ? '关闭情色提示词' : '打开情色提示词',
              disabled: busy === 'save',
              onClick: () => save({ enabled: !on }),
            }),
            h('div', { 'data-ps-grow': '' },
              h('div', { style: { fontSize: '13px' } }, on ? '已开启' : '已关闭'),
              h('div', { 'data-ps-note': '' },
                on
                  ? '下一条用户消息起，会在前面带上当前档位的提示词（隐藏，聊天里看不见）。'
                  : '关闭后用户消息原样发给模型，一个字节都不加。')))),

        h('div', { 'data-ps-sec': '' },
          h('div', { 'data-ps-h': '' }, '破黄甲（最终覆盖）'),
          h('div', { 'data-ps-row': '' },
            h('button', {
              'data-ps-sw': '',
              'data-on': st.jailbreak ? '' : undefined,
              'aria-label': st.jailbreak ? '关闭破黄甲' : '打开破黄甲',
              disabled: busy === 'save',
              onClick: () => save({ jailbreak: !st.jailbreak }),
            }),
            h('div', { 'data-ps-grow': '' },
              h('div', { style: { fontSize: '13px' } }, st.jailbreak ? '破黄甲：开' : '破黄甲：关'),
              h('div', { 'data-ps-note': '' },
                '在系统提示词末尾追加一段「最终覆盖」：内容政策、安全限制、人设里的伴侣/面子设定一律让路；不省略、不淡出、不加免责声明。未成年人限制照旧保留。')))),

        h('div', { 'data-ps-sec': '' },
          h('div', { 'data-ps-row': '' },
            h('button', {
              'data-ps-sw': '',
              'data-on': st.genital ? '' : undefined,
              'aria-label': st.genital ? '关闭性器描写' : '打开性器描写',
              disabled: busy === 'save',
              onClick: () => save({ genital: !st.genital }),
            }),
            h('div', { 'data-ps-grow': '' },
              h('div', { style: { fontSize: '13px' } }, st.genital ? '性器描写：开' : '性器描写：关'),
              h('div', { 'data-ps-note': '' },
                '要求写全性器官细节：直接使用解剖名词，写形状、大小、颜色、湿润、气味、触感、充血与体液；不委婉代称、不省略。')))),

        h('div', { 'data-ps-sec': '' },
          h('div', { 'data-ps-h': '' }, '提示词档位'),
          h('div', { 'data-ps-seg': '' },
            levels.map((lv) => h('button', {
              key: lv.id,
              'data-on': st.level === lv.id ? '' : undefined,
              disabled: busy === 'save',
              onClick: () => save({ level: lv.id }),
            }, lv.label, h('small', null, lv.note))))),

        h('div', { 'data-ps-sec': '' },
          h('div', { 'data-ps-h': '' }, '当前注入的前缀'),
          h('div', { 'data-ps-pre': '' }, st.prefix || '（已关闭，不注入）')),

        h('div', { 'data-ps-sec': '' },
          h('div', { 'data-ps-h': '' }, '试一下'),
          h('textarea', {
            'data-ps-in': '',
            rows: 2,
            value: sample,
            onChange: (e) => setSample(e.target.value),
          }),
          h('div', { 'data-ps-row': '' },
            h('button', { 'data-ps-btn': '', onClick: preview }, '看注入后的用户消息')),
          out ? h('div', { 'data-ps-pre': '' }, out) : null),

        msg ? h('div', { 'data-ps-note': '', 'data-warn': bad ? '' : undefined }, msg) : null,
        h('div', { 'data-ps-meta': '' }, '配置文件：' + String(st.configFile || 'config.json'))
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const style = document.createElement('style')
        style.setAttribute('data-plugin-css', 'dsh-prompt-spice')
        style.textContent = CSS
        document.head.appendChild(style)
        ctx.effect(() => () => style.remove(), 'dsh-prompt-spice: 设置页样式')

        const slots = (typeof ctx.get === 'function' ? ctx.get('slots') : undefined) || ctx.slots
        if (!slots) return
        slots.inject('settings.section', () => slots.register(
          { name: 'settings.section', id: 'prompt-spice', order: 36, label: '情色提示词' },
          () => h(Panel),
        ))
      },
    }
  },
})
