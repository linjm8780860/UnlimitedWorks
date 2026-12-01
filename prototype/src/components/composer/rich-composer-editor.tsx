'use client';

import {
  AudioLines,
  FileText,
  Image as ImageIcon,
  MapPin,
  Paperclip,
  Sparkles,
  Video,
  type LucideIcon,
} from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  type UIEvent,
} from 'react';
import { createPortal } from 'react-dom';

export type RichEditorReferenceKind =
  | 'marker'
  | 'text'
  | 'image'
  | 'audio'
  | 'video'
  | 'file'
  | 'skill';

export type RichEditorReference = {
  id: string;
  label: string;
  kind: RichEditorReferenceKind;
  nodeId?: string;
  markerId?: string;
  color?: string;
  thumbnailUrl?: string;
};

export type RichEditorMentionItem = RichEditorReference & {
  description?: string;
  nodeType?: string;
  chipLabel?: string;
  searchText?: string;
  menuDescription?: string;
  menuSection?: string;
  tooltip?: string;
  previewUrl?: string;
  sortIndex?: number;
  hiddenFromMenu?: boolean;
};

const MENTION_PAGE_SIZE = 10;
const MENTION_ALL_NODES_SECTION = '全部节点';
const mentionKindOrder: RichEditorReferenceKind[] = [
  'image',
  'text',
  'marker',
  'audio',
  'video',
  'file',
  'skill',
];
const mentionKindLabels: Record<RichEditorReferenceKind, string> = {
  image: '图片',
  text: '文本',
  marker: '标记',
  audio: '音频',
  video: '视频',
  file: '文件',
  skill: '技能',
};
const mentionKindPresentations: Record<
  RichEditorReferenceKind,
  { icon: LucideIcon; color: string }
> = {
  image: { icon: ImageIcon, color: 'text-blue-400' },
  text: { icon: FileText, color: 'text-emerald-400' },
  marker: { icon: MapPin, color: 'text-amber-400' },
  audio: { icon: AudioLines, color: 'text-pink-400' },
  video: { icon: Video, color: 'text-violet-400' },
  file: { icon: Paperclip, color: 'text-zinc-400' },
  skill: { icon: Sparkles, color: 'text-purple-400' },
};
const mentionSearchAliases: Record<RichEditorReferenceKind, string[]> = {
  image: ['image', 'img', '图', '图片'],
  text: ['text', '文', '文本'],
  marker: ['marker', 'mark', '标记'],
  audio: ['audio', 'music', '音', '音频'],
  video: ['video', 'vid', '视', '视频'],
  file: ['file', '文件', '附件'],
  skill: ['skill', '技能'],
};

function mentionSection(item: RichEditorMentionItem) {
  return item.menuSection?.trim() || mentionKindLabels[item.kind];
}

function mentionMatches(item: RichEditorMentionItem, value: string) {
  const query = value.trim().toLowerCase();
  if (!query) return true;
  const fields = [
    item.label,
    item.chipLabel,
    item.description,
    item.menuDescription,
    item.searchText,
    item.nodeType,
    item.kind,
  ];
  if (
    fields.some((field) =>
      String(field ?? '').toLowerCase().includes(query),
    )
  ) {
    return true;
  }
  return mentionSearchAliases[item.kind].some(
    (alias) =>
      alias.toLowerCase().includes(query) ||
      query.includes(alias.toLowerCase()),
  );
}

export function richEditorReferenceKind(
  nodeType: string,
): RichEditorReferenceKind {
  if (nodeType.includes('image')) return 'image';
  if (nodeType.includes('video')) return 'video';
  if (nodeType.includes('audio')) return 'audio';
  if (nodeType.includes('text')) return 'text';
  return 'file';
}

function tokenText(value: string) {
  return value.replace(/\]\]/g, '〕').replace(/\[\[/g, '〔');
}

function referenceToken(chip: HTMLElement) {
  const kind =
    (chip.dataset.uwReferenceKind as RichEditorReferenceKind | undefined) ??
    'file';
  const label = tokenText(chip.dataset.uwReferenceLabel ?? chip.textContent ?? '');
  let identity = chip.dataset.uwReferenceId ?? '';
  if (kind === 'marker') {
    const nodeId = chip.getAttribute('data-marker-ref-node-id') ?? '';
    const markerId = chip.getAttribute('data-marker-ref-id') ?? '';
    return `[[marker:${tokenText(nodeId)}:${tokenText(markerId)}|${label}]]`;
  }
  if (
    kind === 'text' ||
    kind === 'image' ||
    kind === 'audio' ||
    kind === 'video'
  ) {
    identity =
      chip.getAttribute(`data-${kind}-ref-id`) ??
      identity;
    return `[[${kind}:${tokenText(identity)}|${label}]]`;
  }
  return `[[${kind}:${tokenText(identity)}|${label}]]`;
}

function serializeEditorNode(
  node: Node,
  includeReferences = false,
): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof HTMLElement)) return '';
  if (node.hasAttribute('data-uw-reference-id')) {
    return includeReferences ? referenceToken(node) : '';
  }
  if (node.hasAttribute('data-ref-caret-anchor')) return '';
  if (node.tagName === 'BR') return '\n';
  const line = node.tagName === 'DIV' || node.tagName === 'P';
  let text = '';
  for (const child of Array.from(node.childNodes)) {
    const childText = serializeEditorNode(child, includeReferences);
    if (line && text && !text.endsWith('\n') && childText) text += '\n';
    text += childText;
  }
  if (line && text && !text.endsWith('\n')) text += '\n';
  return text;
}

function editorText(editor: HTMLElement) {
  const text = serializeEditorNode(editor)
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
  return text === '\n' ? '' : text;
}

export function serializeRichEditorValue(editor: HTMLElement) {
  return serializeEditorNode(editor, true).replace(/\n{3,}/g, '\n\n');
}

function focusAtEnd(editor: HTMLElement) {
  editor.focus();
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

function insertPlainText(editor: HTMLElement, text: string) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    editor.append(document.createTextNode(text));
  } else {
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  editor.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      inputType: 'insertFromPaste',
      data: text,
    }),
  );
}

function insertClipboardContent(
  editor: HTMLElement,
  text: string,
  references: RichEditorReference[],
) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    insertPlainText(editor, text);
    return;
  }
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const fragment = document.createDocumentFragment();
  const pattern =
    /\[\[(marker|text|image|audio|video|file|skill):([^|\]]+)\|((?:[^\]]|\](?!\]))*)\]\]/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > cursor) {
      fragment.append(document.createTextNode(text.slice(cursor, match.index)));
    }
    const kind = match[1] as RichEditorReferenceKind;
    const identity = match[2].replace(/〕/g, ']]').replace(/〔/g, '[[');
    const label = match[3].replace(/〕/g, ']]').replace(/〔/g, '[[');
    const reference = references.find(
      (item) =>
        item.kind === kind &&
        (kind === 'marker'
          ? `${item.nodeId}:${item.markerId}` === identity
          : item.nodeId === identity || item.id === identity),
    );
    if (reference) {
      fragment.append(createReferenceNode(reference));
      const anchor = document.createElement('span');
      anchor.setAttribute('data-ref-caret-anchor', 'true');
      anchor.textContent = '\u200b';
      fragment.append(anchor);
    } else {
      fragment.append(document.createTextNode(label));
    }
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) {
    fragment.append(document.createTextNode(text.slice(cursor)));
  }
  range.insertNode(fragment);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
  editor.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      inputType: 'insertFromPaste',
      data: text,
    }),
  );
}

function referenceIconMarkup(kind: RichEditorReferenceKind) {
  if (kind === 'marker') {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';
  }
  if (kind === 'text') {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>';
  }
  if (kind === 'image') {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>';
  }
  if (kind === 'audio') {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
  }
  if (kind === 'video') {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m22 8-6 4 6 4V8"/><rect width="14" height="12" x="2" y="6" rx="2"/></svg>';
  }
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 1 1 5.66 5.66l-9.2 9.19a2 2 0 1 1-2.83-2.83l8.49-8.48"/></svg>';
}

function createReferenceNode(reference: RichEditorReference) {
  const chip = document.createElement('span');
  const kindClass =
    reference.kind === 'file' || reference.kind === 'skill'
      ? 'uw-skillref-chip'
      : `uw-${reference.kind}ref-chip`;
  chip.className = kindClass;
  chip.contentEditable = 'false';
  chip.tabIndex = -1;
  chip.title = reference.label;
  chip.setAttribute('role', 'button');
  chip.setAttribute('data-uw-reference-id', reference.id);
  chip.setAttribute('data-uw-reference-kind', reference.kind);
  chip.setAttribute('data-uw-reference-label', reference.label);
  if (
    reference.kind === 'marker' &&
    reference.nodeId &&
    reference.markerId
  ) {
    chip.setAttribute('data-marker-ref-node-id', reference.nodeId);
    chip.setAttribute('data-marker-ref-id', reference.markerId);
    chip.setAttribute('data-marker-ref-label', reference.label);
    chip.setAttribute(
      'data-marker-ref-color',
      reference.color ?? '#f59e0b',
    );
    chip.style.setProperty(
      '--marker-color',
      reference.color ?? '#f59e0b',
    );
  } else if (
    reference.kind === 'text' ||
    reference.kind === 'image' ||
    reference.kind === 'audio' ||
    reference.kind === 'video'
  ) {
    chip.setAttribute(
      `data-${reference.kind}-ref-id`,
      reference.nodeId ?? reference.id,
    );
    chip.setAttribute(
      `data-${reference.kind}-ref-label`,
      reference.label,
    );
    if (reference.kind === 'text') {
      chip.setAttribute('data-text-ref-title', reference.label);
    }
  }
  if (reference.kind === 'file' || reference.kind === 'skill') {
    chip.setAttribute('data-file-ref-id', reference.id);
  }

  if (
    (reference.kind === 'image' ||
      reference.kind === 'video' ||
      reference.kind === 'marker') &&
    reference.thumbnailUrl
  ) {
    const preview = document.createElement(
      reference.kind === 'video' ? 'video' : 'img',
    );
    preview.className = `uw-${reference.kind}ref-thumb`;
    if (preview instanceof HTMLImageElement) {
      preview.src = reference.thumbnailUrl;
      preview.alt = reference.label;
    } else {
      preview.src = reference.thumbnailUrl;
      preview.muted = true;
      preview.preload = 'metadata';
    }
    chip.appendChild(preview);
  } else {
    const icon = document.createElement('span');
    icon.className = `uw-${reference.kind}ref-icon`;
    icon.innerHTML = referenceIconMarkup(reference.kind);
    chip.appendChild(icon);
  }

  const label = document.createElement('span');
  label.className = `uw-${reference.kind}ref-title`;
  label.textContent = reference.label;
  chip.appendChild(label);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'uw-chip-remove';
  remove.setAttribute('aria-label', '移除引用');
  remove.textContent = '×';
  chip.appendChild(remove);
  chip.setAttribute(
    'data-uw-reference-token',
    referenceToken(chip),
  );
  return chip;
}

function referenceChip(editor: HTMLElement, id: string) {
  return Array.from(
    editor.querySelectorAll<HTMLElement>('[data-uw-reference-id]'),
  ).find((chip) => chip.dataset.uwReferenceId === id);
}

function mentionContext(editor: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (
    !range.collapsed ||
    !editor.contains(range.startContainer)
  ) {
    return null;
  }
  if (range.startContainer.nodeType !== Node.TEXT_NODE) return null;
  const textNode = range.startContainer as Text;
  const before = textNode.data.slice(0, range.startOffset);
  const match = /(?:^|\s)@([^\s@]*)$/.exec(before);
  if (!match) return null;
  const tokenStart = before.lastIndexOf('@');
  if (tokenStart < 0) return null;
  const tokenRange = range.cloneRange();
  tokenRange.setStart(textNode, tokenStart);
  const bounds = tokenRange.getBoundingClientRect();
  const fallback = editor.getBoundingClientRect();
  return {
    query: match[1] ?? '',
    range: tokenRange,
    anchorRect:
      bounds.width > 0 || bounds.height > 0 ? bounds : fallback,
  };
}

function appendReference(editor: HTMLElement, reference: RichEditorReference) {
  const chip = createReferenceNode(reference);
  const anchor = document.createElement('span');
  anchor.setAttribute('data-ref-caret-anchor', 'true');
  anchor.textContent = '\u200b';
  editor.append(chip, anchor);
}

function setPlainTextPreservingReferences(
  editor: HTMLElement,
  value: string,
) {
  const references = Array.from(
    editor.querySelectorAll<HTMLElement>('[data-uw-reference-id]'),
  );
  editor.replaceChildren();
  if (value) editor.append(document.createTextNode(value));
  if (references.length > 0) {
    if (value && !value.endsWith(' ')) editor.append(document.createTextNode(' '));
    for (const reference of references) {
      const anchor = document.createElement('span');
      anchor.setAttribute('data-ref-caret-anchor', 'true');
      anchor.textContent = '\u200b';
      editor.append(reference, anchor);
    }
  }
  focusAtEnd(editor);
}

function MentionItemVisual({
  item,
  selected,
}: {
  item: RichEditorMentionItem;
  selected: boolean;
}) {
  const presentation = mentionKindPresentations[item.kind];
  const Icon = presentation.icon;
  const hasPreview =
    (Boolean(item.thumbnailUrl) &&
      ['image', 'marker', 'video'].includes(item.kind)) ||
    (item.kind === 'video' && Boolean(item.previewUrl));
  return (
    <span
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md ${
        selected ? 'bg-white/10' : 'bg-white/5'
      }`}
    >
      {hasPreview ? (
        item.kind === 'video' && item.previewUrl && !item.thumbnailUrl ? (
          <video
            src={item.previewUrl}
            className="h-7 w-7 object-cover"
            muted
            playsInline
            preload="metadata"
            onLoadedMetadata={(event) => {
              event.currentTarget.currentTime = 0.1;
            }}
          />
        ) : (
          <img
            src={item.thumbnailUrl}
            alt={item.chipLabel ?? item.label}
            className="h-7 w-7 object-cover"
            loading="lazy"
          />
        )
      ) : (
        <Icon size={14} className={presentation.color} />
      )}
    </span>
  );
}

export const RichComposerEditor = forwardRef<
  HTMLDivElement,
  {
    value: string;
    onChange: (value: string) => void;
    onSubmit: () => void;
    disabled?: boolean;
    compact?: boolean;
    variant?: 'composer' | 'node';
    height?: number;
    ariaLabel: string;
    placeholder?: string;
    references?: RichEditorReference[];
    onRemoveReference?: (id: string) => void;
    onReferenceClick?: (id: string) => void;
    mentionItems?: RichEditorMentionItem[];
    mentionMenuMode?: 'inline-filter' | 'search-input';
    onMentionSelect?: (item: RichEditorMentionItem) => void;
    overlay?: ReactNode;
  }
>(function RichComposerEditor(
  {
    value,
    onChange,
    onSubmit,
    disabled = false,
    compact = false,
    variant = 'composer',
    height: editorHeight,
    ariaLabel,
    placeholder = '',
    references = [],
    onRemoveReference,
    onReferenceClick,
    mentionItems = [],
    mentionMenuMode = 'inline-filter',
    onMentionSelect,
    overlay,
  },
  forwardedRef,
) {
  const localRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionRange, setMentionRange] = useState<Range | null>(null);
  const [mentionPosition, setMentionPosition] = useState({
    left: 8,
    top: 8,
  });
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionSearchText, setMentionSearchText] = useState('');
  const [mentionPageSize, setMentionPageSize] = useState(
    MENTION_PAGE_SIZE,
  );
  const mentionSearchRef = useRef<HTMLInputElement>(null);
  const mentionListRef = useRef<HTMLDivElement>(null);
  const height = editorHeight ?? (variant === 'node' ? 90 : compact ? 86 : 72);
  const mentionFilter =
    mentionMenuMode === 'search-input'
      ? mentionSearchText
      : mentionQuery ?? '';
  const filteredMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    return mentionItems
      .filter((item) => !item.hiddenFromMenu)
      .filter((item) => mentionMatches(item, mentionFilter))
      .sort((left, right) => {
        if (
          left.sortIndex !== undefined ||
          right.sortIndex !== undefined
        ) {
          return (left.sortIndex ?? 0) - (right.sortIndex ?? 0);
        }
        return (
          mentionKindOrder.indexOf(left.kind) -
          mentionKindOrder.indexOf(right.kind)
        );
      });
  }, [mentionFilter, mentionItems, mentionQuery]);
  const allNodesTotal = useMemo(
    () =>
      filteredMentions.filter(
        (item) => mentionSection(item) === MENTION_ALL_NODES_SECTION,
      ).length,
    [filteredMentions],
  );
  const visibleMentions = useMemo(() => {
    if (mentionFilter.trim()) return filteredMentions;
    let allNodesIndex = 0;
    return filteredMentions.filter((item) => {
      if (mentionSection(item) !== MENTION_ALL_NODES_SECTION) return true;
      const visible = allNodesIndex < mentionPageSize;
      allNodesIndex += 1;
      return visible;
    });
  }, [filteredMentions, mentionFilter, mentionPageSize]);
  const mentionGroups = useMemo(() => {
    const sections = Array.from(
      new Set(visibleMentions.map((item) => mentionSection(item))),
    );
    return sections.map((section) => ({
      section,
      items: visibleMentions.filter(
        (item) => mentionSection(item) === section,
      ),
      total: filteredMentions.filter(
        (item) => mentionSection(item) === section,
      ).length,
    }));
  }, [filteredMentions, visibleMentions]);

  useEffect(() => {
    const editor = localRef.current;
    if (!editor || editorText(editor) === value) return;
    setPlainTextPreservingReferences(editor, value);
    if (document.activeElement === editor || value) focusAtEnd(editor);
  }, [value]);

  useEffect(() => {
    const editor = localRef.current;
    if (!editor) return;
    const wanted = new Map(references.map((reference) => [reference.id, reference]));
    for (const chip of Array.from(
      editor.querySelectorAll<HTMLElement>('[data-uw-reference-id]'),
    )) {
      const id = chip.dataset.uwReferenceId ?? '';
      if (wanted.has(id)) continue;
      chip.nextElementSibling?.hasAttribute('data-ref-caret-anchor') &&
        chip.nextElementSibling.remove();
      chip.remove();
    }
    for (const reference of references) {
      if (referenceChip(editor, reference.id)) continue;
      appendReference(editor, reference);
    }
  }, [references]);

  useEffect(() => {
    setMentionPageSize(MENTION_PAGE_SIZE);
  }, [mentionFilter, mentionItems]);

  useEffect(() => {
    if (mentionFilter.trim() || mentionQuery === null) return;
    const selected = filteredMentions[mentionIndex];
    if (
      !selected ||
      mentionSection(selected) !== MENTION_ALL_NODES_SECTION
    ) {
      return;
    }
    const selectedPosition = filteredMentions
      .filter(
        (item) => mentionSection(item) === MENTION_ALL_NODES_SECTION,
      )
      .indexOf(selected);
    if (selectedPosition < 0 || selectedPosition < mentionPageSize) return;
    const nextPageSize = Math.min(
      allNodesTotal,
      Math.max(
        mentionPageSize + MENTION_PAGE_SIZE,
        Math.ceil((selectedPosition + 1) / MENTION_PAGE_SIZE) *
          MENTION_PAGE_SIZE,
      ),
    );
    if (nextPageSize > mentionPageSize) setMentionPageSize(nextPageSize);
  }, [
    allNodesTotal,
    filteredMentions,
    mentionFilter,
    mentionIndex,
    mentionPageSize,
    mentionQuery,
  ]);

  useEffect(() => {
    if (mentionQuery === null || mentionMenuMode !== 'search-input') return;
    const timer = window.setTimeout(() => {
      mentionSearchRef.current?.focus();
      mentionSearchRef.current?.select();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [mentionMenuMode, mentionQuery]);

  useEffect(() => {
    if (mentionQuery === null) return;
    const selected = mentionListRef.current?.querySelector(
      `[data-mention-index="${mentionIndex}"]`,
    );
    selected?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [mentionIndex, mentionQuery, visibleMentions.length]);

  const refreshMentionMenu = (editor: HTMLElement) => {
    const context = mentionContext(editor);
    if (!context || mentionItems.length === 0) {
      setMentionQuery(null);
      setMentionRange(null);
      setMentionSearchText('');
      return;
    }
    const width = Math.min(460, window.innerWidth - 16);
    const heightEstimate = Math.min(
      420,
      72 +
        (mentionMenuMode === 'search-input' ? 54 : 0) +
        Math.min(visibleMentions.length, MENTION_PAGE_SIZE) * 44,
    );
    const left = Math.max(
      8,
      Math.min(context.anchorRect.left, window.innerWidth - width - 8),
    );
    const below = context.anchorRect.bottom + 4;
    const top =
      below + heightEstimate <= window.innerHeight - 8
        ? below
        : Math.max(8, context.anchorRect.top - heightEstimate - 4);
    setMentionRange(context.range);
    setMentionPosition({ left, top });
    setMentionSearchText(context.query);
    setMentionQuery((current) => {
      if (current !== context.query) setMentionIndex(0);
      return context.query;
    });
  };

  const chooseMention = (item: RichEditorMentionItem) => {
    const editor = localRef.current;
    if (!editor || !mentionRange) return;
    mentionRange.deleteContents();
    const chip = createReferenceNode(item);
    const anchor = document.createElement('span');
    anchor.setAttribute('data-ref-caret-anchor', 'true');
    anchor.textContent = '\u200b';
    mentionRange.insertNode(chip);
    const after = document.createRange();
    after.setStartAfter(chip);
    after.insertNode(anchor);
    after.setStartAfter(anchor);
    after.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(after);
    setMentionQuery(null);
    setMentionRange(null);
    onMentionSelect?.(item);
    handleInput(editor);
    editor.focus();
  };

  const closeMentionMenu = () => {
    setMentionQuery(null);
    setMentionRange(null);
    setMentionSearchText('');
  };

  const moveMentionSelection = (direction: 1 | -1) => {
    if (filteredMentions.length === 0) return;
    setMentionIndex(
      (current) =>
        (current + direction + filteredMentions.length) %
        filteredMentions.length,
    );
  };

  const commitMentionSelection = () => {
    const item = filteredMentions[mentionIndex];
    if (item) {
      chooseMention(item);
      return;
    }
    closeMentionMenu();
  };

  const handleMentionMenuKeyDown = (
    event: KeyboardEvent<HTMLElement>,
  ) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveMentionSelection(event.key === 'ArrowDown' ? 1 : -1);
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      commitMentionSelection();
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeMentionMenu();
      return true;
    }
    return false;
  };

  const handleMentionListScroll = (
    event: UIEvent<HTMLDivElement>,
  ) => {
    if (mentionFilter.trim() || mentionPageSize >= allNodesTotal) return;
    const element = event.currentTarget;
    if (
      element.scrollTop + element.clientHeight >=
      element.scrollHeight - 32
    ) {
      setMentionPageSize((current) =>
        Math.min(allNodesTotal, current + MENTION_PAGE_SIZE),
      );
    }
  };

  const handleInput = (editor: HTMLDivElement) => {
    if (composingRef.current) return;
    const presentIds = new Set(
      Array.from(
        editor.querySelectorAll<HTMLElement>('[data-uw-reference-id]'),
      ).map((chip) => chip.dataset.uwReferenceId),
    );
    for (const reference of references) {
      if (!presentIds.has(reference.id)) onRemoveReference?.(reference.id);
    }
    onChange(editorText(editor));
    refreshMentionMenu(editor);
  };

  const handlePaste = (
    event: ClipboardEvent<HTMLDivElement>,
  ) => {
    event.preventDefault();
    const text = event.clipboardData
      .getData('text/plain')
      .replace(/\r\n?/g, '\n');
    if (!text) return;
    if (text.includes('[[')) {
      insertClipboardContent(event.currentTarget, text, references);
    } else {
      insertPlainText(event.currentTarget, text);
    }
  };

  const handleCopy = (event: ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.clipboardData.setData(
      'text/plain',
      serializeRichEditorValue(event.currentTarget),
    );
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLDivElement>,
  ) => {
    if (
      mentionQuery !== null &&
      handleMentionMenuKeyDown(event)
    ) {
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      onSubmit();
      return;
    }
    if (event.key === 'Backspace') {
      const selection = window.getSelection();
      const range = selection?.rangeCount
        ? selection.getRangeAt(0)
        : null;
      if (selection && range?.collapsed) {
        let previous: Node | null = null;
        if (
          range.startContainer.nodeType === Node.TEXT_NODE &&
          range.startOffset === 0
        ) {
          previous = range.startContainer.previousSibling;
        } else if (range.startContainer.nodeType === Node.ELEMENT_NODE) {
          previous =
            range.startContainer.childNodes[range.startOffset - 1] ?? null;
        }
        const anchor =
          previous instanceof HTMLElement &&
          previous.hasAttribute('data-ref-caret-anchor')
            ? previous
            : null;
        const chip =
          (anchor?.previousElementSibling as HTMLElement | null) ??
          (previous instanceof HTMLElement &&
          previous.hasAttribute('data-uw-reference-id')
            ? previous
            : null);
        if (chip?.hasAttribute('data-uw-reference-id')) {
          event.preventDefault();
          const id = chip.dataset.uwReferenceId ?? '';
          anchor?.remove();
          chip.remove();
          if (id) onRemoveReference?.(id);
          focusAtEnd(event.currentTarget);
        }
      }
    }
  };

  return (
    <div className="group/editor relative">
      <div
        ref={(node) => {
          localRef.current = node;
          if (typeof forwardedRef === 'function') forwardedRef(node);
          else if (forwardedRef) forwardedRef.current = node;
        }}
        role="textbox"
        aria-label={ariaLabel}
        aria-multiline="true"
        aria-disabled={disabled || undefined}
        contentEditable={!disabled}
        suppressContentEditableWarning
        spellCheck
        data-rich-editor="1"
        data-placeholder={placeholder}
        data-composer-editor="1"
        data-editor-variant={variant}
        className={
          variant === 'node'
            ? 'uw-rich-composer-editor block w-full overflow-y-auto bg-transparent text-[16px] leading-6 text-white outline-none'
            : 'uw-rich-composer-editor block w-full overflow-y-auto bg-transparent px-3 pb-2 pt-3 text-[16px] leading-[26px] text-white outline-none'
        }
        style={{
          height,
          minHeight: height,
          maxHeight: height,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}
        onInput={(event) => handleInput(event.currentTarget)}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          handleInput(event.currentTarget);
        }}
        onPaste={handlePaste}
        onCopy={handleCopy}
        onKeyDown={handleKeyDown}
        onClick={(event) => {
          const remove = (event.target as HTMLElement).closest(
            '.uw-chip-remove',
          );
          if (remove) {
            const chip = remove.closest<HTMLElement>(
              '[data-uw-reference-id]',
            );
            if (!chip) return;
            event.preventDefault();
            event.stopPropagation();
            const id = chip.dataset.uwReferenceId ?? '';
            chip.nextElementSibling?.hasAttribute('data-ref-caret-anchor') &&
              chip.nextElementSibling.remove();
            chip.remove();
            if (id) onRemoveReference?.(id);
            return;
          }
          const chip = (event.target as HTMLElement).closest<HTMLElement>(
            '[data-uw-reference-id]',
          );
          if (chip?.dataset.uwReferenceId) {
            onReferenceClick?.(chip.dataset.uwReferenceId);
            return;
          }
          refreshMentionMenu(event.currentTarget);
        }}
        onKeyUp={(event) => {
          if (
            !['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(
              event.key,
            )
          ) {
            refreshMentionMenu(event.currentTarget);
          }
        }}
      />
      {overlay ? (
        <div className="absolute bottom-1.5 right-3 z-10 flex items-center gap-1.5 opacity-0 transition-opacity duration-200 group-hover/editor:opacity-100">
          {overlay}
        </div>
      ) : null}
      {mentionQuery !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-mention-menu-root="1"
            className="fixed z-[1100] max-h-[420px] w-[min(460px,calc(100vw-16px))] overflow-hidden rounded-xl border border-gray-700 bg-[#1a1a1a]/95 text-zinc-200 shadow-2xl backdrop-blur-xl"
            style={{
              left: mentionPosition.left,
              top: mentionPosition.top,
            }}
            onMouseDown={(event) => {
              const target = event.target as HTMLElement;
              if (!target.closest('[data-mention-search-input]')) {
                event.preventDefault();
              }
              event.stopPropagation();
            }}
          >
            <div className="border-b border-white/10 bg-white/5 px-3 py-2 text-[10px] font-bold tracking-wide text-zinc-400">
              Mention 引用
            </div>
            {mentionMenuMode === 'search-input' && (
              <div className="border-b border-white/10 bg-white/[0.03] px-3 py-2">
                <input
                  ref={mentionSearchRef}
                  data-mention-search-input="1"
                  value={mentionSearchText}
                  onChange={(event) => {
                    setMentionSearchText(event.target.value);
                    setMentionIndex(0);
                  }}
                  onKeyDown={(event) => {
                    handleMentionMenuKeyDown(event);
                  }}
                  placeholder="搜索标题筛选..."
                  className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[12px] text-zinc-100 outline-none placeholder:text-zinc-500"
                />
              </div>
            )}
            <div
              ref={mentionListRef}
              className="max-h-[360px] overflow-y-auto py-1"
              onScroll={handleMentionListScroll}
            >
              {filteredMentions.length === 0 ? (
                <div className="px-3 py-4 text-center text-[11px] italic text-zinc-500">
                  未找到匹配的引用项
                </div>
              ) : (
                mentionGroups.map(({ section, items, total }) => {
                  const paged =
                    section === MENTION_ALL_NODES_SECTION &&
                    !mentionFilter.trim() &&
                    total > items.length;
                return (
                  <div key={section} className="py-1">
                    <div className="px-3 pb-1 pt-1 text-[10px] font-semibold text-zinc-400">
                      {section}
                      {paged && (
                        <span className="ml-2 font-normal text-zinc-600">
                          ({items.length}/{total})
                        </span>
                      )}
                    </div>
                    {items.map((item) => {
                      const index = filteredMentions.indexOf(item);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-mention-index={index}
                          title={
                            item.tooltip ??
                            item.menuDescription ??
                            item.description ??
                            item.label
                          }
                          onMouseEnter={() => setMentionIndex(index)}
                          onMouseDown={(event) => {
                            event.preventDefault();
                            chooseMention(item);
                          }}
                          className={`w-full px-3 py-2 text-left text-[11px] transition-colors ${
                            index === mentionIndex
                              ? 'bg-white/10 text-white'
                              : 'text-zinc-300 hover:bg-white/5'
                          }`}
                        >
                          <span className="flex min-w-0 items-start gap-2">
                            <span className="mt-[3px] shrink-0 text-[13px] font-extrabold leading-none">
                              @
                            </span>
                            <MentionItemVisual
                              item={item}
                              selected={index === mentionIndex}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold">
                                {item.chipLabel ?? item.label}
                              </span>
                              {(item.menuDescription ??
                                item.description) && (
                                <span className="block truncate text-[10px] text-zinc-500">
                                  {item.menuDescription ??
                                    item.description}
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
});
