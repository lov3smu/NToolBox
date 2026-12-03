import http from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { createPinnedLookup, netFetchPinned } from '../src/main/services/network.js'

let server = null

afterEach(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve))
    server = null
  }
})

async function startServer() {
  server = http.createServer((request, response) => {
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ host: request.headers.host, url: request.url }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server.address().port
}

describe('pinned outbound requests', () => {
  it('connects to the validated address while keeping the original Host header', async () => {
    const port = await startServer()
    const response = await netFetchPinned(`http://unresolvable.invalid:${port}/page?x=1`, {
      addresses: [{ address: '127.0.0.1', family: 4 }]
    })
    expect(response.status).toBe(200)
    const body = JSON.parse(await response.text())
    expect(body.host).toBe(`unresolvable.invalid:${port}`)
    expect(body.url).toBe('/page?x=1')
  })

  it('passes all pinned addresses to the native lookup callback', () => {
    const lookup = createPinnedLookup([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 }
    ])
    let allResult
    let singleResult
    lookup('example.com', { all: true }, (_error, addresses) => {
      allResult = addresses
    })
    lookup('example.com', {}, (_error, address, family) => {
      singleResult = { address, family }
    })
    expect(allResult).toEqual([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 }
    ])
    expect(singleResult).toEqual({ address: '93.184.216.34', family: 4 })
  })

  it('rejects missing or malformed pinned addresses', async () => {
    await expect(netFetchPinned('http://example.com/', {})).rejects.toThrow(/固定解析地址/)
    await expect(
      netFetchPinned('http://example.com/', { addresses: [{ address: 'not-an-ip', family: 4 }] })
    ).rejects.toThrow(/固定解析地址/)
  })
})
