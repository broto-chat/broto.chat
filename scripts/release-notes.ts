#!/usr/bin/env bun
import { versionNotes } from '../apps/server/src/versionNotes'

export const noteText = (version: string): string => {
  const lines = versionNotes(version.replace(/^v/, ''))
  return lines.length ? `## What's new\n\n${lines.map((l) => `- ${l}`).join('\n')}\n` : ''
}

if (import.meta.main) {
  const version = process.argv[2]
  if (!version) {
    console.error('usage: bun scripts/release-notes.ts <version>')
    process.exit(2)
  }
  const text = noteText(version)
  if (!text) {
    console.error(
      `Version ${version} has no notes in apps/server/src/versionNotes.ts. Write them before the tag.`,
    )
    process.exit(1)
  }
  process.stdout.write(text)
}
