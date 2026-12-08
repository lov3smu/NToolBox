import { describe, expect, it } from 'vitest'
import {
  applyAutomationTemplate,
  automationActionLabel,
  automationEventLabel,
  automationPayloadText,
  automationRuleReady,
  AUTOMATION_ACTION_TYPES,
  AUTOMATION_EVENT_TYPES,
  AUTOMATION_LIMITS,
  createAutomationRuleId,
  normalizeAutomationRule,
  normalizeAutomationRules
} from '../src/shared/automation.js'

describe('automation contract', () => {
  it('exposes trigger and action catalogs', () => {
    expect(AUTOMATION_EVENT_TYPES.map((item) => item.value)).toEqual([
      'clipboard.changed',
      'upload.done',
      'database.query'
    ])
    expect(AUTOMATION_ACTION_TYPES.map((item) => item.value)).toEqual(['recipe', 'ai', 'http'])
    expect(automationEventLabel('upload.done')).toBe('图床上传完成')
    expect(automationActionLabel('recipe')).toBe('运行 Recipe')
    expect(automationEventLabel('unknown')).toBe('unknown')
  })

  it('creates unique rule ids', () => {
    const ids = new Set(Array.from({ length: 20 }, () => createAutomationRuleId()))
    expect(ids.size).toBe(20)
    for (const id of ids) expect(id.startsWith('rule-')).toBe(true)
  })

  it('normalizes defaults and clamps fields', () => {
    const rule = normalizeAutomationRule({
      name: `  ${'x'.repeat(120)}  `,
      event: 'clipboard.changed',
      action: 'http',
      cooldownSec: 99999,
      config: { method: 'put', url: '  https://example.com/hook  ', body: 'b'.repeat(50000) }
    })
    expect(rule.name.length).toBe(AUTOMATION_LIMITS.nameLength)
    expect(rule.enabled).toBe(true)
    expect(rule.cooldownSec).toBe(AUTOMATION_LIMITS.cooldownMax)
    expect(rule.config.method).toBe('PUT')
    expect(rule.config.url).toBe('https://example.com/hook')
    expect(rule.config.body.length).toBe(AUTOMATION_LIMITS.bodyLength)
    expect(rule.lastTriggeredAt).toBe(0)
  })

  it('drops rules with placeholder event or action', () => {
    const rule = normalizeAutomationRule({ name: 'x', event: 'bogus', action: 'recipe' })
    expect(rule.event).toBe('')
    expect(rule.action).toBe('recipe')
    const list = normalizeAutomationRules([
      { id: 'a', name: '', event: 'clipboard.changed', action: 'ai', config: { prompt: 'p' } },
      { id: 'b', name: 'ok', event: 'nope', action: 'ai', config: { prompt: 'p' } },
      { id: 'c', name: 'ok', event: 'clipboard.changed', action: 'ai', config: { prompt: 'p' } },
      { id: 'c', name: 'dup', event: 'clipboard.changed', action: 'ai', config: { prompt: 'p' } }
    ])
    expect(list.map((item) => item.id)).toEqual(['c'])
  })

  it('caps total rule count', () => {
    const list = normalizeAutomationRules(
      Array.from({ length: AUTOMATION_LIMITS.maxRules + 10 }, (_, index) => ({
        id: `rule-${index}`,
        name: `rule ${index}`,
        event: 'upload.done',
        action: 'recipe',
        config: { recipeId: 'recipe-1' }
      }))
    )
    expect(list.length).toBe(AUTOMATION_LIMITS.maxRules)
  })

  it('checks action readiness', () => {
    expect(automationRuleReady(normalizeAutomationRule({ name: 'r', event: 'upload.done', action: 'recipe' }))).toBe(
      false
    )
    expect(
      automationRuleReady(
        normalizeAutomationRule({ name: 'r', event: 'upload.done', action: 'recipe', config: { recipeId: 'recipe-1' } })
      )
    ).toBe(true)
    expect(
      automationRuleReady(normalizeAutomationRule({ name: 'r', event: 'upload.done', action: 'ai', config: {} }))
    ).toBe(false)
    expect(
      automationRuleReady(
        normalizeAutomationRule({ name: 'r', event: 'upload.done', action: 'ai', config: { prompt: 'summarize' } })
      )
    ).toBe(true)
    expect(
      automationRuleReady(normalizeAutomationRule({ name: 'r', event: 'upload.done', action: 'http', config: {} }))
    ).toBe(false)
    expect(
      automationRuleReady(
        normalizeAutomationRule({
          name: 'r',
          event: 'upload.done',
          action: 'http',
          config: { url: 'https://example.com' }
        })
      )
    ).toBe(true)
  })

  it('applies text and event templates', () => {
    const template = 'https://example.com/{{event}}?text={{text}}'
    expect(applyAutomationTemplate(template, { text: 'hello world', event: 'upload.done' })).toBe(
      'https://example.com/upload.done?text=hello world'
    )
    expect(applyAutomationTemplate('{{text}}', 'plain')).toBe('plain')
    expect(applyAutomationTemplate('{{event}}', 'plain')).toBe('')
    expect(applyAutomationTemplate(null, 'x')).toBe('')
  })

  it('extracts and truncates payload text', () => {
    expect(automationPayloadText({ text: 'abc' })).toBe('abc')
    expect(automationPayloadText({ text: 123 })).toBe('')
    expect(automationPayloadText(null)).toBe('')
    expect(automationPayloadText({ text: 'x'.repeat(AUTOMATION_LIMITS.inputLength + 100) }).length).toBe(
      AUTOMATION_LIMITS.inputLength
    )
  })
})
