const http = require('node:http')

function readJson(req) {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
    })
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : null)
      } catch {
        resolve(null)
      }
    })
  })
}

const TOOLS = [
  {
    name: 'echo',
    description: 'Echo the given text',
    inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }
  },
  {
    name: 'fail',
    description: 'Always fails',
    inputSchema: { type: 'object', properties: {} }
  }
]

function handleMessage(message) {
  if (message.method === 'initialize') {
    return {
      result: {
        protocolVersion: '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'http-fixture', version: '1.0.0' }
      }
    }
  }
  if (message.method === 'tools/list') return { result: { tools: TOOLS } }
  if (message.method === 'tools/call') {
    if (message.params?.name === 'echo') {
      return { result: { content: [{ type: 'text', text: `echo:${message.params.arguments?.text ?? ''}` }] } }
    }
    return { result: { content: [{ type: 'text', text: 'boom' }], isError: true } }
  }
  return { error: { code: -32601, message: `Method not found: ${message.method}` } }
}

function start() {
  const state = { sseClients: new Set(), requests: 0 }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    state.requests += 1

    if (url.pathname === '/mcp') {
      if (req.method === 'DELETE') {
        res.writeHead(200)
        res.end()
        return
      }
      if (req.method !== 'POST') {
        res.writeHead(405)
        res.end()
        return
      }
      const message = await readJson(req)
      if (!message || message.id === undefined) {
        res.writeHead(202)
        res.end()
        return
      }
      res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 'session-http' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, ...handleMessage(message) }))
      return
    }

    // 以 SSE 事件流返回单次响应的 streamable HTTP 变体
    if (url.pathname === '/mcp-stream' && req.method === 'POST') {
      const message = await readJson(req)
      if (!message || message.id === undefined) {
        res.writeHead(202)
        res.end()
        return
      }
      const payload = JSON.stringify({ jsonrpc: '2.0', id: message.id, ...handleMessage(message) })
      res.writeHead(200, { 'content-type': 'text/event-stream', 'mcp-session-id': 'session-stream' })
      res.end(`event: message\ndata: ${payload}\n\n`)
      return
    }

    // 旧版 HTTP + SSE 传输
    if (url.pathname === '/sse' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
      res.write('event: endpoint\ndata: /messages?sessionId=sse-1\n\n')
      state.sseClients.add(res)
      req.on('close', () => state.sseClients.delete(res))
      return
    }

    if (url.pathname === '/messages' && req.method === 'POST') {
      const message = await readJson(req)
      if (!message || message.id === undefined) {
        res.writeHead(202)
        res.end()
        return
      }
      const payload = `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: message.id, ...handleMessage(message) })}\n\n`
      for (const client of state.sseClients) client.write(payload)
      res.writeHead(202)
      res.end()
      return
    }

    res.writeHead(404)
    res.end()
  })

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolve({
        state,
        base: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((resolveClose) => {
            for (const client of state.sseClients) client.end()
            state.sseClients.clear()
            server.closeAllConnections?.()
            server.close(() => resolveClose())
          })
      })
    })
  })
}

module.exports = { start }
