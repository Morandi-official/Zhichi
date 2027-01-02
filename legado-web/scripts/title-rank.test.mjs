import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../src/utils/titleRank.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2021, module: ts.ModuleKind.ESNext },
})
const { titleQuery, titleRank } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)

test('query strips paired marks and normalizes whitespace without joining words', () => {
  assert.equal(titleQuery(' 《  深海　 余烬 》 '), '深海 余烬')
  assert.equal(titleQuery('《未闭合'), '《未闭合')
  assert.equal(titleQuery('〈Ａ　B〉'), 'A B')
})
test('late exact titles precede related titles and preserve all sources and previous snapshots', () => {
  const results = titleRank(' 《深海余烬》 ')
  results.append([{ name: '深海余烬续', author: '深海余烬', id: 1 }, { name: '深海余烬', id: 2 }])
  const previous = results.snapshot()
  results.append([{ name: '深海余烬（续）', id: 3 }, { name: '〈 深 海余烬〉', id: 4 }, { name: '深海余烬', id: 5 }])
  assert.deepEqual(results.snapshot().map(b => b.id), [2, 4, 5, 1, 3])
  assert.deepEqual(previous.map(b => b.id), [2, 1])
})
test('different punctuation remains significant', () => {
  const results = titleRank('AI 2.0')
  results.append([{ name: 'AI20' }, { name: 'Ａｉ　２．０' }])
  assert.deepEqual(results.snapshot().map(b => b.name), ['Ａｉ　２．０', 'AI20'])
})
