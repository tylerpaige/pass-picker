import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import type { Attribute } from "../lib/pass";

type Col = 0 | 1;

function isEmpty(attr: Attribute) {
  return !attr.key && !attr.value;
}

export default function AttributesGrid({
  attributes,
  onChange,
  onExitUp,
  gridRef,
  theme,
}: {
  attributes: Attribute[];
  onChange: (attributes: Attribute[]) => void;
  onExitUp: () => void;
  gridRef?: (el: HTMLElement | null) => void;
  theme: { input: string; label: string };
}) {
  // Always keep one blank row at the end for adding new attributes
  const rows = [...attributes, { key: "", value: "" }];
  const [active, setActive] = useState<{ row: number; col: Col }>({
    row: 0,
    col: 0,
  });
  const [editing, setEditing] = useState(false);
  const editOriginal = useRef("");
  const pendingFocus = useRef(false);
  const cellRefs = useRef(new Map<string, HTMLDivElement>());
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);

  const row = Math.min(active.row, rows.length - 1);
  const col = active.col;
  const editText = editing ? (col === 0 ? rows[row].key : rows[row].value) : "";

  // Grow the value textarea to fit its content and restore the caret after
  // programmatic edits
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (el instanceof HTMLTextAreaElement) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
    if (pendingCaret.current !== null) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  }, [editing, editText]);

  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    if (editing && inputRef.current) {
      const input = inputRef.current;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    } else {
      cellRefs.current.get(`${row}:${col}`)?.focus();
    }
  });

  function commit(next: Attribute[]) {
    // Trailing empty rows collapse into the built-in blank row
    while (next.length > 0 && isEmpty(next[next.length - 1])) next.pop();
    onChange(next);
  }

  function cellValue(r: number, c: Col) {
    return c === 0 ? rows[r].key : rows[r].value;
  }

  function setCell(r: number, c: Col, text: string) {
    const next = attributes.slice();
    if (r >= next.length) next.push({ key: "", value: "" });
    next[r] =
      c === 0
        ? { ...next[r], key: text.replace(/:/g, "") }
        : { ...next[r], value: text };
    commit(next);
  }

  function deleteRow(r: number) {
    if (r >= attributes.length) return;
    commit(attributes.filter((_, i) => i !== r));
    moveTo(Math.min(r, attributes.length - 1), col);
  }

  function moveTo(r: number, c: Col) {
    pendingFocus.current = true;
    setActive({ row: Math.max(0, r), col: c });
  }

  function step(dir: 1 | -1): { row: number; col: Col } | null {
    const idx = row * 2 + col + dir;
    if (idx < 0 || idx >= rows.length * 2) return null;
    return { row: Math.floor(idx / 2), col: (idx % 2) as Col };
  }

  function startEdit(initial?: string) {
    editOriginal.current = cellValue(row, col);
    if (initial !== undefined) setCell(row, col, initial);
    pendingFocus.current = true;
    setEditing(true);
  }

  function stopEdit() {
    pendingFocus.current = true;
    setEditing(false);
  }

  function moveVertical(dir: 1 | -1) {
    if (dir === -1 && row === 0) {
      onExitUp();
      return;
    }
    moveTo(Math.min(row + dir, rows.length - 1), col);
  }

  function handleNavKey(e: KeyboardEvent) {
    const meta = e.metaKey || e.ctrlKey;
    switch (e.key) {
      case "ArrowUp":
      case "ArrowDown":
        e.preventDefault();
        moveVertical(e.key === "ArrowUp" ? -1 : 1);
        return;
      case "ArrowLeft":
        e.preventDefault();
        if (col === 1) moveTo(row, 0);
        return;
      case "ArrowRight":
        e.preventDefault();
        if (col === 0) moveTo(row, 1);
        return;
      case "Tab": {
        const next = step(e.shiftKey ? -1 : 1);
        if (next) {
          e.preventDefault();
          moveTo(next.row, next.col);
        }
        return;
      }
      case "Enter":
        if (meta) return;
        e.preventDefault();
        startEdit();
        return;
      case "Backspace":
      case "Delete":
        e.preventDefault();
        if (meta) deleteRow(row);
        else setCell(row, col, "");
        return;
    }
    // Typing a character replaces the cell's contents, like a spreadsheet
    if (e.key.length === 1 && !meta) {
      e.preventDefault();
      startEdit(e.key);
    }
  }

  // Shift+Enter: new line, continuing a "- "/"* " list. On an empty bullet,
  // drop the bullet instead to end the list.
  function insertNewline(el: HTMLTextAreaElement) {
    const { value, selectionStart: start, selectionEnd: end } = el;
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const line = value.slice(lineStart, start);
    const bullet = line.match(/^\s*[-*] /)?.[0] ?? "";
    const restOfLine = value.slice(end).split("\n")[0];
    if (bullet && line === bullet && !restOfLine.trim()) {
      setCell(row, col, value.slice(0, lineStart) + value.slice(end));
      pendingCaret.current = lineStart;
      return;
    }
    const insert = `\n${bullet}`;
    setCell(row, col, value.slice(0, start) + insert + value.slice(end));
    pendingCaret.current = start + insert.length;
  }

  function handleEditKey(e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const meta = e.metaKey || e.ctrlKey;
    const el = e.currentTarget;
    switch (e.key) {
      case "Escape":
        e.preventDefault();
        setCell(row, col, editOriginal.current);
        stopEdit();
        return;
      case "Enter":
      case "Tab": {
        if (meta) return;
        if (e.key === "Enter" && e.shiftKey) {
          e.preventDefault();
          if (el instanceof HTMLTextAreaElement) insertNewline(el);
          return;
        }
        e.preventDefault();
        stopEdit();
        const next = step(e.key === "Tab" && e.shiftKey ? -1 : 1);
        if (next) moveTo(next.row, next.col);
        return;
      }
      case "ArrowUp":
      case "ArrowDown": {
        const up = e.key === "ArrowUp";
        // Within multi-line text, only leave the cell from its first/last line
        const onEdge = up
          ? !el.value.slice(0, el.selectionStart ?? 0).includes("\n")
          : !el.value.slice(el.selectionEnd ?? 0).includes("\n");
        if (!onEdge) return;
        e.preventDefault();
        stopEdit();
        moveVertical(up ? -1 : 1);
        return;
      }
      case ":":
        if (col !== 0) return;
        e.preventDefault();
        stopEdit();
        moveTo(row, 1);
        return;
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={gridRef}
        tabIndex={-1}
        onFocus={(e) => {
          if (e.target === e.currentTarget) {
            cellRefs.current.get(`${row}:${col}`)?.focus();
          }
        }}
        className={`grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] overflow-hidden rounded-md ${theme.input} font-mono text-[14px] leading-6 outline-none`}
      >
        {rows.map((attr, r) => {
          const isTrailing = r === rows.length - 1;
          const isFirst = r === 0;
          return (
            <div key={r} className="group contents">
              {([0, 1] as Col[]).map((c) => {
                const isActive = r === row && c === col;
                const isEditing = isActive && editing;
                const text = c === 0 ? attr.key : attr.value;
                return (
                  <div
                    key={c}
                    ref={(el) => {
                      if (el) cellRefs.current.set(`${r}:${c}`, el);
                      else cellRefs.current.delete(`${r}:${c}`);
                    }}
                    tabIndex={isActive && !editing ? 0 : -1}
                    onMouseDown={(e) => {
                      if (isEditing) return;
                      e.preventDefault();
                      if (editing) setEditing(false);
                      moveTo(r, c);
                    }}
                    onDoubleClick={() => {
                      if (!isEditing) startEdit();
                    }}
                    onKeyDown={isEditing ? undefined : handleNavKey}
                    className={`relative min-w-0 py-2 pl-3 outline-none ${
                      c === 1 ? "pr-8" : "pr-3"
                    } ${isFirst ? "" : "border-t border-white/10"} ${
                      c === 1 ? "border-l border-white/10" : ""
                    } ${
                      // Corner cells round to match the table so focus outlines aren't clipped
                      isFirst ? (c === 0 ? "rounded-tl-md" : "rounded-tr-md") : ""
                    } ${
                      isTrailing ? (c === 0 ? "rounded-bl-md" : "rounded-br-md") : ""
                    } ${
                      isEditing
                        ? "bg-black/20 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.6)]"
                        : "focus:bg-white/10 focus:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.3)]"
                    }`}
                  >
                    {isEditing && c === 0 ? (
                      <input
                        ref={inputRef}
                        data-cell-editor
                        type="text"
                        value={text}
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        onChange={(e) => setCell(r, c, e.target.value)}
                        onKeyDown={handleEditKey}
                        onBlur={() => setEditing(false)}
                        className="block w-full bg-transparent p-0 outline-none"
                      />
                    ) : isEditing ? (
                      <textarea
                        ref={inputRef}
                        data-cell-editor
                        rows={1}
                        value={text}
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        onChange={(e) => setCell(r, c, e.target.value)}
                        onKeyDown={handleEditKey}
                        onBlur={() => setEditing(false)}
                        className="block w-full resize-none overflow-hidden bg-transparent p-0 outline-none [overflow-wrap:anywhere]"
                      />
                    ) : (
                      <span
                        className={`block ${
                          c === 0
                            ? "truncate"
                            : "whitespace-pre-wrap [overflow-wrap:anywhere]"
                        } ${text ? "" : "select-none opacity-40"}`}
                      >
                        {text || (isTrailing ? (c === 0 ? "key" : "value") : " ")}
                      </span>
                    )}
                    {c === 1 && !isTrailing && (
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label="Delete attribute"
                        onMouseDown={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        onClick={() => deleteRow(r)}
                        className="absolute inset-y-0 right-0 px-2 opacity-0 transition hover:!opacity-100 group-hover:opacity-50"
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <ul
        className={`list-disc pl-4 font-mono text-[12px] ${theme.label} opacity-80`}
      >
        <li>enter to edit</li>
        <li>shift+enter for a new line</li>
        <li>start lines with - for a list</li>
        <li>cmd+backspace deletes row</li>
      </ul>
    </div>
  );
}
