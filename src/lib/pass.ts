import { invoke } from "@tauri-apps/api/core";
import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";

export async function listEntries(): Promise<string[]> {
  return invoke<string[]>("list_entries");
}

export async function getEntry(name: string): Promise<string> {
  return invoke<string>("get_entry", { name });
}

export async function getOtp(name: string): Promise<string> {
  return invoke<string>("get_otp", { name });
}

export async function insertEntry(
  name: string,
  content: string
): Promise<void> {
  return invoke("insert_entry", { name, content });
}

export async function editEntry(
  name: string,
  content: string
): Promise<void> {
  return invoke("edit_entry", { name, content });
}

export async function deleteEntry(name: string): Promise<void> {
  return invoke("delete_entry", { name });
}

export async function renameEntry(oldName: string, newName: string): Promise<void> {
  return invoke("rename_entry", { oldName, newName });
}

export async function generatePassword(
  name: string,
  length: number
): Promise<string> {
  return invoke<string>("generate_password", { name, length });
}

export async function gitPull(): Promise<void> {
  return invoke("git_pull");
}

export async function gitPush(): Promise<void> {
  return invoke("git_push");
}

export async function copyToClipboard(text: string): Promise<void> {
  await writeText(text);
}

export async function readClipboard(): Promise<string> {
  return readText();
}

export interface EntryField {
  key: string;
  value: string;
  hidden: boolean;
}

export interface ParsedEntry {
  password: string;
  fields: EntryField[];
  raw: string;
}

export interface Attribute {
  key: string;
  value: string;
}

// Attributes are "key: value" lines. A multi-line value continues on the
// following indented lines, which is also how lists are stored:
//
//   notes:
//     first line
//     second line
//   tags:
//     - one
//     - two
export function parseAttributes(text: string): Attribute[] {
  const attributes: Attribute[] = [];
  let current: { attr: Attribute; lines: string[] } | null = null;

  function finish() {
    if (!current) return;
    const indent = Math.min(
      ...current.lines
        .filter((l) => l.trim())
        .map((l) => l.match(/^\s*/)![0].length)
    );
    const block = current.lines
      .map((l) => l.slice(indent))
      .join("\n")
      .trimEnd();
    if (block) {
      current.attr.value = current.attr.value
        ? `${current.attr.value}\n${block}`
        : block;
    }
    current = null;
  }

  for (const line of text.split("\n")) {
    // Indented lines continue the current value; blank lines do too, as long
    // as more indented lines follow (trailing blanks are trimmed in finish)
    if (current && (/^\s/.test(line) || !line.trim())) {
      current.lines.push(line);
      continue;
    }
    finish();
    const trimmed = line.trim();
    if (!trimmed) continue;

    const idx = trimmed.indexOf(":");
    // Lines with no "key:" prefix, or URIs like otpauth://, are kept whole
    if (idx <= 0 || trimmed.slice(idx + 1).startsWith("//")) {
      attributes.push({ key: "", value: trimmed });
      continue;
    }
    let value = trimmed.slice(idx + 1).trim();
    // Tolerate YAML's literal block marker
    if (value === "|") value = "";
    const attr = { key: trimmed.slice(0, idx).trim(), value };
    attributes.push(attr);
    current = { attr, lines: [] };
  }
  finish();

  return attributes;
}

export function serializeAttributes(attributes: Attribute[]): string {
  return attributes
    .map(({ key, value }) => {
      const k = key.trim();
      const v = value.replace(/^\n+/, "").trimEnd();
      if (!v.includes("\n")) {
        if (!k) return v.trim();
        return v ? `${k}: ${v.trim()}` : `${k}:`;
      }
      if (!k) return v;
      return [`${k}:`, ...v.split("\n").map((l) => (l ? `  ${l}` : ""))].join("\n");
    })
    .filter(Boolean)
    .join("\n");
}

// A value is a list when every line is a "- " or "* " bullet
export function listItems(value: string): string[] | null {
  const lines = value.split("\n");
  if (!lines.every((l) => /^[-*](\s|$)/.test(l))) return null;
  return lines.map((l) => l.slice(1).trim());
}

// A trailing "!" on a key (e.g. "pin!: 1234") marks the field as secret:
// it's masked like the password and the "!" is dropped from its label.
export function parseEntry(raw: string): ParsedEntry {
  const lines = raw.split("\n");
  const password = lines[0] || "";
  const fields: EntryField[] = parseAttributes(lines.slice(1).join("\n"))
    .filter((attr) => attr.key)
    .map(({ key, value }) => {
      const hidden = key.length > 1 && key.endsWith("!");
      if (hidden) key = key.slice(0, -1).trimEnd();
      return { key, value, hidden };
    });

  return { password, fields, raw };
}
