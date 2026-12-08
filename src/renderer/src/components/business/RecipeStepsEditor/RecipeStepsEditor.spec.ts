// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import RecipeStepsEditor from './RecipeStepsEditor.vue'

describe('RecipeStepsEditor', () => {
  it('adds a recipe step and emits update:modelValue', async () => {
    const wrapper = mount(RecipeStepsEditor, { props: { modelValue: [], maxSteps: 3 } })
    await wrapper.find('.recipe-add-step').trigger('click')
    const emitted = wrapper.emitted('update:modelValue')?.[0]?.[0]
    expect(Array.isArray(emitted)).toBe(true)
    expect(emitted).toHaveLength(1)
  })
})
