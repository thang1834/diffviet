// Integration suite running INSIDE a real VS Code extension host
// (#72). Plain asserts, no test framework: @vscode/test-electron only
// needs an exported run() that rejects on failure.
const assert = require('node:assert/strict')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const vscode = require('vscode')

async function waitFor(predicate, label, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = predicate()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  throw new Error(`timed out waiting for ${label}`)
}

function diffTabs() {
  // TabInputTextDiff is identified structurally: constructor names are
  // minified in release builds.
  return vscode.window.tabGroups.all
    .flatMap(group => group.tabs)
    .filter(tab => tab.input && tab.input.original && tab.input.modified)
}

async function run() {
  const extension = vscode.extensions.getExtension('diffviet.diffviet')
  assert.ok(extension, 'extension diffviet.diffviet not found')
  await extension.activate()
  assert.equal(extension.isActive, true)

  const commands = await vscode.commands.getCommands(true)
  for (const command of [
    'diffviet.diffSelectedText',
    'diffviet.diffTwoFiles',
    'diffviet.clearStoredSelection',
  ]) {
    assert.ok(commands.includes(command), `command not registered: ${command}`)
  }
  console.log('suite: extension active, 3 commands registered')

  // diffTwoFiles with Explorer-style args opens the native diff editor.
  const dir = mkdtempSync(join(tmpdir(), 'diffviet-vscode-'))
  const leftPath = join(dir, 'left.txt')
  const rightPath = join(dir, 'right.txt')
  writeFileSync(leftPath, 'một\nhai\nba\n')
  writeFileSync(rightPath, 'một\nHAI\nba\nbốn\n')
  const leftUri = vscode.Uri.file(leftPath)
  const rightUri = vscode.Uri.file(rightPath)
  await vscode.commands.executeCommand('diffviet.diffTwoFiles', leftUri, [leftUri, rightUri])
  const fileDiff = await waitFor(
    () => diffTabs().find(tab => tab.label.includes('left.txt')),
    'file diff tab',
  )
  console.log(`suite: diffTwoFiles opened diff tab "${fileDiff.label}"`)

  // diffSelectedText two-step capture opens an untitled diff.
  const doc = await vscode.workspace.openTextDocument({
    content: 'alpha\nbeta\ngamma\ndelta\n',
    language: 'plaintext',
  })
  const editor = await vscode.window.showTextDocument(doc)
  // The command awaits its information message, which nobody dismisses
  // headlessly; fire without awaiting and poll for the resulting tab.
  editor.selection = new vscode.Selection(0, 0, 1, 4) // alpha\nbeta
  void vscode.commands.executeCommand('diffviet.diffSelectedText')
  await new Promise(resolve => setTimeout(resolve, 1000))
  editor.selection = new vscode.Selection(2, 0, 3, 5) // gamma\ndelta
  void vscode.commands.executeCommand('diffviet.diffSelectedText')
  const selectionDiff = await waitFor(
    () => diffTabs().find(tab => tab.label.includes('alpha')),
    'selection diff tab',
  )
  console.log(`suite: diffSelectedText opened diff tab "${selectionDiff.label}"`)

  void vscode.commands.executeCommand('diffviet.clearStoredSelection')
  await new Promise(resolve => setTimeout(resolve, 500))
  console.log('suite: clearStoredSelection ran')
}

module.exports = { run }
