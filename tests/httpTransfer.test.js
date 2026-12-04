import { describe, expect, it } from 'vitest'
import {
  base64EncodeText,
  buildCurlCommand,
  buildOpenApiDocument,
  buildPostmanDocument,
  mergeHttpTransferState,
  parseCurlCommand,
  parseHttpImportText,
  summarizeHttpTransfer
} from '../src/shared/httpTransfer.js'
import { normalizeHttpClientState } from '../src/shared/httpCollections.js'

function postmanFixture() {
  return {
    info: {
      name: 'Demo',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
    },
    variable: [
      { key: 'baseUrl', value: 'https://api.demo.com' },
      { key: 'token', value: 'secret-token' }
    ],
    item: [
      {
        name: '用户',
        item: [
          {
            name: '列表',
            request: {
              method: 'GET',
              header: [
                { key: 'Accept', value: 'application/json' },
                { key: 'X-Skip', value: '1', disabled: true }
              ],
              url: { raw: '{{baseUrl}}/users?page=1' }
            }
          },
          {
            name: '创建',
            request: {
              method: 'POST',
              header: [{ key: 'Content-Type', value: 'application/json' }],
              body: { mode: 'raw', raw: '{"name":"a"}' },
              url: {
                protocol: 'https',
                host: ['api', 'demo', 'com'],
                path: ['users'],
                query: [
                  { key: 'v', value: '1' },
                  { key: 'skip', value: 'x', disabled: true }
                ]
              },
              auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] }
            }
          }
        ]
      }
    ]
  }
}

describe('httpTransfer', () => {
  it('imports postman collections, folders and variables', () => {
    const result = parseHttpImportText(JSON.stringify(postmanFixture()))
    expect(result.ok).toBe(true)
    expect(result.format).toBe('postman')
    expect(result.collections).toHaveLength(1)
    const collection = result.collections[0]
    expect(collection.name).toBe('用户')
    expect(collection.requests).toHaveLength(2)

    const list = collection.requests[0]
    expect(list.method).toBe('GET')
    expect(list.url).toBe('{{baseUrl}}/users?page=1')
    expect(list.headersText).toContain('Accept: application/json')
    expect(list.headersText).not.toContain('X-Skip')

    const create = collection.requests[1]
    expect(create.url).toBe('https://api.demo.com/users?v=1')
    expect(create.body).toBe('{"name":"a"}')
    expect(create.headersText).toContain('Authorization: Bearer {{token}}')

    expect(result.environments).toHaveLength(1)
    expect(result.environments[0].name).toBe('Demo 变量')
    expect(result.environments[0].variables).toMatchObject({
      baseUrl: 'https://api.demo.com',
      token: 'secret-token'
    })
  })

  it('imports openapi json operations', () => {
    const doc = {
      openapi: '3.0.0',
      info: { title: 'Pet API' },
      servers: [{ url: 'https://pet.example.com/v1/' }],
      paths: {
        '/pets/{id}': {
          get: {
            summary: 'Get pet',
            parameters: [
              { in: 'path', name: 'id' },
              { in: 'query', name: 'expand', example: 'owner' },
              { in: 'header', name: 'X-Trace', example: 'abc' }
            ]
          },
          post: {
            requestBody: { content: { 'application/json': { example: { name: 'Tom' } } } }
          }
        }
      }
    }
    const result = parseHttpImportText(JSON.stringify(doc))
    expect(result.ok).toBe(true)
    expect(result.format).toBe('openapi')
    expect(result.collections).toHaveLength(1)
    const requests = result.collections[0].requests
    expect(requests).toHaveLength(2)

    const get = requests[0]
    expect(get.name).toBe('Get pet')
    expect(get.url).toBe('https://pet.example.com/v1/pets/{id}?expand=owner')
    expect(get.headersText).toContain('X-Trace: abc')

    const post = requests[1]
    expect(post.name).toBe('POST /pets/{id}')
    expect(post.method).toBe('POST')
    expect(post.body).toContain('"Tom"')
    expect(post.headersText).toContain('Content-Type: application/json')
  })

  it('parses curl commands', () => {
    const basic = parseCurlCommand(
      'curl -X POST \'https://api.example.com/users\' -H \'Content-Type: application/json\' -H "X-A: b" -d \'{"name":"a"}\' --max-time 15'
    )
    expect(basic.ok).toBe(true)
    expect(basic.request.method).toBe('POST')
    expect(basic.request.url).toBe('https://api.example.com/users')
    expect(basic.request.headersText).toContain('Content-Type: application/json')
    expect(basic.request.headersText).toContain('X-A: b')
    expect(basic.request.body).toBe('{"name":"a"}')
    expect(basic.request.timeoutSeconds).toBe(15)

    const simple = parseCurlCommand('curl https://example.com/path')
    expect(simple.ok).toBe(true)
    expect(simple.request.method).toBe('GET')
    expect(simple.request.body).toBe('')

    const query = parseCurlCommand("curl -u user:pass -G --data 'a=1' --data 'b=2' https://x.test/s")
    expect(query.ok).toBe(true)
    expect(query.request.method).toBe('GET')
    expect(query.request.url).toBe('https://x.test/s?a=1&b=2')
    expect(query.request.headersText).toContain(`Authorization: Basic ${base64EncodeText('user:pass')}`)
    expect(base64EncodeText('user:pass')).toBe('dXNlcjpwYXNz')

    const continued = parseCurlCommand('curl \\\n  -X PUT \\\n  https://x.test')
    expect(continued.ok).toBe(true)
    expect(continued.request.method).toBe('PUT')

    expect(parseCurlCommand('wget https://x.test').ok).toBe(false)
    expect(parseCurlCommand('curl -X POST').ok).toBe(false)
  })

  it('merges imported collections and environments without duplicates', () => {
    const current = normalizeHttpClientState({
      collections: [{ id: 'col-1', name: 'A', requests: [{ id: 'r1', name: 'old', url: 'https://a.test' }] }],
      environments: [{ id: 'env-1', name: 'E', variables: { v: '1' } }],
      activeEnvironmentId: 'env-1'
    })
    const merged = mergeHttpTransferState(current, {
      collections: [
        {
          name: 'A',
          requests: [{ name: 'new', method: 'GET', url: 'https://a.test/2', headersText: '', body: '' }]
        }
      ],
      environments: [{ name: 'E', variables: { w: '2' } }]
    })
    expect(merged.addedCollections).toBe(1)
    expect(merged.addedRequests).toBe(1)
    expect(merged.addedEnvironments).toBe(1)
    expect(merged.state.collections).toHaveLength(2)
    const renamed = merged.state.collections[1]
    expect(renamed.name).toBe('A (2)')
    expect(renamed.requests[0].id).not.toBe('r1')
    expect(merged.state.environments[0].variables).toMatchObject({ v: '1', w: '2' })
    expect(merged.state.activeEnvironmentId).toBe('env-1')
  })

  it('exports postman documents that can be imported again', () => {
    const state = normalizeHttpClientState({
      collections: [
        {
          id: 'col-1',
          name: 'Demo',
          requests: [
            {
              id: 'r1',
              name: '列表',
              method: 'GET',
              url: 'https://api.demo.com/users',
              headersText: 'Accept: application/json',
              body: ''
            },
            {
              id: 'r2',
              name: '创建',
              method: 'POST',
              url: 'https://api.demo.com/users',
              headersText: 'Content-Type: application/json',
              body: '{"name":"a"}'
            }
          ]
        }
      ]
    })
    const doc = buildPostmanDocument(state.collections)
    expect(doc.item).toHaveLength(1)
    expect(doc.item[0].item).toHaveLength(2)
    expect(doc.item[0].item[0].request.body).toBeUndefined()

    const roundTrip = parseHttpImportText(JSON.stringify(doc))
    expect(roundTrip.ok).toBe(true)
    expect(roundTrip.collections).toHaveLength(1)
    const requests = roundTrip.collections[0].requests
    expect(requests).toHaveLength(2)
    expect(requests[0].name).toBe('列表')
    expect(requests[0].headersText).toBe('Accept: application/json')
    expect(requests[1].body).toBe('{"name":"a"}')
    expect(summarizeHttpTransfer(roundTrip)).toMatchObject({ collections: 1, requests: 2, environments: 0 })
  })

  it('builds curl commands that round-trip through the importer', () => {
    const command = buildCurlCommand(
      {
        method: 'POST',
        url: '{{baseUrl}}/users?x=1',
        headersText: 'Content-Type: application/json\nX-Quoted: a\'b',
        body: '{"name":"O\'Neil"}',
        timeoutSeconds: 15
      },
      { variables: { baseUrl: 'https://api.demo.com' } }
    )
    expect(command.startsWith('curl -X POST')).toBe(true)
    expect(command).toContain("'https://api.demo.com/users?x=1'")
    expect(command).toContain('-H ' + "'X-Quoted: a'\\''b'")
    expect(command).toContain("--max-time 15")

    const substituted = buildCurlCommand(
      {
        method: 'POST',
        url: '{{baseUrl}}/users',
        headersText: 'Content-Type: application/json',
        body: '{"name":"a"}',
        timeoutSeconds: 15
      },
      { variables: { baseUrl: 'https://api.demo.com' } }
    )
    const parsed = parseCurlCommand(substituted)
    expect(parsed.ok).toBe(true)
    expect(parsed.request.method).toBe('POST')
    expect(parsed.request.url).toBe('https://api.demo.com/users')
    expect(parsed.request.body).toBe('{"name":"a"}')
    expect(parsed.request.timeoutSeconds).toBe(15)

    expect(buildCurlCommand({ method: 'GET', url: '{{baseUrl}}/users' })).toContain("'{{baseUrl}}/users'")
    expect(buildCurlCommand({ url: '   ' })).toBe('')
  })

  it('exports OpenAPI documents with parameters, bodies and servers', () => {
    const collections = [
      {
        name: '用户',
        requests: [
          {
            name: '列表',
            method: 'GET',
            url: 'https://api.demo.com/users?page=1&size={{size}}',
            headersText: 'Accept: application/json',
            body: '',
            timeoutSeconds: 30
          },
          {
            name: '创建',
            method: 'POST',
            url: 'https://api.demo.com/users',
            headersText: 'Content-Type: application/json',
            body: '{"name":"a"}',
            timeoutSeconds: 30
          },
          {
            name: '带模板',
            method: 'PUT',
            url: '{{baseUrl}}/users/{id}',
            headersText: '',
            body: '{}',
            timeoutSeconds: 30
          },
          {
            name: '重复',
            method: 'GET',
            url: 'https://api.demo.com/users?page=1',
            headersText: '',
            body: '',
            timeoutSeconds: 30
          }
        ]
      }
    ]
    const doc = buildOpenApiDocument(collections, { title: 'Demo API' })
    expect(doc.openapi).toBe('3.0.3')
    expect(doc.info.title).toBe('Demo API')
    expect(doc.servers).toEqual([{ url: 'https://api.demo.com' }])

    const list = doc.paths['/users'].get
    expect(list.summary).toBe('列表')
    expect(list.tags).toEqual(['用户'])
    expect(list.servers).toEqual([{ url: 'https://api.demo.com' }])
    expect(list.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'page', in: 'query', example: '1' }),
        expect.objectContaining({ name: 'size', in: 'query', example: '{{size}}' }),
        expect.objectContaining({ name: 'Accept', in: 'header', example: 'application/json' })
      ])
    )
    expect(list.requestBody).toBeUndefined()

    const create = doc.paths['/users'].post
    expect(create.requestBody.content['application/json'].example).toEqual({ name: 'a' })

    const templated = doc.paths['/{baseUrl}/users/{id}'].put
    expect(templated.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'baseUrl', in: 'path', required: true }),
        expect.objectContaining({ name: 'id', in: 'path', required: true })
      ])
    )
    expect(templated.servers).toBeUndefined()

    const operations = Object.values(doc.paths).flatMap((pathItem) => Object.keys(pathItem))
    expect(operations).toHaveLength(3)

    const roundTrip = parseHttpImportText(JSON.stringify(doc))
    expect(roundTrip.ok).toBe(true)
    expect(roundTrip.format).toBe('openapi')
    expect(roundTrip.collections[0].requests).toHaveLength(3)
  })

  it('recognizes backups and rejects unknown content', () => {
    const backup = parseHttpImportText(
      JSON.stringify({
        type: 'ntoolbox-http-client',
        state: { collections: [{ name: 'B', requests: [] }] }
      })
    )
    expect(backup.ok).toBe(true)
    expect(backup.format).toBe('ntoolbox')
    expect(backup.collections[0].name).toBe('B')

    expect(parseHttpImportText('').error).toBe('文件内容为空')
    expect(parseHttpImportText('openapi: 3.0.0').error).toContain('YAML')
    expect(parseHttpImportText('not json').error).toContain('JSON')
    expect(parseHttpImportText('{"foo":1}').ok).toBe(false)
    expect(parseHttpImportText('curl https://x.test').error).toContain('cURL')
  })
})
