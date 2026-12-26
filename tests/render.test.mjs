import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync, crc32 } from 'node:zlib'

const root = fileURLToPath(new URL('../', import.meta.url))
test('offline render produces a complete, colorful 1024px PNG under 1 MiB', async t => {
  const dir = mkdtempSync(join(root, '.render-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const previous = process.env.OUTPUT_DIR
  process.env.OUTPUT_DIR = dir
  try {
    await import("../main.ts")
  } finally {
    if (previous === undefined) delete process.env.OUTPUT_DIR
    else process.env.OUTPUT_DIR = previous
  }
  const png = readFileSync(join(dir, 'entry.png'))
  assert.ok(png.length < 1024 ** 2)
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  const chunks = []
  const compressed = []
  for (let p = 8; p < png.length;) {
    const end = p + 8 + png.readUInt32BE(p)
    const type = png.toString('ascii', p + 4, p + 8)
    assert.equal(crc32(png.subarray(p + 4, end)), png.readUInt32BE(end), type)
    chunks.push(type)
    const data = png.subarray(p + 8, end)
    if (type === 'IHDR') {
      assert.equal(data.readUInt32BE(), 1024)
      assert.equal(data.readUInt32BE(4), 1024)
      assert.deepEqual([...data.subarray(8)], [8, 2, 0, 0, 0])
    }
    if (type === 'IDAT') compressed.push(data)
    p = end + 4
  }
  assert.equal(chunks[0], 'IHDR')
  assert.equal(chunks.at(-1), 'IEND')
  const rows = inflateSync(Buffer.concat(compressed))
  assert.equal(rows.length, 1024 * 3073)
  const colors = new Set()
  for (let start = 0; start < rows.length; start += 3073) {
    assert.equal(rows[start], 1)
    // Reverse the Sub filter, using the previous pixel in the same row.
    for (let i = start + 1; i < start + 3073; i += 3) {
      if (i > start + 1) for (let c = i; c < i + 3; c++) rows[c] += rows[c - 3]
      colors.add(rows.readUIntBE(i, 3))
    }
  }
  assert.ok(colors.size > 1000)
})
