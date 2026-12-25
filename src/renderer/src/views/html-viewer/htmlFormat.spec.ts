import { describe, expect, it } from 'vitest'
import { formatHtmlCode, minifyHtmlCode } from './htmlFormat'

describe('HTML formatting', () => {
  it('keeps whitespace inside pre, textarea, script and style blocks', () => {
    const input = [
      '<div>',
      '  <pre>line 1',
      '    line 2</pre>',
      '  <script>if (a < b) {',
      '    console.log("x")',
      '  }</script>',
      '  <textarea>  keep  spaces</textarea>',
      '  <style>.a { color: red; }</style>',
      '</div>'
    ].join('\n')
    const formatted = formatHtmlCode(input, 2)
    expect(formatted).toContain('<pre>line 1\n    line 2</pre>')
    expect(formatted).toContain('<script>if (a < b) {\n    console.log("x")\n  }</script>')
    expect(formatted).toContain('<textarea>  keep  spaces</textarea>')
    expect(formatted).toContain('<style>.a { color: red; }</style>')
  })

  it('minifies outside raw blocks without deleting inline element spacing', () => {
    const input =
      '<div>  <span>a</span>   <span>b</span>  <pre>  a  b\n  c </pre>  <script>const x =  1;\n</script></div>'
    const minified = minifyHtmlCode(input)
    expect(minified).toContain('<span>a</span> <span>b</span>')
    expect(minified).toContain('<pre>  a  b\n  c </pre>')
    expect(minified).toContain('<script>const x =  1;\n</script>')
  })
})
