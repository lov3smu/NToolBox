import dns from 'node:dns/promises'
import net from 'node:net'
import { t } from '../i18n'

function ipv4ToInt(address) {
  return address.split('.').reduce((value, part) => (value << 8) + (Number(part) || 0), 0) >>> 0
}

export function isPrivateIpv4(address) {
  const value = ipv4ToInt(address)
  const inRange = (base, bits) => {
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
    return (value & mask) === (ipv4ToInt(base) & mask)
  }
  return (
    inRange('0.0.0.0', 8) ||
    inRange('10.0.0.0', 8) ||
    inRange('100.64.0.0', 10) ||
    inRange('127.0.0.0', 8) ||
    inRange('169.254.0.0', 16) ||
    inRange('172.16.0.0', 12) ||
    inRange('192.0.0.0', 24) ||
    inRange('192.0.2.0', 24) ||
    inRange('192.88.99.0', 24) ||
    inRange('192.168.0.0', 16) ||
    inRange('198.18.0.0', 15) ||
    inRange('198.51.100.0', 24) ||
    inRange('203.0.113.0', 24) ||
    inRange('224.0.0.0', 4) ||
    inRange('240.0.0.0', 4)
  )
}

const IPV6_MAX = (1n << 128n) - 1n

function ipv6ToBigInt(address) {
  let text = String(address || '')
    .trim()
    .toLowerCase()
  const zoneIndex = text.indexOf('%')
  if (zoneIndex !== -1) text = text.slice(0, zoneIndex)
  if (!net.isIPv6(text)) return null

  if (text.includes('.')) {
    const lastColon = text.lastIndexOf(':')
    const parts = text
      .slice(lastColon + 1)
      .split('.')
      .map((part) => Number(part))
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null
    const high = ((parts[0] << 8) | parts[1]).toString(16)
    const low = ((parts[2] << 8) | parts[3]).toString(16)
    text = `${text.slice(0, lastColon + 1)}${high}:${low}`
  }

  const halves = text.split('::')
  if (halves.length > 2) return null
  let groups
  if (halves.length === 2) {
    const left = halves[0] ? halves[0].split(':') : []
    const right = halves[1] ? halves[1].split(':') : []
    const missing = 8 - left.length - right.length
    if (missing < 1) return null
    groups = [...left, ...Array(missing).fill('0'), ...right]
  } else {
    groups = text.split(':')
  }
  if (groups.length !== 8) return null

  let result = 0n
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null
    result = (result << 16n) | BigInt(Number.parseInt(group, 16))
  }
  return result
}

function inIpv6Range(value, base, prefix) {
  const mask = IPV6_MAX ^ ((1n << BigInt(128 - prefix)) - 1n)
  return (value & mask) === (ipv6ToBigInt(base) & mask)
}

function ipv4FromBigInt(value: bigint) {
  const octet = (shift: bigint) => Number((value >> shift) & 0xffn)
  return `${octet(24n)}.${octet(16n)}.${octet(8n)}.${octet(0n)}`
}

function isPrivateIpv6(value) {
  if (inIpv6Range(value, '::ffff:0:0', 96)) return isPrivateIpv4(ipv4FromBigInt(value))
  if (inIpv6Range(value, '64:ff9b::', 96)) return isPrivateIpv4(ipv4FromBigInt(value))

  return (
    inIpv6Range(value, '::', 96) ||
    inIpv6Range(value, '64:ff9b:1::', 48) ||
    inIpv6Range(value, '100::', 64) ||
    inIpv6Range(value, '2001::', 32) ||
    inIpv6Range(value, '2001:2::', 48) ||
    inIpv6Range(value, '2001:10::', 28) ||
    inIpv6Range(value, '2001:20::', 28) ||
    inIpv6Range(value, '2001:db8::', 32) ||
    inIpv6Range(value, '2002::', 16) ||
    inIpv6Range(value, '3fff::', 20) ||
    inIpv6Range(value, 'fc00::', 7) ||
    inIpv6Range(value, 'fe80::', 10) ||
    inIpv6Range(value, 'fec0::', 10) ||
    inIpv6Range(value, 'ff00::', 8)
  )
}

export function isPrivateAddress(address) {
  const value = String(address || '')
    .trim()
    .toLowerCase()
  if (net.isIPv4(value)) return isPrivateIpv4(value)
  const ipv6 = ipv6ToBigInt(value)
  if (ipv6 === null) return true
  return isPrivateIpv6(ipv6)
}

export async function resolvePublicHost(hostname) {
  const host = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
  if (!host) throw new Error('地址缺少主机名')

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('不允许访问本地或内网地址')
  }

  const literalFamily = net.isIP(host)
  if (literalFamily) {
    if (isPrivateAddress(host)) throw new Error('不允许访问本地或内网地址')
    return [{ address: host, family: literalFamily }]
  }

  let records
  try {
    records = await dns.lookup(host, { all: true, verbatim: true })
  } catch {
    throw new Error(`无法解析域名：${host}`)
  }
  if (!records.length) throw new Error(`无法解析域名：${host}`)
  if (records.some((record) => isPrivateAddress(record.address))) {
    throw new Error(t('该域名解析到本地或内网地址，已拒绝访问'))
  }
  return records.map((record) => ({ address: record.address, family: record.family }))
}
