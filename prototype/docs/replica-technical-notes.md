# Unlimited Works 1:1 Replica Technical Notes

Date: 2026-11-08
Last verified: 2026-11-15.

## Current Architecture

The primary application is now a Next.js 15 App Router project. The route group
`src/app/(workspace)` shares a client application shell, while each major desktop surface
is implemented as its own route:

- `/`
- `/projects`
- `/canvas`
- `/skills`
- `/plugins`
- `/automations`

The old compiled frontend remains under `reference/compiled-frontend`. It is used as an
evidence and asset source, not as the live application iframe.

## Application Shell

Verified reference dimensions:

- Titlebar: 32 px high.
- Sidebar: 168 px expanded, 48 px collapsed.
- Sidebar resizer range: 160 to 280 px.
- Settings dialog: 800 x 780 px at a 1512 x 828 viewport.
- Home content column: 780 px wide.
- Home heading: 44 px high.
- Home composer shell: 780 x 158 px.
- Recent projects section: 780 x 269 px.

The reconstructed shell matches these dimensions. Sidebar state, width, theme, and
responsive preference are persisted.

The app-wide canvas islands are rendered by the shell on every non-canvas route:
new-tab, assets, Copilot, project management, save/export, map controls, asset management,
and the floating ChatPanel launcher. The canvas route supplies its own document-aware
versions of the same controls.

## Visual Baseline

`src/styles/original-ui.css` is the extracted production stylesheet. The reconstructed
components reuse its typography, color, spacing, scrollbar, font, and interaction rules.

`src/styles/tailwind.css` generates current utility classes for the reconstructed JSX,
including `dark:` and `light:` variants. Tailwind uses class-based dark mode and a custom
`light` variant scoped to `[data-theme="light"]`.

`src/styles/replica.css` contains only new rules:

- the reference 30px/1.35px canvas dot pattern and minimap textures
- node color tokens
- settings action styling
- mobile shell behavior
- overrides required to remove stale absolute positioning from the compiled stylesheet
- non-layout-consuming workspace scrolling

The canvas pattern matches the reference dark SVG equivalent: a `30x30` tile with
centered `r=1.35` dots filled by `rgba(39,39,42,.85)`. The body default uses the
reference Apple/system font stack; component-specific code and display fonts remain
explicit.

The empty minimap owns a dedicated semantic surface token rather than reusing
generic dark-card colors. Its reference `#060607` background, very low-contrast
texture, and `rgba(255,255,255,.08)` viewport outline are verified separately
from the 198x148 geometry. Populated maps use the reference canvas renderer from
the compiled bundle: 200x150 surface, 10px inset, 200px world padding, node-type
colors at 0.85 alpha, comment rectangles at 0.18 alpha before nodes, an even-odd
viewport mask that may extend beyond and be clipped by the canvas, and click-to-pan
world mapping. Groups are excluded because the
reference mini-map does not render them.
The dark sidebar likewise uses the reference `rgb(27,27,28)` surface.

The root theme is also owned here. `layout.tsx` starts in the reference
`theme-dark` state, `AppShell` synchronizes persisted dark/light changes to
`html`, and replica CSS defines the reference body/text colors plus the semantic
`uw-workspace-page` surface. Non-canvas pages use `#151517` in dark mode, while
the canvas keeps its own `#09090b` surface. Root `color-scheme` remains `normal`
to match the reference runtime.

`components/composer/rich-composer-editor.tsx` owns the reference
`contenteditable` DOM contract. It synchronizes controlled plain-text values
without replacing the browser selection on ordinary input, handles IME
composition, inserts pasted text without rich HTML, and submits with
Cmd/Ctrl+Enter. Home and ChatPanel use this editor through the same Composer
state API. A `node` variant owns the reference canvas Prompt Dock metrics
without duplicating a node-local textarea implementation.
Canvas nodes persist prompt references separately from plain prompt text, so
RichEditor chips survive controlled-value updates and reloads. A pure
`canvas-prompt-context.ts` resolver expands the referenced node or marker into
bounded execution context for every Run entry point.

`canvas-node-card.tsx` owns the shared node chrome contract rather than
letting each node type approximate it. Idle nodes keep the reference
`1px rgba(255,255,255,.1)` border only for text, Stage, timeline, route, and
filmboard nodes; image/video/audio inputs, generation nodes, and 3D use the
reference full-bleed borderless body. Selection follows the compiled reference's
blue/pink/violet/amber/cyan ring and `32px/10px` glow palette. Port activity is
tracked separately from body hover so finishing a connection on a port does not
open the node action dock. Resize controls, titles, and action docks follow the
same node-local hover lifecycle. `canvas-node-actions.ts` supports both
Lucide and copied reference bitmap/provider icons, so text split and Kling use
the exact reference assets while the rest of the action catalog remains typed
and shared by the Canvas and Settings surfaces. Empty text nodes disable split
instead of showing a clickable no-op.

The shared mention menu mirrors the reference large-catalog contract from the
compiled RichEditor. Canvas items are grouped under `全部节点`; the first ten
render, keyboard movement beyond the visible boundary or list scrolling within
32px of the end appends another ten, and the section header exposes
`(visible/total)`. Filtering matches label, chip label, description, node type,
explicit search text, and the reference image/text/marker/audio/video aliases.
An optional `search-input` mode owns the `搜索标题筛选...` field and its
Arrow/Enter/Escape behavior for catalogs that opt into that reference mode.

`canvas-mention-catalog.ts` owns mention projection instead of letting the node
card filter a global array. Global ChatPanel catalogs include every node and
marker. Node Prompt catalogs prioritize connected input nodes and include marker
contexts only for connected image slots plus the current image node's own markers.
Persisted prompt chips resolve through the global catalog, so chips remain
colored, locatable, and tokenizable even when their source is outside the
current slot scope.

Generated image/video/audio/3D Prompt Docks share a typed layout table in
`canvas-node-card.tsx`. Frame width, editor height, and footer placement are
declared once per node type, then consumed by the shared RichEditor and 44px
footer. Provider icons come from the copied reference asset set. Audio adds a
45px metadata header and persists/forwards title, style, Suno version, and
Single/Custom mode to custom Suno calls.
Model selection uses a reusable provider-grouped two-column picker backed by the
model catalog. Numeric/capability controls share a reusable persisted option
menu instead of mutating values through cyclic click handlers.
`generation-capabilities.ts` owns resolution/duration option derivation and
compatibility normalization, so model switching cannot preserve values the new
provider does not support.
RichEditor accepts an optional node overlay for prompt optimization. The
optimizer resolves settings/custom/Agent instructions and calls the configured
Chat model through the normal provider API.
The text Prompt footer keeps the reference Run content order, with the localized
`Run` label before the play, loading, or lock state icon. Model and Settings
controls retain the measured footer geometry.
Generated Docks persist `promptDock.width` and `promptDock.editorHeight`; drag
previews stay in component-local state and only the final geometry reaches
canvas document history.
Audio model selection reuses the shared provider/model picker. Suno capabilities
gate the metadata, version, mode, and custom request fields.
`audio-generation-capabilities.ts` maps provider identity to Suno, MiniMax,
Doubao, MiMo, separation, or generic control sets and normalizes unsupported
voice/quality/emotion values.
`three-d-generation-capabilities.ts` owns Seed3D/Hyper3d/Tripo control
capabilities. Tripo uses `/api/tripo` and the official v3 file/generation/task
protocol, so it cannot be sent through the incompatible generic ByteDance 3D
protocol.
`tripo-generation.ts` is the shared typed contract for Tripo settings, mode
resolution, request construction, and post-process input selection. The UI,
executor, and API route consume the same normalization instead of maintaining
separate control/request maps. `canvas-tripo-settings.tsx` matches the measured
420px generation/post-process popover and persists its full settings snapshot
on the node. `tripo-model-file.ts` selects the preferred model entry from ZIP
results and uses the shared `zip-archive.ts` reader, which also backs skill ZIP
installation.
RunningHUB separation uses `/api/runninghub/audio-separation` for binary media
upload, vocal/background extraction, v2 task querying, and result mapping.
The upload, bounded media decoding, CN/AI host normalization, JSON request, and
error normalization are shared through `runninghub-media.server.ts`.
`/api/video-enhance` reuses that transport for the reference generative/fast/
standard enhancement endpoints and `/openapi/v2/query` polling. The shared
`video-enhance-provider.ts` adapter selects RunningHUB, Volcengine MediaKit, or
KWJM by configured host, validates provider models and direct-URL requirements,
constructs reference endpoint/body contracts, and normalizes task/result shapes.
Canvas HD actions resolve direct model overrides first when the source is public,
otherwise use RunningHub upload with the active site/key. Both paths download the
completed result and persist it through the normal asset repository.
For UW enterprise `api.yukirito.com`, the same adapter switches to the RH Upscale
multipart transport: bounded MP4 bytes, duration rounded up to seconds, metadata
for quality tier/resolution/output FPS, and `/v1/videos/{id}` polling.
`canvas-media-separation.ts` owns provider execution and asset download.
`canvas-media-separation-node.ts` is the pure result-node model: it uses shared
node collision geometry, preserves source width, records parent/task/site
metadata, and lets CanvasPage persist the source-to-result edge with the same
document transaction. Audio-input and audio-gen action islands expose the
reference vocal/background submenu without changing the parent DOM shape of
ordinary node actions.

Canvas context and file attachments render as `contentEditable=false` reference
atoms inside the same editor instead of a separate chip row. The editor
reconciles atom IDs from `contextRefs`/`attachments`, preserves plain text around
them, handles hover and Backspace removal, and delegates removal/location back
to the existing Composer callbacks. No second context protocol is introduced.
Copy serializes atoms as bounded `[[kind:id|label]]` tokens. Paste resolves
known tokens back to atomic chips and degrades unknown references to readable
labels, avoiding raw node IDs in the visible prompt.
CanvasPage supplies the editor with an unreferenced node catalog. Typing `@`
opens a bounded, category-grouped mention picker; keyboard selection inserts the
chip and updates the same conversation `contextRefs` record used by chat context
assembly.
Image nodes persist normalized `CanvasImageMarker` rectangles created from the
marker-mode surface. Marker references use dedicated `data-marker-ref-node-id`
and `data-marker-ref-id` attributes, serialize as
`[[marker:nodeId:markerId|label]]`, and add `markerId` to conversation context so
the canvas prompt includes marker identity and normalized position.

Project files now support binary writes through both transports. Desktop hosts
receive `filesystem:write-base64` with path, MIME and base64 content; browser FSA
projects receive the original `Blob`. The project-files dialog can upload into
the current directory, and timeline exports materialize their finished MP4/WebM
into `Content/Exports` while retaining the IndexedDB asset used by Canvas nodes.
The same dialog reads non-text files through desktop `filesystem:read-base64` or
FSA `File` data URLs, previewing images/video/audio inline and exposing a download
action for other binary types.

## State and Persistence

The former `WorkspaceProvider` has been removed. State is divided into domain stores:

- `app-shell/shell-store.ts`: theme, sidebar layout, settings visibility, and toasts.
- `workspace/workspace-store.ts`: workspaces, projects, and the separate
  `selectedWorkspaceId` / `selectedProjectId` context slots. Version 3 migrates
  older project-in-workspace selections into the project slot so Composer and
  global Chat skill scoping no longer infer project identity from a workspace
  key.
- `chat/chat-store.ts`: conversations, messages, Agent mode, and model selection.
- `chat/home-chat-handoff-store.ts`: a versioned, atomically claimed Home-to-Canvas
  prompt handoff. It is intentionally separate from canvas documents and chat
  transcripts so navigation cannot duplicate a send or lose the submitted prompt.
- `settings/settings-store.ts`: application settings and model overrides.
- `skills`, `plugins`, and `automations`: feature-local collections and commands.
  Automations use an explicit versioned repository, a shared schedule parser, and a
  runtime that supports targeted immediate runs as well as due-plan polling.

Each persisted store owns a version key and migrates legacy keys explicitly through
`features/shared/legacy-migration.ts`. Components subscribe with domain selectors rather
than consuming a single application-wide state object.

Chat request selection lives in `features/chat/chat-service.ts`. All chat surfaces use the
same `useChatSender()` path and runtime resolution instead of constructing provider
requests independently.

Canvas Copilot conversations persist `ChatContextRef` entries. Users can add selected
canvas nodes as references, locate the source node, remove references, browse conversation
history, create, rename, and delete conversations. Referenced node prompts are assembled
into the request context before sending.

Canvas Agent exposes typed tools for creating text nodes, updating node fields, connecting
nodes, deleting nodes, selecting nodes, and running nodes. The chat service executes
multi-round OpenAI-compatible tool calls and returns tool results to the model. Write tools
are omitted in view-only access mode.
Group and comment tools use the same default geometry and node references as manual
Canvas commands; deleting a structure removes only the structure and never its member
nodes.
Comment creation keeps the structure dock active while preserving the reference default
outline. A separate highlighted-comment state applies the selected 2px outline only after
the title bar is engaged, so hover/action visibility and selection emphasis do not leak
into one another.

The shell owns an ephemeral `activeProjectId` separate from the persisted project
selection used by Home and the project picker. Canvas synchronizes the active project from
its route query; the sidebar resolves that ID through the workspace repository and renders
the connected project header and scoped conversation list. This preserves the opened
project context when navigating between Canvas and Home without conflating it with project
selection state.

`canvas-run-capabilities.ts` is the shared run gate for Canvas. It checks project
connection first, then Pro entitlement, then node Prompt/input readiness. API credentials
remain an execution concern rather than a Run-enablement concern because the reference
keeps local simulation available after Pro activation. Fixed-text nodes intentionally
bypass input generation after the project and Pro gates. The same result supplies
card/Dock disabled state and the
reference tooltip order (`请先创建或加载工程`, `请先激活 UW Pro`) while using an empty
title for configuration or Prompt blockers, matching the reference runtime.

Asset metadata and encoded files move to IndexedDB through
`features/assets/asset-repository.ts`. The asset store exposes hydration and mutation
commands to UI components. Asset mutations are serialized, hydration deduplicates
concurrent callers, and asset create/update/delete commands update visible state only
after IndexedDB commits. A failed write therefore preserves the last durable UI state and
surfaces an error to the shell instead of exposing a record that can disappear on reload.

Asset database version 2 adds a folder store beside the encoded asset store. Folder
creation, renames, recursive deletion, and drag-to-folder moves are executed inside
transactions that update descendant folder paths and contained asset paths together.
Renaming a folder rewrites its complete subtree; deleting a folder moves contained assets
to its parent rather than deleting their encoded files. The canvas and global asset
surfaces share breadcrumbs, folder tags, nested navigation, and persisted folder state.

Selected canvas nodes can be packed into a versioned `uw-workflow-v1` asset. The package
includes selected nodes, internal edges, fully contained groups, and comments. Import
remaps every node, edge, group, and comment ID and places the workflow as a new copy on
the canvas. Workflow assets use the same folder organization and IndexedDB persistence as
other asset kinds.

Canvas workspaces use a separate IndexedDB repository. Persistence is debounced during
editing, writes are serialized, page hide flushes pending state, and legacy local canvas
documents are migrated before the first editable render. Canvas writes no longer
synchronously serialize the full workspace on every pointer move.

Project folders use persistent File System Access directory handles stored by project ID.
Canvas and full-workspace saves write JSON files under the project `Workflow` directory,
with explicit read/write permission checks and a downloadable fallback.
Electron/Tauri hosts bypass the FSA handle requirement: the project repository resolves
the project path and uses typed host commands for read/write/list/delete. The same
Workflow and Backups layout is preserved, including backup pruning and text-file browsing.
Desktop writes use `filesystem:write-text-atomic` and
`filesystem:write-base64-atomic`, then read the same target through the normal typed read
command. Text content and binary base64 must match exactly before the save is considered
successful, so the UI cannot expose a partially written project file as durable.

Project cards are a projection of the local project record, not a destructive file
manager. Grid cards own a `16:10` cover surface and list cards use `64x48`; opening
navigates to the Canvas deep link. `从最近项目中移除` deletes only the persisted
project record and directory-handle binding, with explicit copy that the on-disk
directory is retained.

Project filtering keeps the reference search input placeholder and clear action,
and sorting uses a native select with recent-descending, recent-ascending, and
name modes. Empty copy distinguishes an empty project collection from a filtered
no-match result, while the footer reports the current visible count and reiterates
that recent removal does not delete local files.

Populated project grids use the reference two-column base and
`repeat(auto-fill, minmax(220px, 1fr))` medium breakpoint contract. This keeps card
widths bounded while allowing the desktop content width to produce the measured
five-column layout instead of a fixed three-column approximation.

The Projects parity boundary is reproducible through `npm run audit:projects`.
That command boots the live reference behind the documented connector/config shim,
seeds six equivalent recent projects, opens both Projects pages, captures 1440x900
screenshots, measures shared geometry, and invokes FFmpeg SSIM. The current baseline
is `0.999989`. It also verifies that global Canvas tool islands appear only on Home:
Canvas owns its own chrome, and library routes do not mount the Home overlay.

Opening a project folder uses a native host dialog when available and otherwise
requires the browser File System Access directory picker. If that browser API is
absent, the page reports the transport limitation explicitly and does not redirect
the user into the unrelated project-creation flow.

`use-project-directory-opener.ts` owns this flow for both Home and Projects. Native
hosts select and register the directory path; browser hosts retain the selected
FSA handle; successful Home opens navigate to the new project's Canvas route, while
cancellation or unsupported transports leave the user in place.

Directory identity is checked before adding a project. Desktop hosts compare
normalized root paths, while browser handles call `isSameEntry` against persisted
project-directory handles. Reopening the same root refreshes its recent timestamp
and returns the existing project identity rather than duplicating the record.

The New Project dialog can select a directory before committing the record. Desktop
hosts call the typed `filesystem:create-directory` contract for the idempotent root,
`Workflow`, `Workflow/Backups`, `Content`, and `Config` tree. Browser FSA handles
create the equivalent tree and are persisted by project ID before the project
record is exposed through the normal Home/Projects card surface.

The reference project cover contract is the root-level `cover.jpg`. Desktop hosts
read it through the typed `filesystem:read-base64` command. Browser FSA handles are
queried without requesting new permission during list rendering, so opening the
Projects page cannot unexpectedly prompt. A missing or unreadable cover keeps the
measured gradient placeholder.

The browser branch is regression-tested with an actual OPFS directory handle stored
by project ID, including a real root `cover.jpg`. This verifies structured-clone
persistence, permission query behavior, file reading, MIME inference, and card
rendering without substituting a fake handle object.

The same OPFS technique validates browser new-project creation. The picker returns
a real directory handle, `initializeProjectDirectoryHandle()` creates the complete
tree, and `storeProjectDirectoryHandle()` persists the structured-cloneable handle
before the project card appears.

`use-project-cover.ts` is shared by Home and Projects. Home sorts by `updatedAt`
before slicing the newest three records, matching the reference four-cell
`create + recent 3` layout while using the same cover loading and fallback logic
as the full Projects page.

Home submission creates a project-scoped conversation and queues a
`HomeChatHandoff` before navigating to `/canvas?project=...`. Canvas claims the
queued record once, opens the conversation's ChatPanel, and sends with the normal
canvas-aware request builder. A claimed record remains recoverable after reload:
Canvas restores it as a draft instead of sending twice. Slash commands such as
`/compact` bypass canvas-context wrapping so their exact command semantics remain
available from the Home workspace handoff.

Backups live under `Workflow/Backups` and use a timestamped `.bak` suffix. The backup panel
opens immediately into a loading state, then lists timestamp and byte size from the real
directory handle. Users can create a backup from the current file, restore a selected JSON
snapshot with contained assets, or delete a backup; automatic save backups are pruned to
`maxBackups`.
Desktop-host explicit backup deletion crosses the typed recycle-bin command instead of
calling permanent file deletion. Retention pruning remains a deliberate hard cleanup after
the configured backup count is exceeded.

Project-file browsing can also remove a selected user file after two-step confirmation.
Desktop hosts call `filesystem:move-to-trash`, while browser FSA transports remove the
entry directly because browsers expose no system-trash API. The UI reports transport
truth instead of claiming OS recycle behavior in the browser.
`createProjectDirectory()` validates every path segment, uses the native idempotent
directory command on desktop hosts, and creates the equivalent nested FSA path in
browser projects before refreshing the project-files dialog.

External asset libraries persist `FileSystemDirectoryHandle` values in the
`unlimited-works-asset-libraries` IndexedDB store. Settings can add a directory, scan it
recursively up to eight levels, import supported media up to the configured per-file
limit, and retain `libraryId/libraryPath` metadata for deduplication. Removing a library
removes its directory binding without deleting already imported user assets.
Desktop hosts store the selected absolute directory path instead of an FSA handle and use
the same library record/scanning pipeline through native directory-list and base64-read
commands. Browser and desktop sources therefore share the same file cap, supported
extensions, MIME inference, tags, deduplication, scan errors, and imported asset state.

The asset panel bulk mode holds separate selected asset-ID and folder-path sets and can
apply add/remove tag operations across both groups. Asset tags are written through the
encoded asset store; folder tags use the folder store, preserving transactional folder
metadata semantics.

`asset-download.ts` owns the shared asset save contract. It sanitizes filenames,
derives missing extensions from the data-URL MIME type and asset kind, and routes
desktop hosts through `dialog:select-path` plus `filesystem:write-base64`. Browser
hosts receive a real anchor download from the encoded asset. The generic asset card
and canvas multi-selection download action both call this layer, so future SaaS
storage adapters only need one save boundary.

Node uploads persist `AssetItem.sourceNodeId`. The asset card exposes
`聚焦资产节点`, which selects that node and calls the shared `focusIds` viewport
primitive. Keyboard focus now delegates to the same function, so asset focus and
favorite focus use identical zoom, centering, and persisted padding behavior.

Asset soft deletion persists `trashedAt` and `trashedFromFolder`; normal browsing excludes
trashed records, while the recycle-bin view exposes restore and permanent-delete actions.
Restoring clears the trash markers and reapplies the original virtual folder path.
Emptying the recycle bin permanently removes the encoded asset records. This is an
application recycle bin, not the operating system's native trash.

`trashRetentionDays` controls automatic recycle-bin cleanup. `0` means retain forever;
positive values purge only trashed assets whose `trashedAt` is older than the configured
window. `AssetTrashRuntime` waits for settings hydration, records the applied retention
value, and emits one summary toast when records are removed.

Folder covers persist `coverAssetId`, `coverRevision`, and `coverUpdatedAt` in the folder
store. Only an image currently contained by the folder can become its cover. Each
assignment increments the revision, and the folder card renders the encoded thumbnail in
place of the generic folder icon.

## Canvas

The canvas is a new DOM/SVG implementation with explicit module boundaries:

- `domain/canvas-document.ts`: node catalog and default documents.
- `geometry.ts`: snapping, alignment, and arrangement pure functions.
- `canvas-structure-geometry.ts`: reference group/comment bounds, structure
  colors, selection bounds, and legacy color normalization.
- `use-canvas-documents.ts`: documents, tabs, migration, and bounded history.
- `use-canvas-selection-commands.ts`: delete, clipboard, duplication, alignment, and
  selection expansion.
- `use-canvas-viewport-interactions.ts`: pan, zoom, marquee selection, focus, and wheel
  behavior.
- `use-canvas-node-interactions.ts`: node dragging, resizing, connections, and guides.
- `canvas-transient-store.ts`: per-node drag/resize geometry and alignment-guide frames
  outside persisted document state.
- Transient geometry has explicit render boundaries. `CanvasPage` has no transient-store
  subscription; `CanvasNodeFrame` owns only positioning and sizing, while the complex node
  card remains its child, and group/comment overlays subscribe only to their member nodes.
  Multi-selection controls compute their own transient bounds. Pointer movement therefore
  cannot rerender unrelated node cards or fixed application chrome.
- Drag geometry is committed through `translate3d` on the lightweight node frame and is
  coalesced to at most one store/React update per animation frame. The final pending frame
  is flushed before the persisted node position is committed. This avoids per-pointer-event
  paint invalidation while preserving snapping, guides, undo, and drag completion.
- Canvas-node layers must not use `backdrop-filter` or `blur()` compositing filters. In a
  scaled, transformed canvas Chromium can expand the filter's backdrop root across the
  viewport, briefly replacing the canvas with a node background. Node glass surfaces use
  opaque/near-opaque backgrounds, and each node frame establishes an isolated stacking
  context. The drag stability regression rejects blur/backdrop filters inside nodes.
- The 8000x8000 canvas world must remain unpromoted. A blanket `will-change: transform`
  creates an oversized compositor texture on high-DPR displays, which can surface as
  black tiles and nodes that intermittently disappear during drag repaints. The stability
  regression checks both pixel invariance and Chromium's layer tree while dragging.
- `use-canvas-keyboard.ts`: canvas keyboard command bindings.
- `canvas-repository.ts`: IndexedDB canvas workspace loading, validation, migration, and
  serialized writes.
- `canvas-node-executors.ts`: executor registry for text/image nodes and local simulation.
- `canvas-node-actions.ts`: reference-aligned professional action catalog per node type.
- `canvas-image-operations.ts`: image grid splitting and video-frame extraction.
- `canvas-reverse-prompt.ts`: structured Chinese/English/JSON reverse-prompt
  contract, instruction resolution, resilient JSON/fenced-text parsing, and the
  model request shared by single-node and grouped image workflows.
- `canvas-video-timeline.ts`: pure video-timeline EDL operations for contiguous
  normalization, source trimming, split/reorder/delete, overlap-aware transition
  geometry, visual fit/position/size/opacity/rotation/dual-mirror transforms,
  mirror/reverse/audio-detach/freeze flags, subtitles, playhead bounds,
  independent-track gap closing, legacy video-transform migration, workspace
  normalization, and fade sampling.
- `src/lib/video-timeline-audio.ts`: shared audio-processing normalization and
  FFmpeg filter derivation for per-clip three-band EQ, duck threshold conversion,
  and deterministic parameter ranges. The timeline inspector persists EQ and
  sidechain controls on each video/audio clip; the export route builds a separate
  sidechain bus from un-ducked audible clips and applies executable
  `sidechaincompress` chains only to enabled targets.
- `CanvasVideoTimeline.subtitlePresets` stores bounded custom style presets while
  five built-in presets remain derived constants. The timeline normalizer owns
  style clamping, preset identity/deduplication, built-in protection, and legacy
  defaults. The inspector applies a preset by committing style fields only, so
  subtitle text and time ranges cannot drift. Both built-in and saved styles use
  the same renderer/export model.
- `src/lib/video-timeline-transition.ts`: shared custom transition curve and
  direction normalization plus the deterministic pixel expression consumed by
  FFmpeg. The timeline stores curve/direction independently for in/out edges;
  the export route maps them to `xfade=transition=custom` with executable
  Bezier-approximated wipe progress.
- `canvas-video-shot-detection.ts`: sampled-frame RGB histogram detection,
  adaptive median/MAD boundary scoring, sensitivity/minimum-shot filtering, and
  EDL shot splitting shared by full and quick timeline entry points.
- `canvas-video-media.ts`: browser media duration probing and sequential timeline
  dimensions, styled Unicode subtitle PNG generation, and FFmpeg export request
  assembly.
- `src/app/api/timeline/export/route.ts`: bounded FFmpeg media pipeline for video
  concat/xfade composition, per-clip fit/crop/scale/pad/rotation/dual-mirror/
  position transforms, image/subtitle overlays, source/independent audio mixing,
  fades, delays, repeat-frame/optical-flow interpolation, CRF/bitrate encoding,
  output probing, and MP4/WebM delivery in an isolated temporary directory.
- `components/canvas-video-timeline-dialog.tsx`: persisted multi-track timeline
  editor with a real source preview, trim handles, clip split/reorder, subtitle
  authoring, transition controls, decoded audio waveforms, in-clip gain dragging,
  visual transform controls, reference clip context menus, floating tool rail,
  local undo/redo, magnetic snapping, zoom, multi-timeline tabs, area selection,
  and append/overwrite output settings.
- Stage background images are node-owned asset references with normalized fit,
  scale and offset. The Three.js renderer uses a transparent Stage clear layer,
  while a fixed CSS background sits behind the scene so camera and object
  transforms cannot accidentally move the image.
- Stage outliner duplication creates a distinct asset-backed scene object with a
  copied transform and X offset, rather than aliasing the source model. Deletion
  removes all object-owned transform, animation, bone, IK, and camera-constraint
  state in one document mutation and clears follow/look-at/rail references that
  would otherwise point at a removed object.
- `canvas-stage-mannequin.ts` owns the built-in character source, six-color palette,
  reference pose presets, default factory, and deep-clone rules. The Stage dialog
  only applies that domain state to Three.js and renders its controls, keeping
  character semantics out of the large scene component.
- Built-in characters use the packaged `Xbot.glb` rig normalized to 1.7m and are
  persisted as node-owned `stageMannequins`. Their transforms continue to use the
  common Stage transform record, so gizmos, object timelines, camera constraints,
  duplication and deletion use the same scene plumbing as imported 3D models.
- `canvas-stage-camera.ts` owns the 30mm sensor conversion, aspect and resolution
  presets, ratio labels, focal-length fallback, and bounded camera resolution
  normalization. Camera UI consumes that module instead of embedding optics rules
  in the Stage scene component.
- Stage cameras persist lens, output resolution, label styling, `bindToHeadOf`,
  and Main-camera identity. The render loop resolves a bound model's `Head` bone
  to drive first-person camera position/target while exposing binding telemetry.
- Gizmo spaces are persisted per camera/object in `stageGizmoSpaces`. React state,
  `TransformControls.setSpace`, the overlay toggle, `V`, and the `Space` mode cycle
  all read the same node-owned map.
- `canvas-stage-camera-hierarchy.ts` is a pure-data quaternion/basis implementation
  with no static Three.js import. It resolves ancestor camera transforms, localizes
  a world transform when reparing, reports outliner depth, and rejects cycles.
- The Stage camera dock can render a temporary `PerspectiveCamera` at the persisted
  output resolution, suppress editor helpers, capture PNG pixels, restore the
  viewport, and hand the exported image to the Canvas layer. Canvas uploads the
  image through the normal asset service and creates a connected image-input node.
- Main-camera picture-in-picture is a second canvas-backed WebGL renderer using the
  same scene and resolved Main-camera hierarchy. The render pass suppresses grid
  and transform helpers, preserves its drawing buffer for verification, and frees
  its context during Stage cleanup. `stageMainCameraPipVisible` persists pin state.
- `canvas-stage-object-hierarchy.ts` owns object transform composition, hierarchy
  depth, cycle validation, and world-to-local conversion without importing Three.js.
  Loaded Stage models attach to their persisted parent roots, while inspector and
  outliner mutations localize transforms before persistence.
- Deleting a parent object filters its transform/state and rewrites direct children
  to the scene root. Camera follow, look-at, rail look-at, and captured offsets use
  `getWorldPosition`, matching nested object behavior.
- `stageObjectNames` stores outliner-only instance names, so `F2` rename never mutates
  the shared global asset name. Visibility and isolate actions write through the same
  atomic Stage transform merge used by gizmos, preventing batched visibility changes
  from overwriting one another with stale document snapshots.
- Stage pose mode attaches TransformControls directly to a selected skeleton bone.
  Drag frames mark the bone dirty so the normal additive pose pass does not overwrite
  the user's rotation; drag completion subtracts the base rotation and persists the
  resulting bone-pose offsets.
- Video operations also extract evenly spaced timeline frames and grayscale frame
  derivatives for storyboard and downstream visual workflows.
- `use-canvas-structure-commands.ts`, `canvas-structure-overlays.tsx`, and
  `canvas-selection-island.tsx` implement persisted node groups, reference
  selection-bounds multi-selection actions, color/title controls, collapsed group
  cards, and node-linked comment boxes.
- Canvas keyboard workflows support node-card collapse, split-connection mode, a
  selection-aware workflow action menu, and asset selection/assignment.
- `components/canvas-node-action-dialog.tsx`: action-specific browser UI and explicit
  unsupported-runtime boundaries.
- `components/canvas-image-editor-dialog.tsx`: canvas-based image editing, marking,
  selection, undo, reset, and local outpaint expansion.
- `components/canvas-vision-action-dialog.tsx`: image reverse-prompt and video frame
  analysis through the configured multimodal model, with editable text-node output.
- `components/canvas-3d-preview-dialog.tsx`: Three.js GLB/GLTF scene loading, camera
  fitting, orbit controls, model preview, and the full-screen Stage editor with
  outliner, inspector, asset dock, status bar, grid control, thumbnail capture,
  and TransformControls.
- `use-canvas-node-runner.ts`: abortable execution queue with stale-result
  protection. It exposes per-node and batched abort controls so whole-group run
  can stop active provider requests and restore each node's prior status.
- `components/canvas-hud.tsx`: isolated FPS, selection, and viewport telemetry.
- `components/canvas-page.tsx`: composition of document state and UI surfaces.
- `components/canvas-node-card.tsx` and `canvas-panels.tsx`: focused visual surfaces.

Implemented behavior:

- 8000 x 8000 world plane
- pan and Ctrl/Meta + wheel zoom
- marquee selection
- node dragging
- transient drag frames with a single document commit on pointer up
- twelve node types
- input/output port connection flow
- selection-bounds multi-selection island with add-to-chat, group, and download-all
- node action island with model, fixed-text, settings, and Run
- minimap
- FPS, selection, and viewport HUD
- asset, Copilot, project, and save panels
- JSON project export and import
- multiple persisted canvas tabs with project association
- undo/redo with bounded per-document history
- copy, cut, paste, connected/unconnected duplication
- resize handles and node width/height settings
- focus, arrange, selection expansion, align, and equal-size commands
- outer-edge alignment plus horizontal/vertical distribution
- origin-node snapping with edge/center alignment guides while dragging
- color-coded node groups, inline rename, membership actions, group run, ungroup,
  collapsed group cards, and node-linked comment boxes
- full-screen Stage editor with scene outliner, inspector, asset dock, status bar,
  grid visibility, thumbnail capture, orbit controls, and transform gizmos
- persisted Stage cameras with parent relationships, FOV/aspect, active-camera
  restoration, current-view capture, and scene-view persistence
- Stage camera timeline persistence, keyframe sampling, timeline scrubbing, and
  playback controls in the bottom dock
- per-model Stage object transform timelines with independent keyframe tracks and
  shared timeline playback controls
- persisted Stage follow-camera constraints with render-loop model tracking,
  offset, damping, and look-at behavior
- damped look-at and polyline path camera rigs with speed, loop, target tracking,
  and live constraint telemetry
- Catmull-Rom Stage path sampling with tension and model-bounds collision avoidance
- hand-authored cubic Bezier Stage paths with per-point in/out handle persistence
- raycast Stage path collision resolution with configurable radius and bounds fallback
- per-model GLTF animation clip playback through Three.js AnimationMixer with
  persisted clip, speed, loop, and play state
- weighted primary/secondary GLTF clip blending with live action telemetry
- persisted conditional animation sequence steps with clip-end, first-loop, and
  elapsed-time triggers, play count, speed, fade-in, secondary blending, and
  sequence-loop playback telemetry
- additive GLTF bone-pose offsets with rest-pose capture and post-mixer application
- basic persisted CCD IK constraints with pre-solve restoration and error telemetry
- pole-plane IK correction, per-axis joint limits, and locked IK targets
- fixed-height IK foot-plant targets with active-constraint telemetry
- persisted IK self-collision avoidance with configurable radius/iterations,
  closest-point segment tests, bounded away-rotation correction, and residual/
  correction telemetry
- Stage click/outliner/box multi-selection with a shared-pivot TransformControls
  attachment and per-model XYZ transform persistence
- Stage outliner duplicate/delete with copy-safe asset IDs, object-owned state
  cleanup, and camera/rail reference invalidation
- built-in Stage characters with the reference Xbot rig, named/custom colors,
  built-in and custom pose presets, and persisted rename/delete lifecycle
- persisted Stage camera optics, aspect/resolution presets, Main camera,
  first-person head binding, display labels, and per-object world/local gizmo space
- parented Stage camera world transforms, cycle rejection, outliner depth, and
  preset-camera image export into connected Canvas nodes
- live persisted Main-camera picture-in-picture with pixel-level regression
- persisted Stage object parent hierarchies with outliner drag/drop, transform
  localization, cycle checks, duplication, reopen restoration, and delete cleanup
- per-instance Stage object names, F2 rename, visibility, isolate-selected, show-all,
  and atomic batched transform persistence
- Stage skeleton pose mode with direct bone TransformControls and persisted offsets
- persisted translation/rotation/scale snapping applied through native
  TransformControls snap setters, with range normalization and Stage telemetry
- Stage renderer capped at 30 FPS with telemetry dataset writes throttled to 10 Hz
- Stage cleanup traverses and disposes geometries, materials, textures, animation
  mixers, controls, and the WebGL context before the portal is removed
- Stage reopen auto-selects a model unless an existing camera is intentionally selected
- drag surface covers the title and all non-interactive areas of a node card
- interactive controls, ports, and resize handles opt out with `data-node-no-drag`

Verified canvas geometry at 1512 x 828:

- canvas root: `168,32,1344,796`
- top tab island: `180,40,188,42`
- left tool island: asset button at `199,328`
- HUD: `1383,48,113,66`
- minimap control: `191,784`
- ChatPanel launcher: `1444,760,44,44`
- default input node: `420 x 280`, content inset `16px`

The implementation intentionally does not execute bundled production modules. The node
document schema is typed and persisted, and each visual feature has source-level ownership.

## Settings

The reconstructed settings dialog implements all evidence-backed sections:

- 通用
- UW Harness
- 资产库
- API 配置
- 代理设置
- 性能
- 日志
- UW Pro
- 关于

The General section is a small tab container over separately owned modules for 界面, 画布,
快捷键, 提示词, 生成, and 技能. Model and workflow data are read from the extracted
default config.

Canvas General settings persist the reference sizing contract:

- `defaultNodeSizeMode`, `defaultNodeWidth`, and `defaultNodeHeight` control ordinary
  node creation. Specialized filmboards, storyboards, and named routes keep their
  own dimensions.
- The custom width range is `225-840`; height preserves the reference `420:280`
  aspect ratio and rounds to the five-pixel step.
- `focusPadding` stores a `0.25-1` fraction and drives selected/automatic fit
  zoom. Hydration converts legacy percentage values such as `100` into `1`.
- Zoom sensitivity and island button count expose the reference `0.1-2` and `5-15`
  ranges.

Generation settings consume the live catalog after discovered/custom models are
merged. The text, image, and video selectors filter by model type, group by resolved
vendor, and expose search without storing a parallel model cache.

`promptModes` stores one mode for each image, video, audio, text, storyboard polish,
and storyboard addition target. Hydration migrates the older single `promptMode`
value across all targets. New image/video nodes resolve their initial model from the
configured defaults; Agent-created text nodes use the configured subagent model.

Prompt optimization now stores a shared Chat model ID plus per-target
`{mode, customPrompt, agentId}` configuration. Default templates are read-only,
custom prompts are editable, and Agent mode resolves persisted Prompt Agent presets.
The prompts domain owns those presets and exposes create/edit/delete operations.

Reference-image auto-description stores a separate Chat model ID. Reverse-prompt
configuration stores its own model, mode, custom template, and Agent ID. The Canvas
vision dialog resolves the configured model through the normal chat channel and
combines the selected default/custom template with the persisted lighting instruction.

## Automation Runtime

`features/automations/automation-schedule.ts` owns the pure scheduling contract:

- A discriminated `schedule` union for `after`, `every`, `daily`, `weekly`, and `cron`.
- Bounded time/cron parsing, next-run calculation, due checks, reference labels, and
  active/ended/inactive/error status.
- Migration from the previous scalar `type + expression` model.

`automations-store.ts` persists plans through version 3 of
`uw-next-automations-domain`, migrates the prior scalar collection, and can hydrate
the reference `uw.plugin.uw.schedule.items.v1` plans. Persisted due `nextAt` values
are preserved during hydration so an offline interval is not silently skipped.
`automation-runtime.tsx` checks due plans every 15 seconds, on visibility recovery,
and on the page's full explicit check. It does not provide non-reference per-row
run/edit/pause controls.

Successful runs persist result text, timestamps, and run count. Failures persist the
error and last result. The reference-shaped page supports creating and deleting plans,
displaying schedule/next/last/prompt summaries, and restoring the list after reload.
The built-in Automation plugin owns `enabled` and `maxItems`; those values migrate
from the reference settings collection and drive the page checkbox, runtime gate,
desktop reconciliation, and retention limit.

This runtime intentionally executes only while the application is open in a browser.
`AutomationDesktopRuntime` detects Electron/Tauri background capability, registers plans
through the typed host contract, persists the returned task ID/signature, and skips
duplicate browser polling. A changed schedule cancels and replaces the host task;
disabling the plugin clears host identity; re-enabling reschedules; deletion performs a
host cancel before local removal.
Native process wakeups and execution remain the host's responsibility.

## Model Catalog Runtime

`features/models/model-catalog-store.ts` merges the extracted built-in catalog with
models discovered from configured API channels. Discovered entries persist in the
versioned `uw-next-model-catalog-domain` store and carry their channel identity,
origin endpoint, and source.

`features/models/model-catalog-service.ts` calls the local `/api/models` route. The
route normalizes OpenAI-compatible `GET /v1/models` responses, validates HTTP(S)
endpoints, caps duplicate-free results, and keeps provider credentials server-side.
The API settings page exposes channel-level synchronization, source labels, and
invalidates cached entries when a channel Base URL changes.

Composer and chat runtime derive their provider/model lists from
`useChatModelCatalog()`. A discovered model resolves its Base URL and key from the
owning API channel instead of assuming the global standard endpoint. Settings
hydration normalizes legacy `globalBaseUrl/globalApiKey` values with
`apiChannels.standard`, preventing the settings UI and runtime from reading
different endpoints after older persisted data is restored.

## API Settings And History Purity

`ApiChannelConfig` keeps the legacy derived `apiKey` while persisting tagged
`keys` and `activeKeyId`. Hydration migrates old single-key values into a
deterministic `Key 1` entry. `api-channel-config.ts` owns key normalization,
active replacement, add, activation, and removal so UI components do not infer
key identity independently.

Custom Base URL presets persist in settings and merge with bundled presets. The
Standard API layout follows the compiled reference rather than a generic settings
card: contiguous 28px channel tabs, a 40px tagged-key row, an inline Globe URL
field, a 220px preset selector, three-column Cloudinary fields, and measured
list-header tools. A viewport regression fixes those coordinates.

Three setting-layer details now come from the reference rather than local
approximations: the `.VOzbGW_navTitle` inherits its 16px/500 white style, the
Base URL preset trigger contains only the selected/placeholder label and
disclosure chevron, and model rows are 58px border-box in their idle state while
remaining auto-height when the editor is open. Model drag handles use the
reference zinc-500 color, and the authenticated API settings audit now reaches
`0.991871`.

The authenticated Standard API state is reproducible through
`npm run audit:api-settings`. Without a matching Base URL preset, the reference
shows one full-width key input and a prompt to add a custom preset; tagged
multi-key editing activates after preset binding. Provider grouping follows the
compiled include rules, and rows use provider icons, a 58px total height, explicit
provider labels, and reference status geometry. `settingsHidden` keeps models such
as Veo 3.1 Lite available to generation workflows while omitting them from the
reference API settings list.

Discovered and copied model configurations persist separately in
`uw-next-model-catalog-domain`. API rows resolve per-model overrides without
mutating bundled catalog data, and support list/type/provider grouping,
per-model ping/copy/edit, copied-model deletion, and catalog synchronization.

Cloudinary testing posts credentials to `/api/diagnostics`. The server performs a
Basic-authenticated Admin API request and returns only status, latency, and a
summary error; credentials are not echoed into runtime logs.

Cloudinary runtime media is handled separately by `/api/media/cloudinary`.
`cloudinary-media.server.ts` owns credential validation, timestamp SHA-1 signing,
resource-type selection, media size/kind checks, multipart construction, and
response normalization. `media-source.server.ts` is the shared bounded reader for
Data URLs and remote HTTP(S) media, including redirect-target validation.

Model overrides persist a media upload policy. `media-upload.ts` resolves
`auto`, `base64`, and `cloudinary` consistently for Canvas image and video
generation. Public-URL-only provider hosts fail explicitly when neither a remote
URL nor complete Cloudinary configuration is available; providers that accept
inline Data URLs keep their native transport. Image-edit requests also read
remote references through the same media-source boundary.

## Video Provider Contracts

`generation-provider.ts` is the pure contract boundary for provider selection,
create/status URLs, request bodies, task-ID extraction, status normalization,
errors, and output URLs. It identifies ByteDance, APIMart-compatible hosts,
generic v2 gateways, MiniMax direct APIs, KWJM model families, and RunningHUB
CN/AI hosts.

The Canvas video executor resolves the provider before starting a task and stores
that identity in the generation ledger. Task recovery passes provider, kind,
model, base URL, and provider task ID back through the same contract, so model
shape and POST-vs-GET status semantics are not inferred a second time in UI code.

RunningHUB media references use `/api/media/runninghub`, which delegates to the
shared bounded upload transport. Cloudinary remains the public-URL alternative
for providers that cannot consume inline media.

RunningHUB Seedance 2.5 has a dedicated token-model contract:

```text
/openapi/v2/bytedance/seedance-2.5-token/{text-to-video|image-to-video|multimodal-video}
```

The provider body owns `generateAudio`, `returnLastFrame`, `bitrateMode`, `seed`,
`outputFormat`, `webSearch`, real-person conversion slots, ratio, resolution,
duration, and `imageUrls`/`videoUrls`/`audioUrls`. The Canvas executor uploads all
three reference asset groups through the existing RunningHUB or Cloudinary
transport before submission. Result extraction prefers video URLs over generated
last-frame images.

`generation.videoAdvanced` is the shared Canvas persistence shape for
model-specific controls. The video dock renders it only for supported models, so
default model geometry is unchanged. Seedance 2.5 consumes the fields directly;
MiniMax H3 uses `framesMode` to select `image-to-video` when 1-2 images are present
without video/audio references, otherwise it uses `multimodal-to-video`.

Connected reference assets remain derived from canvas edges and the upstream asset
store. The advanced panel does not duplicate reference media into node settings.
Slots expose preview, source-node focus, source replacement through the normal
asset ingestion path, and edge removal through canvas history. Node roots expose
`data-canvas-node-selected` so selection behavior can be verified without relying
on visual class names.

Reference ordering persists as `generation.videoAdvanced.referenceOrder`. Drag
operations store stable asset IDs, not array positions. The dock groups slots by
media kind while preserving the global order, labels the first two images as
`首帧`/`尾帧` in frame mode, and the executor applies the same order before
provider-specific image/video/audio upload.

The reference-mode selector remains in the video Dock, where users compare mode,
duration, ratio, and resolution together. Seedance 2.5 uses its explicit
`seedanceFramesMode`; MiniMax H3 stores the equivalent choice in
`videoAdvanced.framesMode`. Low-frequency output controls remain in the advanced
popover so the inline Dock does not overflow its stable 620px layout.

Reference groups render their active model limit beside the heading. In frame mode
the image limit becomes two, the first two image cards use taller frame styling,
and missing positions use explicit dashed `首帧`/`尾帧` placeholders. Multimodal
Seedance limits remain 30 images, 10 videos, and 10 audio references; H3 uses
9/3/3.

Provider adapters share the same advanced settings payload. RunningHUB consumes it
directly, while APIMart and unified v2 map it to snake_case
`generate_audio`, `return_last_frame`, `output_format`, and `seed`.

`buildGenerationCancelRequest()` owns remote cancellation contracts. ByteDance uses
`DELETE /api/v3/contents/generations/tasks/{id}`; unsupported providers return
`null`, and `/api/generation/task` surfaces `501` rather than fabricating success.
The client task runner invokes remote cancellation after an aborted polling loop,
while still preserving local abort behavior if remote cancellation fails.

`generationProviderCapabilities()` exposes cancellation support and media limits to
UI code. The task panel renders the cancel action only for capable providers and
requires a second confirmation before issuing the request. Local task status is
updated only after the remote deletion succeeds.

Sora, Veo, and Kling consume the same `generation.videoAdvanced` store. Sora maps
`soraHd` to `hd`; Veo uses mutually exclusive first/last-frame or multi-reference
image fields; APIMart Kling maps `klingMode` to `mode`. A shared parameter filter
removes internal orchestration keys before outbound Provider JSON is constructed.
Kling maps bounded `negativePrompt` to `negative_prompt` and normalized
`klingCfgScale` to `cfg_scale`; APIMart uses `audio`, while the unified gateway
uses `sound`. `lib/kling-video.ts` owns prompt/element normalization and duration
validation shared by the UI-facing contract and server request builder.

Kling 3.0/Omni authoring now persists `multiShotEnabled`, `shotType`,
`multiPrompt` (six-entry bound), `elementList` (three-entry bound), and
`keepOriginalSound`. APIMart sends the reference `multi_shot`, `shot_type`,
`multi_prompt`, `element_list`, and `video_list` fields, requiring custom segment
durations to total the selected duration. RunningHUB O3 uses
`kling-video-o3-{std|pro|4k}/{text-to-video|image-to-video|reference-to-video}`
and camelCase `multiShot`, `shotType`, `multiPrompt`, `elementList`, `imageUrls`,
`videoUrl`, and `keepOriginalSound` fields.

RunningHUB Kling 2.6 adds a separate motion-transfer contract. The UI exposes
`motionTransferMode`, `motionTransferOrientation`, and `keepOriginalSound` only
for the RunningHUB PRO channel. `video-reference-capabilities.ts` enforces one
image, one video, and no audio, so the slot renderer and executor use the same
limit source. The provider submits the verified AI App `nodeInfoList` payload to
`/openapi/v2/run/ai-app/2051369386610573314`; ordinary Kling 2.6 Pro requests
continue through `/openapi/v2/kling-v2.6-pro/{text-to-video|image-to-video}`.

The motion-transfer footer reserves space for its three added controls at the
default Dock width. If the user intentionally narrows the persisted Dock below
the content width, the video footer switches to safe multi-row layout. This keeps
the GEN action outside the control flow instead of relying on source-order paint
or pointer-event overrides.

Kling O3 4K uses the same conditional authoring rule as the reference Dock.
`klingReferenceMode` and `keepOriginalSound` render only for an O3 model at 4K.
The multi-reference toggle participates in the shared capability matrix, changing
O3 4K from two image-only inputs to seven images plus one video. The executor then
selects RunningHUB `reference-to-video` and sends `keepOriginalSound` on the
reference-video body. Switching to STD/PRO hides the controls without deleting
their persisted values.

When O3 4K multi-reference is active, the Dock renders a dedicated two-column
reference zone instead of the normal grouped list. The left column is
`参考视频` with a one-item cap; the right column is `多角度参考图` with a seven-item
cap. Both use the source-measured `grid-cols-2`, `gap-3`, `space-y-1.5`, 48px
dashed empty state, 9px tracked heading, and 10px icon contract. The extracted
`CanvasVideoReferenceThumbnail` component owns the fixed thumbnail, badge,
remove, replace, focus, and drag behavior for both layouts.

The populated O3 4K zone uses the same asset IDs and persisted `referenceOrder`
as the normal grouped list. Drag and drop remains local to the rendered column
but updates the shared ordered ID list consumed by the executor. Removing one
image only decreases the image count and leaves the video slot intact; removing
the last media in a column re-renders the reference dashed slot.

The O3 4K zone is mounted in the Prompt Dock body through
`CanvasKlingO34KReferenceZones`; the advanced settings menu owns only the mode
toggles. This preserves the reference order of dual-column references, a
`主提示词` heading, the main editor, and the fixed footer without duplicating media
rendering inside the popover.

`CanvasKlingO3PromptDetails` owns the remaining O3 prompt editors in the Dock
body. It renders a negative-prompt rich editor, source-shaped multi-shot cards
with duration/delete controls, and element-reference cards. These controls write
back to `videoAdvanced.negativePrompt`, `multiPrompt`, and `elementList`; the
advanced menu keeps only state toggles and strategy so prompt editing is not split
across two surfaces.

The details surface uses `flex flex-col gap-3`; the negative prompt group uses a
6px text/editor gap. Multi-prompt and element cards use `rounded-lg`, 10px
padding, and an 8px internal vertical rhythm. Both rich editors receive the main
node editor height so Dock resizing remains coherent. Footer icon controls own
the add-segment and add-object actions; the prompt body renders only existing
cards, matching the reference split between persistent content and toolbar action.

For O3, resolution is not a separate footer menu; the Kling STD/PRO/4K setting is
the quality authority. The runtime footer order is model, duration, ratio, Kling
settings, optional add-segment, add-object, and generate. The add-segment control
is mounted only while `multiShotEnabled` is true, while add-object remains
available to O3 prompt workflows.

O3 channel eligibility is derived from the same Effective Base URL used by the
executor: model override URL, model URL, then global settings base. Passing that
through `resolveGenerationProvider()` ensures Comfly O3 does not show
RunningHUB-only 4K/reference authoring controls. Switching the persisted channel
and reloading promotes the same node to the full O3 surface without changing its
document identity.

The non-RunningHUB O3 branch has its own `KlingGenericSettingsContent` surface
rather than reusing the general advanced-parameter layout. It matches the live
reference `w-72`, `p-3` panel with negative prompt, CFG Scale, and sound controls.
The displayed negative-prompt fallback, 0.05 CFG increment, and default-off sound
state are source-observed values; no additional provider-warning copy is rendered.

Veo Provider routing is owned by `lib/veo-video.ts`. RunningHUB selects endpoints
from the reference `rhart-video-v3.1-*` table rather than treating Veo as a
generic gateway model. Lite always uses the official Lite slug; Fast/Pro use the
official suffix only on official channels; Pro image/video reference requests use
the Pro-official reference slug. Standard-channel Pro image requests preserve the
reference start/end precedence even when only one frame is connected.

Veo Lite text/image/start-end bodies use camelCase `negativePrompt`, numeric
`seed`, `imageUrl`, and `firstImageUrl`/`lastImageUrl`. Non-Lite reference mode
uses `imageUrls`, forces `negativePrompt` and `seed` to null, and disables native
audio; non-Lite frame/image/text mode uses the reference image URLs and eight-second
duration. The provider adapter enforces at most three reference images and two
image-mode frames, and rejects Lite multi-reference before network execution.

MiniMax H3 uses `lib/h3-video.ts` for modality resolution, output resolution,
ratio normalization, and validation. H3 output is restricted to `768P` or `2K`;
generic provider clients that still hold a legacy `1080P` value are normalized to
`2K`. Durations must be integer seconds from 5 through 15. Frame mode accepts one
or two images and no video/audio; multimodal mode is bounded to 9 images, 3
videos, and 3 audio references.

`generation-provider.ts` emits three provider-specific H3 contracts. APIMart uses
`first_frame_image`/`last_frame_image` in frame mode and `image_urls`,
`video_urls`, and `audio_urls` in multimodal mode. RunningHUB selects
`minimax/hailuo-h3/{mode}` and keeps its camelCase body. The unified gateway uses
`POST /v1/videos`, `seconds`, `resolution: "2k"`, and repeated `imageUrls`,
`videoUrls`, and `audioUrls` form fields. `GenerationProviderHttpRequest` now
declares JSON versus multipart encoding so the API route constructs `FormData`
at the transport seam rather than encoding transport details in Provider bodies.
Unified H3 status recovery uses `/v1/videos/{id}`, and output extraction accepts
`resultUrl`.

`mediaKindMatchesMimeType()` uses explicit image/video/audio allowlists. Generic
`application/octet-stream` responses can fall back to the source URL extension,
which keeps real provider downloads usable without admitting arbitrary media types.
`mediaAssetValidation()` adds the same client-facing checks plus 20MB image and
100MB video/audio limits; reference slots render a container-level warning from this shared
contract.

Video reference thumbnails use the compact reference-slot geometry rather than
node-card geometry: 48x48 pixels, `rounded-md`, 6px inter-item gaps, a 12px
one-based index, and a 16px destructive control. Thumbnail clicks focus the
upstream source node, and the entire thumbnail is draggable for order changes.
MIME failures aggregate above the row as an amber `N 条提示` indicator with the
full messages in its tooltip.

`video-reference-capabilities.ts` is the shared model/media matrix used by both
the Canvas dock and executor. It derives image/video/audio ceilings from the
selected model, frame/reference mode, and Kling tier. The executor validates all
connected reference assets before media upload and slices accepted sources using
the same capabilities, so a UI limit and an outbound Provider array cannot drift.
Unsupported connected kinds are surfaced as model capability warnings in the Dock
instead of silently disappearing or failing only after submission.

## RunningHUB Workflow Settings

`features/workflows/workflow-app-store.ts` persists workflow applications,
categories, and independent CN/international RunningHUB credentials in the
versioned `uw-next-workflow-app-domain` store. Legacy `workflowApiKeys.RunningHUB`
values migrate into the CN site's first colored key entry.

The RunningHUB settings page derives the current site's active key and base URL
from this store. Site switching does not copy credentials between sites. Each key
has a stable ID, label, key value, and color; add/remove/activate operations are
explicit store updates.

Application rows are grouped by category in first-appearance order, matching the
reference ordering. Persisted apps may be reordered within the provider, edited
through a parameter editor, removed, or replaced by the bundled defaults.

`/api/workflow-apps/sync` extracts an application ID without trusting arbitrary
request hosts, derives the RunningHUB CN/AI base URL from the selected site, then
tries the documented demo endpoint and task-input fallbacks. It normalizes the
returned node schema into application parameters and returns a stable app object.
The API key remains in the request/Runtime Log boundary and is not rendered into
settings diagnostics.

## ByteDance Credentials And Assets

`features/settings/byte-dance-settings-store.ts` persists Volcengine credential
and asset configuration in the versioned `uw-next-byte-dance-domain` store.
Access Key and API Key modes retain separate ID/secret values, while project name
and default asset group survive reload.

`/api/byte-dance` is the credential boundary:

- Access Key requests implement the Volcengine V4 HMAC-SHA256 canonical request,
  signed headers, credential scope, and signature.
- API Key mode uses the supplied secret as a Bearer credential.
- Credential testing calls the Visual `CVProcess` boundary; Ark project requests
  call `ListAssetGroups` and `CreateAssetGroup` with fixed service, region, and
  version values.
- Asset responses are normalized into stable IDs and names before reaching the UI.
- Jimeng detection runs only `which jimeng` and optional `jimeng --version` with a
  short timeout. It does not execute the installation command or arbitrary input.

Credentials are not echoed into returned diagnostics. Remote Volcengine requests
require a user-supplied credential; without one, validation returns an explicit
error before any network request.

## Pro Entitlement And ComfyUI

`features/settings/pro-entitlement-store.ts` persists a local research entitlement
under `uw-next-pro-entitlement-domain`. Activation requires a non-empty local code
and stores the activation time plus a local device identifier. This is explicitly a
local research path, not a fabricated remote license response.

The API settings tab derives its ComfyUI label from this store. Inactive state keeps
the reference locked card and link to UW Pro; active state renders the full manager.

`/api/comfyui` owns the server boundary:

- `status` reads `/system_stats`, exposing version/device/VRAM without browser CORS
  assumptions.
- `list-workflows` reads `/userdata?dir=workflows` and returns only JSON workflows.
- `sync-workflow` combines workflow JSON with `/object_info`, normalizes widget and
  input specs into application parameters, and infers image/video/audio output.

Imported ComfyUI applications persist in the shared workflow-app store. The settings
surface supports polling, import, sync, edit, delete, reorder, and default restore.
Actual ComfyUI execution requires the user's reachable server; no local fallback is
presented as a real ComfyUI run.

Production verification found a live local ComfyUI `0.35.0` MPS server and a
successful `system_stats` response. The server's `userdata?dir=workflows` currently
contains no JSON workflows, so the import picker correctly renders its empty state.

Canvas history has a strict mutation boundary:

- History arrays are changed before `setCanvasWorkspace`, never inside a React
  state updater. Strict Mode may invoke updater functions twice for purity
  checks, so updater-side history mutation previously consumed two undo states.
- Drag and resize record a transformed snapshot using interaction-start geometry,
  then commit the final document without a second history record.
- Transient drag/resize geometry resets whenever the committed document identity
  changes, including undo and redo.
- `AppShell` exposes `data-app-hydrated`, and Playwright waits for it before
  clicking controls after navigation or reload.

## Chat Session Runtime

`features/chat/chat-context.ts` owns context token estimation and compaction. The
estimator follows the reference weighting direction by charging CJK characters more
heavily than Latin characters and applying an image cost. Compaction preserves the
system prompt, reuses an existing summary, retains the most recent four user turns, and
builds a deterministic `[上下文摘要]` checkpoint for older messages.

`Conversation.contextCheckpoint` persists the summary, boundary message ID, compacted
message count, and before/after token estimates. Later requests rebuild context from that
boundary instead of sending the shadowed history again. `/compact` is registered as a
built-in slash command and exposes manual compaction without calling a provider.

`useChatStore` also persists a bounded run ledger. `useChatSender()` marks provider calls
running and terminal success/failure. On a native desktop transport, no-tool Chat
requests are passed to `chat:start-job`; the resulting `nativeJobId` is persisted on the
run, `chat:get-job` is polled to completion, and `chat:cancel-job` backs the normal stop
control. `ChatRuntime` resumes persisted native jobs after reload without marking them
interrupted or allowing the live sender and recovery poller to consume the same run.
The host Chat event bridge (`chat:append-events`, `chat:list-events`,
`chat:clear-events`) hydrates host-owned trajectory history per conversation and mirrors
local events in batches of at most 200. Event IDs are the merge key, making duplicate
delivery harmless while keeping message, run, model-response, and tool history outside
component memory.
Hosts that advertise `supportsTools` also receive the Canvas Agent tool definitions.
`desktop-chat-job-driver.ts` owns one polling and tool-callback loop shared by the live
sender and reload recovery. `chat-tool-executor-registry.ts` binds the active Canvas
conversation to its real executor, while `chat:submit-job-tool-results` returns bounded
results to the host. Tool results are persisted on `ChatRun` before submission, so a
transient handoff failure can retry the same result without replaying a non-idempotent
Canvas operation. Hosts without tool support continue through the in-app provider/tool
loop.

`desktop-canvas-tool-executor.ts` resolves the executor used by reload recovery. A
registered Canvas executor always wins while the Canvas route is open. On other routes,
hosts advertising `nativeCanvasTools` can execute the pending `ChatToolCall` through
`canvas:execute-tool`; the request carries the conversation and project identifiers,
and the response is bounded and normalized before it enters the result cache. Canvas-route
startup is explicitly held until the local executor registers, preventing the host path
from racing the live browser document.

Hosts can additionally advertise `nativeCanvasDocuments`. `canvas-repository.ts` then
uses `canvas:load-workspace` and revisioned `canvas:save-workspace` instead of IndexedDB,
while still validating every document/node/edge through the existing repository schema.
The executable `scripts/desktop-host-command-runner.mjs` contract stores the workspace
as an atomic `uw-canvas-workspace.v1` file and applies the same project-scoped node,
edge, group, comment, summary, and selection mutations used by `canvas:execute-tool`.
This closes the closed-tab document mutation boundary without pretending that provider
generation is available: `run_node` fails explicitly until the packaged host connects it
to its real provider runtime.

`scripts/desktop-host-server.mjs` exposes the same dispatcher as a persistent
`uw-desktop-host.ndjson.v1` process for an Electron/Tauri preload or main process.
Requests carry caller-owned IDs and responses preserve correlation even when commands
run concurrently. Request and response lines are bounded to 64 MiB, malformed/unknown
commands return structured errors without terminating the host, and the atomic Canvas
workspace remains loaded across calls. `--contract` reports the exact implemented
command set so packaging and diagnostics do not infer unsupported capabilities from the
browser bridge type.

The same process implements the portable native file commands required by the desktop
bridge: bounded text/base64 reads and writes, atomic temp-file/rename commits, directory
creation and sorted listing, regular-file deletion, and real FFmpeg/FFprobe version
probes. Host paths must be absolute and NUL-free. This covers project JSON, binary media,
and media-tool discovery without depending on a browser FSA handle.

## Electron Window Host

`desktop/main.mjs` is the runnable Electron entry selected by `package.json.main` and
`npm run desktop:app`. It owns a 1512x828 frameless `BrowserWindow`, a persistent
`DesktopHostClient`, and optionally the production `next start` child process. If
`UW_NEXT_URL` is already reachable the host reuses it; otherwise it starts the built Next
runtime on that URL unless `UW_NEXT_AUTO_START=false`.

`desktop/electron-preload.cjs` uses `contextBridge` from a sandboxed, context-isolated
preload. It exposes only command invocation, window controls, app info, and the frozen
capability map already consumed by `src/platform/desktop-bridge.ts`. The current Electron
host still advertises background automation jobs, native terminal ownership, and Blender
LiveLink as unavailable until those implementations exist. Native Chat jobs are available
through `desktop/chat-jobs.mjs`, provider catalogs route through the local model protocol
adapter, and native memory telemetry is served from `app.getAppMetrics()`.

The Electron main process owns system UI bridges that the portable Node host cannot:
native file/directory dialogs, native notifications, shell open-path, OS trash, titlebar
theme, and window minimize/maximize/close. Every renderer-host command is origin checked
against `UW_NEXT_URL`, and the host process is terminated with the application.

Playwright launches the real Electron entry twice. The first run reuses the production
server and verifies preload capabilities, titlebar controls, host IPC, and native project
file round-trips. The second reserves an unused port, allows the Electron host to start
Next itself, verifies Home hydration, and confirms clean runtime shutdown.

`DesktopChatJobManager` keeps up to 100 in-process jobs with bounded message/tool data.
Each job calls the local `/api/chat` adapter and records provider content, usage, response
IDs, and pending tool calls. Tool results are appended as canonical assistant/tool
messages before the next round, capped at 12 rounds. Cancellation aborts the active local
fetch and settles the job as `cancelled`. Jobs survive renderer reloads because they live
in the Electron main process rather than the page.

A third Playwright launch starts a local OpenAI-compatible Provider, runs a tool-call
round and tool-result continuation entirely through preload IPC, and verifies the final
host job snapshot.

`models:list-catalog` is handled directly in the Electron main process. It forwards the
bounded base URL, optional key, and provider hint to the local `/api/models` adapter,
marks the returned catalog as natively supported, and returns the redacted resolved
endpoint/provider plus normalized model records. The renderer does not need to fetch the
server catalog route itself.

`get_webview_memory_snapshot` sums Electron process `workingSetSize` values from
`app.getAppMetrics()` (KB to bytes), pairs that aggregate with `os.totalmem()` and
`os.freemem()`, and returns the same bounded snapshot contract consumed by the Settings
performance panel and Canvas HUD. Browser-only mode still returns `supported: false`.

## Chat API Protocol

`lib/api.ts` owns the shared Chat API format and endpoint contract.
`lib/chat-anthropic.ts` converts canonical Chat messages into the Anthropic
Messages request body and normalizes its response:

- system messages become the top-level `system` string;
- text and image parts become Anthropic `text`, base64-image, or URL-image
  content blocks;
- assistant tool calls become `tool_use` blocks with object `input`;
- tool messages become `tool_result` blocks keyed by `tool_use_id`;
- wrapped Chat function definitions become `tools` with `input_schema`;
- the selected model's output limit becomes bounded `max_tokens`.

`lib/api.ts` selects Anthropic Messages for `api.anthropic.com`, compatible
`/anthropic` paths, or an explicit `chatApiFormat` override. The route uses
`x-api-key`, `anthropic-version: 2023-06-01`, and `/v1/messages`. Response
parsing restores text, `tool_use` calls, message IDs, input/output usage, and
cache-read tokens. `chat-stream-parser.ts` consumes Anthropic `message_start`,
text and input-JSON block deltas, `message_delta`, and protocol errors.

`lib/chat-responses.ts` converts the canonical Chat message/tool representation into a
stateless OpenAI Responses request:

- system messages become `instructions`;
- user text and image parts become `input_text` and `input_image`;
- assistant tool calls become `function_call` items;
- tool messages become `function_call_output` items;
- wrapped Chat function definitions become Responses `{type:"function"}` tools.

Response parsing restores assistant text, function calls, Provider usage, cached tokens,
and response IDs. `resolveChatRuntimeConfig()` carries the selected model's
`chatApiFormat` through browser Chat and desktop host job requests, while catalog models
without a declared protocol safely retain Chat Completions behavior.

Responses storage follows `responsesStore`. `auto` enables storage only after a prior
response ID exists, `on` stores from the first request, and `off` remains stateless.
Stored continuations send `previous_response_id`, omit repeated instructions, and trim
input to the latest user message or function-call output. `Conversation.lastResponseId`
persists the chain, and each tool round feeds the next returned response ID back into the
request.

No-tool Responses Chat can opt into `responsesBackground` from the per-model API
settings. Requests force `stream:false`, `background:true`, and an explicit stored
response. `/api/chat` returns queued/in-progress lifecycle state together with the
provider ID; `retrieve-background` performs authenticated `GET /responses/{id}`.
`ChatRun` persists `providerBackground`, `providerResponseId`, and lifecycle status.
`pollBackgroundChatTurn()` drives the live sender, while `ChatRuntime` resumes the
same provider task after reload and `recoverInterruptedChatRuns()` deliberately skips
resumable background runs. Active controls attach the provider response ID before
polling, and `cancel-background` performs authenticated
`POST /responses/{id}/cancel`; both live and reload-recovered runs therefore cancel
the provider task instead of only aborting local polling.

`lib/chat-stream-parser.ts` owns client-side SSE normalization for all four protocols:

- Chat Completions aggregates `delta.content` and fragmented tool-call arguments by
  index;
- Responses consumes output-item, function-argument-delta, text-delta, failed, and
  completed events;
- Anthropic Messages consumes text deltas, fragmented `tool_use` JSON, usage, and
  terminal protocol errors;
- Gemini consumes candidate text and function-call chunks while preserving response
  and usage IDs.

`/api/chat` proxies upstream `text/event-stream` bodies without normalizing them
server-side. If an upstream ignores `stream:true` and returns JSON, the existing
protocol JSON normalizers are used as a fallback. Chat inserts an assistant message on
the first delta and updates it in place through the Chat store, so tool rounds and final
normalization reuse the same visible message.

`lib/chat-gemini.ts` owns native Gemini conversion. The protocol activates for the
official Google host with Gemini model names, or when a model explicitly declares
`geminiChatApiFormat: "native"`. Proxy channels stay OpenAI-compatible by default.

- system prompts become `systemInstruction`;
- text and image parts become `parts[].text` or `inlineData`/`fileData`;
- tool definitions become one `functionDeclarations` tool group;
- assistant calls become `functionCall` parts;
- tool results become named `functionResponse` parts.

Gemini response parsing restores candidate text, function calls with stable synthetic
call IDs, response IDs, usage, and cached-content tokens. The normal Chat sender can
therefore execute a tool and continue the next Gemini round without a separate runtime.

Active chat controls carry an `AbortController` through provider requests and tool-call
rounds. Home, Canvas Copilot, and global chat replace the send control with a stop
control while a conversation run is active. Cancellation persists `cancelled` run state
and appends a terminal response instead of reporting a provider failure.

`chat-jobs-action.tsx` projects the same run ledger into the reference ChatPanel job
surface. It includes runs for the active conversation and descendant sessions, sorts live
runs before settled records, updates live durations, limits stop actions to runs with a
live `AbortController`, requires confirmation before cancellation, and removes settled
records through `removeChatRun`.

`chat-trajectory-view.tsx` renders `Conversation.trajectory`, a bounded 200-event domain
ledger appended by `addMessage`, `beginChatRun`, `finishChatRun`,
`appendTrajectoryEvent`, and interrupted-run recovery. `useChatSender` records model
responses and tool start/success/failure around the actual execution boundary, so the
Canvas and global `对话 / 轨迹` tabs use runtime truth rather than a reconstructed view.
Switching to trajectory hides the composer while preserving the same conversation and
history controls.

`chat-web-tool-trajectory.ts` parses completed web tool events without trusting arbitrary
event markup. It validates HTTP(S) result URLs and normalizes either Doubao
`documents`/`snippets` or legacy `results`/`snippet` shapes into search-source cards.
`web_fetch` events become final-URL cards with HTTP status, complete/truncated state,
total character count, and `nextStartChar` continuation metadata. Invalid or unrelated
tool events continue through the generic trajectory renderer.

`global-read-tools.ts` adds `web_fetch` to any Chat turn whose prompt contains an HTTP(S)
URL, including surfaces that do not otherwise expose plugin tools. The executor validates
tool arguments, calls the bounded `/api/plugins/web-fetch` route, and leaves unrelated
tool calls to the caller-owned Canvas/plugin bridge. Tool output continues through the
spill repository and trajectory card renderer.

The Home/global ChatPanel also reuses `buildPluginAgentTools()` and
`invokePluginAgentTool()` when chat access is `full` and tool approval is `auto`.
Clipboard RPC is supplied by the global host bridge. Canvas/filesystem-bound plugins are
filtered out because no live canvas document exists on the global surface; keeping them
Canvas-only avoids advertising tools that would fail after discovery.

Global plugin invocation uses the same approval modes as Canvas. `ask` resolves through
the shared bounded tool-call modal before invoking the Worker; `review` calls
`reviewToolCall()` and fails closed when the policy rejects or cannot review the call;
`auto` executes directly. This keeps discovery and approval independent: tools are
discoverable in full access, but no non-auto tool executes without its required gate.

The global ChatPanel history rail reuses the same versioned conversation store actions as
Canvas Copilot. New/select/branch/rename/delete all mutate the shared `ChatState`, so a
session opened globally is immediately available in Canvas and vice versa. Approval and
history controls live in the compact tab row instead of competing with the header's job,
subagent, and team actions for the 360px panel width.

Global attachments are created through `createAssetFromFile()` before a
`ChatAttachment` record is appended to the conversation. Sending resolves those asset IDs
against the shared asset store and forwards them through the same `attachmentAssets`
path as Canvas Chat, so image Data URLs become multimodal provider content while the
conversation keeps only compact asset references.

`ChatUsageMeter` reads `Conversation.contextUsage`, which is persisted with terminal run
state. `/api/chat` normalizes OpenAI-compatible `usage`, `input/output_tokens`, cached
prompt details, and cache-read variants. `useChatSender` aggregates completion usage
across tool rounds and derives system/tool/message composition from the actual compacted
context when the provider omits usage, marking that result as estimated. The meter uses a
24K context window matching the shared compaction budget.

`chat-subagents-action.tsx` resolves the root conversation and lists persisted
`origin="subagent"` children. `spawn_subagent` creates those children only after a
successful provider response, storing the exact prompt/context, result, model, and parent
ID without changing the active conversation. A subagent child is one-shot/read-only in
both Canvas and global ChatPanel composers.

Agent presets are conversation-owned. `defaultAgentPresetId` selects the custom Agent for
new conversations, while `Conversation.agentPresetId` and `Conversation.agentMode` retain
the task's fixed identity. Empty active conversations can switch selection; once messages
exist, later global default changes do not rewrite the conversation label. Custom Agent
instructions are prepended to the effective System Prompt in `useChatSender`, so Home,
Canvas, global chat, compaction, skills, and tool rounds all use the same resolved prompt.
`agent-preset-label.tsx` implements the reference 22px read-only header label.
`agent-preset-guide-dialog.tsx` owns the reference 640x600 explanation/usage guide. Built-in
guides describe Standard, PTC, Minimal, and Creative behavior with concrete examples;
custom presets expose their exact System Prompt and the same copyable task guidance.
General → Prompt settings use the same guide for their built-in/custom preset cards.
Selecting a built-in card updates `agentMode`; selecting a custom card updates
`defaultAgentPresetId`. Both operations update an empty active conversation while leaving
started conversations fixed.
The Composer seat also derives its displayed value from the active conversation once
messages exist and disables preset changes, matching the reference rule that a task's
Agent preset is fixed when the task starts.
`agent-preset-creator-dialog.tsx` resolves the configured Chat runtime, sends a no-tools
request asking only for `{name, systemPrompt}`, parses plain or fenced JSON, validates
bounded non-empty fields, and writes the result through the prompts repository. No API
configuration and malformed model output remain explicit user-visible failures.

`requestChatTurnWithRetry()` retries network failures, timeout-like transport errors,
HTTP 429, and HTTP 5xx responses twice with bounded exponential backoff. Abort signals
interrupt both the active request and retry delay. Other client errors fail immediately.

Oversized tool results are handled outside the provider context:

- `features/chat/tool-result-repository.ts` stores complete serialized results in the
  IndexedDB `unlimited-works-chat-tools` database, capped at the newest 100 records.
- Results over 12 KiB are replaced in the tool message by a compact JSON envelope with
  summary, preview, byte/character counts, result reference, and retrieval arguments.
- `uw_read_tool_result` is injected only for tool-enabled turns. It pages through the
  stored content with bounded reads and returns offset/next-offset/EOF metadata.
- Retrieval happens before Canvas tool approval dispatch and does not recursively spill.
- The production regression verifies a 30KB plugin payload, a bounded first-hop message,
  successful pagination to a tail marker, and persisted complete content.

`GenerationTaskRuntime` reconciles the persisted generation-task ledger on AppShell
mount. Any stale `running` or `queued` record becomes `interrupted` with an explanatory
error, while CanvasPage resets previously running canvas nodes so users can retry.
ByteDance tasks that retain a provider task ID and API base URL expose a separate recovery
action. It queries the original provider job, updates the persisted record, downloads a
completed file, and writes it into the current canvas node without creating a new task.
The interrupted tab still routes explicit resubmission through the normal node runner.
Video, 3D, and audio task panels share the same recovery implementation while preserving
their kind through provider status/cancel requests. Audio imports derive MIME type from
the provider file extension and update the owning audio node after the asset repository
commit.

`runGenerationTask()` uses `generationProviderPollingPolicy()` for the reference
long-running lifecycle: 720 attempts at a 5-second interval. KWJM allows 12 consecutive
transient status failures before giving up; other providers use a three-failure bound.
Each retry continues against the persisted provider task ID rather than resubmitting.
A failed manual refresh updates only the task diagnostic error and leaves the last
provider lifecycle state intact, so a temporary outage cannot silently turn a recoverable
provider task into a terminal failure.

Provider-aware normalization enforces the compiled KWJM state set. Missing, misspelled,
or otherwise unknown KWJM statuses throw `开物基模返回未知任务状态`; generic providers
continue to normalize unknown values to `running`.

Provider polling throws `ProviderTaskTerminalError` for `failed`, `cancelled`, `expired`,
and polling-timeout outcomes. `use-canvas-node-runner.ts` maps that typed status into the
persisted generation ledger rather than flattening every terminal result to `failed`.
The task-panel recovery path similarly writes a verified terminal provider state before
displaying its error and does not pass through a catch that restores `interrupted`.

## Plugin Permissions

Plugin manifests declare requested capabilities, while
`uw-next-plugin-permissions-domain` stores the capabilities the user has granted.
Installed cards and the manual runner expose per-capability grant/revoke controls. The
runner remains disabled until every declared capability is granted.

Plugin installation and removal clear remembered grants for that plugin ID, preventing a
later replacement package from inheriting old permissions. Canvas Agent tool bindings are
built only from plugins whose requested capabilities are all granted, and runtime
invocation repeats the grant check before entering the Worker.

The installed-source Worker receives only the granted capability set, so undeclared or
revoked namespaces are unavailable even when the source references them. The built-in
plugin view reports bundled capabilities as ready or as requiring native dependencies,
without presenting unavailable native helpers as runnable browser plugins.

Worker execution has a 30-second budget covering compilation, tool execution, and host RPC
round trips. Timeout cleanup terminates the Worker and revokes its blob URL.

## Plugin Compiler And Preview

`plugin-runtime.ts` now compiles plugin TypeScript through the installed TypeScript
compiler instead of treating Sucrase as validation. Compilation rejects runtime imports,
checks syntax diagnostics, enforces source/program limits, and returns
`uw-plugin-program.v1` with a SHA-256 identity. Programs are cached by source in a bounded
24-entry map so repeated preview, manual, and Agent calls reuse the same artifact.

`plugin-validation.ts` validates plugin ID, semver, name, description, capabilities, and
tags before entering the Worker. Worker inspection executes `describe()` and rejects empty
descriptions, duplicate names, missing handler exports, and non-object input schemas.
Install and preview consume the same report, so the visible validation result is the
artifact that will actually run.

Plugin preview is intentionally ephemeral. `plugin-preview-store.ts` binds a temporary
plugin to the active conversation, grants follow the existing capability permission
store, and the editor can execute preview tools through the same capability-gated Worker.
Preview is excluded from duplicate installed bindings and clears on input change,
conversation change, editor close, or page unmount.

Installed and built-in cards open a common detail model built from
`plugin-definition.ts`. The detail surface reports components, usage steps/examples,
host state, capability grants, tool inventory, source editing, and lifecycle controls.
Enabled plugins must be stopped before uninstall, and uninstall always requires
confirmation.

`plugin-operations-store.ts` persists a bounded installation ledger with verifying,
applying, completed, failed, and cancelled states. Running operations can be cancelled,
and `PluginOperationsRuntime` reconciles records left active by a page close to explicit
failed records instead of showing stale progress forever.

## Plugin Native Dependencies

`plugin-dependencies.ts` is the shared allowlist for built-in-command requirements.
Video processing currently requires FFmpeg and FFprobe; no arbitrary command names cross
the API boundary.

`/api/plugins/dependencies` searches the server `PATH` directly with executable-bit
checks, then runs each allowlisted version argument with a two-second timeout and bounded
output. It returns resolved path, first version line, required/available state, and
explicit errors.

`/api/plugins/dependencies/install` reuses the same health checker, then derives a fixed
platform plan. macOS/Homebrew and Windows winget/choco/scoop can be auto-run without
`sudo`; Linux package-manager commands are returned as copy-only because they require
elevation. Already-ready dependencies bypass installer execution. Auto-install uses a
spawned argument array, never a shell string, with a 15-minute timeout and bounded logs,
then rechecks the actual commands before reporting success.

`plugin-dependency-store.ts` fetches this snapshot once from the shell runtime and shares
it with built-in cards and plugin detail. Cards report checking, ready, missing, or probe
error states; detail exposes each command path/version and a re-check action. A missing
required dependency prevents the plugin detail from reporting `Host ready`, even when
installation metadata is otherwise complete.

Desktop hosts advertise `nativePluginRuntime` and own the equivalent operations through
`plugin:probe-dependencies`, `plugin:plan-dependency-install`, and
`plugin:run-dependency-install`. `plugin-dependency-service.ts` prefers validated native
results and falls back to the Next routes only when the capability is absent, keeping
package-manager execution on the user's desktop machine rather than the web server.

Source-plugin invocation now has a typed native execution adapter at
`plugin:execute-tool`. `executeDesktopPluginTool()` validates the compiled
`uw-plugin-program.v1` payload, SHA-256 identity, byte counts, tool name, capability
list, frozen primitive settings snapshot, JSON input, timeout, and bounded host
response before exposing the result. `invokePluginTool()` prefers that path whenever
`nativePluginRuntime` is advertised.

Plugins requesting `clipboard`, `canvas`, or `filesystem` remain on the isolated browser
Worker because those capabilities currently resolve through live application-owned host
RPC methods. This is a deliberate adapter rule: a native executor must not receive those
grants until the desktop host exposes equivalent typed callbacks. Pure, `network`, and
`terminal` tools are eligible for native execution. Browser-only and pre-contract hosts
continue to use the Worker path, so plugin execution semantics stay available without an
Electron/Tauri runtime.

The Electron host treats the compiled program as untrusted code: it executes through the
isolated host child, enforces the supplied timeout, exposes only the frozen settings
snapshot, and grants network/terminal namespaces solely from the validated capability
list. It returns `{ ok, result | error, executionId?, durationMs? }` without executing
plugin-provided shell strings.

`scripts/plugin-host-executor.mjs` is the reference implementation for that host
boundary. It reads one typed request from stdin, validates the SHA-256 identity and byte
metadata, verifies the CommonJS payload in the same Node process model, and executes it
inside a `vm` context with no `process`, `require`, or dynamic code generation. Settings
are frozen. Network, terminal, clipboard, canvas, and filesystem capabilities are rejected
until a typed host bridge or a stronger OS-level sandbox exists. Input/output/settings are
bounded, and both synchronous VM timeouts and asynchronous Promise timeouts terminate as
an explicit JSON failure. The Electron host spawns this pure-plugin executor for
`plugin:execute-tool` and returns the result through the existing desktop bridge.

`scripts/desktop-host-command-runner.mjs` wraps that executor in a stable host command
protocol. It accepts `{ command, args }` JSON on stdin, routes `plugin:execute-tool`
through a bounded child process, implements `app:get-info`, titlebar theme, and native
notification response contracts, and returns one bounded JSON response on stdout.
Unsupported commands fail explicitly so an older host cannot silently advertise a
capability it does not implement.

## Plugin Settings And Components

Plugin manifests may declare settings with stable ID, label, optional group/description,
kind (`boolean`, `number`, `text`, or `select`), default value, and select options.
`plugin-validation.ts` rejects duplicate IDs, malformed options, unsupported kinds, and
oversized lists before installation.

`plugin-settings-store.ts` persists values per plugin and materializes declaration
defaults into snapshots. Preview, manual plugin execution, and Canvas Agent bindings pass
that snapshot into the Worker, where `globalThis.uw.settings.get(id)` and
`uw.settings.snapshot()` expose a frozen read-only object. Settings survive reload while
installed and are cleared on uninstall.

`plugin-components-store.ts` persists per-component enable state. Tool components map to
their stable `tool:<name>` identifiers, so disabling a component removes that tool from
`buildPluginAgentTools`, manual detail execution, and the active runtime controls.
Component switches require the containing plugin to be installed and enabled, matching
the host lifecycle boundary.

## Built-in Video Plugin Runtime

`plugin-builtins.ts` defines executable tools for bundled plugins. Video processing
currently owns `probe_video` and `extract_video_frame`; both accept a base64 video Data
URL and expose JSON schemas to the manual runner and Canvas Agent.

`/api/plugins/video-processing` accepts only MP4, WebM, MOV, or MKV Data URLs. Payloads
are bounded to 32 MiB, decoded to randomized temporary files, and always removed in a
`finally` block. FFprobe runs a fixed metadata argument set with a 20-second timeout.
FFmpeg frame extraction uses fixed options, a 20-second timeout, and a 24 MiB output cap
before returning a PNG Data URL.

Executable lookup is shared through `plugin-executable.server.ts`, so dependency status
and built-in runtime use the same PATH/executable-bit rules. Built-in tools are included
in plugin detail, the manual runtime, and Agent bindings without pretending that a Worker
source file exists.

## Built-in Web Search

The reference-facing 网页搜索 plugin is a provider switch rather than an independent
search engine. Its persisted `provider` setting is `豆包搜索` (stored as `byted`) or
`关闭` (stored as `off`). Off mode removes the runtime tool from plugin detail and Agent
discovery. Byted mode delegates the shared `web_search` call to the installed
豆包搜索 plugin, requiring its enabled state, `network` grant, and saved
primary/fallback keys.

`/api/plugins/web-search` remains as the legacy Bing/DuckDuckGo HTML fallback route.
Queries are bounded to 500 characters, requests to 15 seconds, and results to 1-10.
`lib/web-search.ts` parses Bing `b_algo` rows and DuckDuckGo result rows, decodes HTML
entities, strips tags, unwraps DuckDuckGo `uddg` redirects, and discards non-HTTP(S)
targets. The reference provider path does not use this route.

The provider-specific built-in `doubao-search` is implemented separately from this
fallback. `lib/doubao-search.ts` owns the Volcengine Global and Custom request contracts,
count bounds, `X-Traffic-Tag`, time/authority/rewrite fields, and response normalization.
`/api/plugins/doubao-search` tries the configured primary and fallback keys, bounds
requests to 30 seconds, rejects invalid JSON, sanitizes non-HTTP result URLs, and never
returns credentials to the caller. The installed plugin requires the `network` capability
and passes its persisted settings through the same manual and Agent runtime path.

The same plugin exposes `web_fetch`. `lib/web-fetch.ts` converts GitHub blob and
repository URLs into raw/README requests, strips HTML chrome, decodes entities, and
paginates returned text. `/api/plugins/web-fetch` accepts public HTTP(S) URLs only,
resolves DNS and rejects private/localhost addresses before and after redirects, limits
responses to 4 MB and 60 seconds, and returns continuation metadata for long pages.

## Built-in Voice Input

`/api/plugins/voice-input` exposes a provider-neutral transcription boundary. It accepts
supported audio Data URLs up to 25 MiB, converts them to multipart `audio` uploads, adds
the requested language, and optionally sends the configured API Key as a Bearer token.
Only HTTP(S) transcription endpoints are allowed, and requests time out after 30 seconds.

The route normalizes response shapes from `text`, `result`, `transcript`, or nested
`data` fields and fails explicitly when no text is returned. The voice plugin settings
provide endpoint, API Key, and language values; the `transcribe_audio` built-in tool is
available in plugin detail, the manual runtime, and Canvas Agent.

## Built-in Controlled Terminal

The terminal plugin requires an explicit `terminal` capability grant. Its
`run_terminal_command` tool calls `/api/plugins/terminal` with a program and argument
array, never a shell command string.

The server allowlist is intentionally narrow: `pwd`, `ls`, `rg`, `wc`, `uname`, `ffprobe`,
and read-only git subcommands. Git rejects config injection, external diff/textconv, and
output redirection options. File-oriented commands reject absolute paths and traversal
segments. Execution is pinned to the project cwd, arguments are bounded, and plugin
settings control a 1-30 second timeout and 4-512 KiB output cap.

Results include stdout, stderr, exit code, cwd, and truncation state. The terminal tool is
available to the installed plugin's detail runner and Canvas Agent only after the
capability grant is present. Full native process isolation and unrestricted OS shell
access remain desktop-host boundaries.

## Built-in Agent Loop

`agent-loop-runtime.ts` derives the shared Chat/Canvas loop policy from the installed,
enabled built-in plugin and its persisted settings snapshot. `maxToolRounds` is clamped
to 1-12 and `maxConsecutiveToolFailures` to 1-6; missing/disabled plugin state falls back
to four rounds and two failures.

`useChatSender` reads the policy once per turn and applies it to model/tool rounds.
Successful tool calls reset the consecutive-failure count, while reaching the failure
threshold stops additional tools and exits the round loop. Home, Canvas Copilot, global
chat, and automation all inherit the same policy through the shared sender.

## Built-in One-Shot Subagent

The subagent plugin exposes `spawn_subagent`. Its settings provide an optional model
override and dedicated System Prompt. When no override is configured,
`resolveChatRuntimeConfig` reuses the current Chat channel/base URL/API key/model.

Subagent execution sends a single `requestChatTurn` with only system and user messages;
the `tools` field is omitted entirely. This prevents recursive tool-enabled subagents
instead of relying only on a depth counter. Combined task/context is bounded to 60,000
characters, empty output is rejected, and the result includes text, task, and actual model.

## Built-in Auto Review

`ToolApprovalMode` now includes `review`. The Canvas Copilot control cycles Ask → Auto →
Review → Ask only when the installed `auto-review` plugin is enabled, and uses a distinct
review label/icon/title.

`auto-review-runtime.ts` asks the selected/current Chat model to return strict JSON with
`allow` and `reason`, using a separate request with no tools. Tool name and arguments are
bounded before review. `auto-review-policy.ts` fails closed for malformed JSON, missing
boolean `allow`, missing plugin state, missing API configuration, and provider failures.

Denied calls raise the review reason before Canvas mutation; approved calls continue
through the normal tool executor. Token-authorized MCP calls keep their explicit-token
grant bypass rather than triggering a model review loop.

## Built-in Agent Team Tasks

`agent-team-store.ts` is the single persisted task board source. Tasks own stable IDs,
title, description, assignee, todo/in-progress/blocked/done status, dependency IDs,
session ID, write scopes, optional automation association, created/updated timestamps, and
a bounded retention limit.

The built-in plugin exposes `team_create_task`, `team_list_tasks`,
`team_update_task`, and `team_create_automation` through the same manual/Agent tool
pipeline used by other built-ins, plus compatibility with the compiled reference names
`team_task_create`, `team_task_claim`, `team_task_complete`, and `team_task_list`.
`agent-team-task-board.tsx` renders this store directly in plugin detail, supports
creation, default/custom assignees, dependency selection/chips, readiness state, status
updates, automation links, and guarded deletion, and therefore cannot diverge from
tool-created state.

`agent-team-action.tsx` is the session-header view. It mounts only when the built-in
plugin and its `ui-agent-team` component are enabled, derives roster members from the
current conversation and Prompt Agent presets, respects the persisted `maxMembers` and
`shareTasks` settings, filters tasks by session, and opens/creates linked member
conversations. The panel follows the compiled 500px/320px contract and shows owner,
ready/blocked dependency state, write scopes, and expandable task descriptions.

The domain rejects missing/self/cyclic dependencies, blocks in-progress and done status
until dependencies are done, prevents a completed upstream task from being regressed while
an active dependent references it, and will not delete a task that still has dependents.
Retention trimming skips referenced tasks rather than creating dangling IDs.

`agent-team-automation.ts` owns the cross-feature link. It hydrates the schedule repository,
validates the requested schedule, creates one automation, persists its ID on the task, and
returns the existing schedule on repeat so the board and Agent tool cannot create duplicate
links. Unreferenced task deletion cascades to that schedule.

The store defaults to 100 retained tasks and clamps tool creation to 1-200. Tasks persist
under `uw-next-agent-team-domain`; version 3 normalizes pre-dependency and pre-session
records and keeps them available across reloads.

## Storage Diagnostics

Performance settings expose browser-boundary storage telemetry built from
`navigator.storage.estimate()`, IndexedDB asset repositories, localStorage key/value
bytes, folder counts, and the persisted generation-task cache. The panel compares asset
plus generation-cache bytes against `localCacheLimitMb` and marks over-limit state.
The same collector scans connected project directories for `Workflow/Backups/*.bak`
through either a granted FSA read handle or native `filesystem:list-directory`.
Diagnostics never request new permissions from a background refresh; projects without
an already-granted handle are skipped. Results report backup count/bytes, connected and
scanned project counts, the latest timestamp, and at most 20 read errors.

Generation-task cache cleanup is explicit and separate from user assets or project files.
Refreshing diagnostics records runtime usage, quota, asset, and localStorage measurements.

## Native Memory Telemetry

`platform/desktop-bridge.ts` exposes `get_webview_memory_snapshot`, normalizes camelCase
and snake_case byte fields, and reports unsupported state explicitly in browser mode.
`memory-telemetry-store.ts` combines that host snapshot with a real
`performance.memory` JS Heap snapshot.

Reference-aligned settings persist `showMemoryHud`,
`automaticMemoryCleanupEnabled`, and a clamped 1-4 GB `memoryCleanupThresholdGb`. The
Canvas HUD renders WebView2 memory, JS Heap usage/limit, and auto-cleanup status.

Manual and automatic cleanup dispatch `uw:runtime-memory-cleanup`, run Chromium GC when
available, re-sample both memory sources, defer while Chat or generation tasks are active,
apply a 60-second cooldown, and log before/after values through the runtime log.

## Provider Model Catalogs

`lib/model-catalog-protocol.ts` owns provider detection, endpoint/auth resolution, and
response normalization for four catalog contracts:

- OpenAI-compatible `data[]`;
- Gemini `models[]` with `models/` name prefixes;
- Anthropic `data[].display_name`;
- Ollama `models[].model`.

Native Gemini uses a query `key`; Anthropic uses `x-api-key` and
`anthropic-version: 2023-06-01`; OpenAI-compatible and Ollama use bearer auth when a key
is configured. `/api/models` masks query keys before returning the catalog endpoint.

Electron/Tauri hosts advertise `nativeProviderCatalog` and implement
`models:list-catalog`. `synchronizeModelCatalog()` treats a supported host response as
authoritative and only falls back to the Next model route when that host path is
unavailable. Discovered models continue through the shared model catalog repository and
Chat routing path.

## Native Filter Selects

Skills source/status and Automations schedule type follow the reference DOM contract
rather than custom popovers. Skills uses native selects with the `bundled`, `global`, and
`project` values; built-in records continue to store the stable `built-in` source and map
at the UI boundary. Automations exposes the five ordered schedule types directly as
native options while preserving the shared schedule parser and expression defaults.
The schedule form controls share the reference white-4% dark surface, `zinc-200` text,
6px vertical padding, and 20px textarea line height.

Skills cards resolve their visible, `aria-label`, and title text through
`displayName || name`; internal Skill names remain stable repository identifiers.
The page itself uses the measured 40px gutter, 1192px content width, `mt-2`
zinc-400 subtitle, 16px search icon, and reference
`搜索名称、描述或分类` search placeholder. The Skills screenshot audit now reaches
`0.996653`.

The installed-plugins empty state uses the reference full-width dashed container rather
than a bare centered stack. Its 76px icon, 448px description, action spacing, and inline
`扩展工具` / `连接服务与 MCP` row share one component surface and are covered by geometry
regression. The plugin tab strip uses the reference runtime's effective colors rather
than the workspace's `dark:` overrides: `zinc-200` list border, `zinc-900` active
underline, inherited `zinc-100` active text, and `zinc-500` inactive text. The Plugins
audit now reaches `0.999646`.

`components/ui/modal.tsx` re-applies the document theme inside its `body` portal. This
keeps shared dialogs inside the dark utility scope even though the workspace's `dark`
class is not an ancestor of the portal. The plugin creator verifies the resulting
`zinc-900` dialog surface, `zinc-100` text, `zinc-200` editor text, reference tab gap,
current-border underline, and 38px action rows in production.

## Depth Provider

Video depth actions use `/api/depth` when a depth endpoint, API key, and model are
configured. The route normalizes the configured endpoint, submits the source image and
requested output format, accepts JSON depth URL/base64 variants or binary image responses,
and stores each result as a normal canvas image asset.

`features/canvas/canvas-video-depth.ts` samples nine frames across the uploaded video,
infers them through either the remote Provider or a local batch path, and applies
edge-preserving temporal stabilization. Low-luminance differences are blended with the
previous depth frame, while larger depth discontinuities keep the current frame to avoid
ghosting object boundaries. The stable images are persisted and connected to the source
video as assets. `renderDepthSequenceVideoAsset()` then encodes the stabilized sequence
into a source-duration WebM through a Canvas capture stream, adds the video asset, and
creates one connected `黑白深度视频` node while retaining all nine depth maps in the
asset repository.

`/api/depth/local` runs `onnx-community/depth-anything-v2-small` with
`@huggingface/transformers` and quantized ONNX on the Next Node runtime. It accepts up to
24 base64 frames in one request, returns PNG depth maps, and caches the approximately
27 MB model under `.cache/transformers`. `UW_DEPTH_MODEL_HOST` overrides the default
`https://hf-mirror.com` model host and `UW_DEPTH_CACHE_DIR` overrides the cache directory.
No image is sent to a remote inference Provider when this path is selected.

Provider failures are surfaced instead of silently downgrading. With no provider
configured and local inference disabled, the action explicitly produces and labels a
brightness approximation rather than claiming neural depth.

## Desktop Adapter

`platform/desktop-bridge.ts` detects browser, Tauri, and Electron transports without
loading production bundles. The About page exposes a bridge probe that calls the host
application-version IPC, measures latency, and records success or failure in runtime logs.
Titlebar window controls invoke the real host window command and remain hidden in a normal
browser.

The same adapter owns typed command contracts for native path selection, opening paths,
moving files to the host recycle bin, registering/cancelling background tasks, and showing
system notifications. Payloads are bounded before crossing IPC, invalid host responses
fail explicitly, and About can verify the non-destructive contract sequence. Capability
flags continue to describe the active transport boundary; native process installation and
host-specific provider catalogs remain responsibilities of the Electron/Tauri shell rather
than browser simulations.

The shell theme effect invokes the reference `set_title_bar_theme` command with the active
dark/light state. Blender LiveLink uses `blender:probe-livelink` plus
`blender:send-livelink-image`; the client accepts only bounded PNG/JPEG/WebP Data URLs,
requires an available host connection, and sends source-node identity with the Base64
payload. Browser hosts fail explicitly instead of toggling a visual-only mode.

`media:probe-tools` and `media:export-timeline` extend that boundary for video
production. The client validates the complete EDL export request and a bounded
256 MiB media-transfer budget, probes both FFmpeg and FFprobe, and uses native
host output when ready. Host results may return a video Data URL or an
outputPath, which is read back through the binary-file command. Browser hosts
continue to use `/api/timeline/export`; the About page surfaces native FFmpeg
availability instead of assuming the packaged host has installed it.

## Local Research Boundaries

- Chat completions and text nodes support a real OpenAI-compatible provider through
  local Next API routes.
- Image generation supports the standard OpenAI-compatible image endpoint.
- Video generation supports ByteDance task submission, polling, download, and asset
  persistence, with deterministic local fallback when no provider is configured.
- Multi-selected video nodes can form a standalone `video-timeline` node. Its EDL
  stores source-node/asset references rather than copying media into the canvas
  document. Video, image-overlay, and audio tracks use independent placement rules,
  and synthesis produces a persisted MP4/WebM asset through the normal repository.
- The quick trim editor can materialize the same EDL for `完整时间线` or invoke
  local scene detection for `智能剪辑`; both paths open the canonical timeline
  editor and preserve all subsequent editing/export behavior. Its live fit,
  scale, position, opacity, rotation, dual-mirror controls feed both the preview
  and Canvas/MediaRecorder renderer, and are copied into generated timeline
  clips so quick and full editing share one transform contract.
- 3D generation uses the provider task lifecycle for Seed3D-style requests and stores
  returned GLB/GLTF assets. Audio supports MiniMax, OpenAI-compatible speech, Suno, and
  ByteDance request paths.
- License activation, plugin process execution, native terminal access, and the desktop
  bridge remain local approximations or explicit mock outcomes.
- File System Access API directory pickers are used where the browser supports them.
- Due automation plans are checked every 15 seconds while the app is open and append
  their results to conversations.
- Plugin source is compiled and executed in a network-disabled Worker with namespaced
  tools and capability-gated clipboard, canvas, and project-filesystem host RPC.
  Manifest-declared capabilities require separately persisted user grants.
- Skill Markdown parsing separates invocation from model-triggered use. The persisted
  `Skill` model owns `slash`, `implicit`, category, resources, and stable project scope;
  version 3 migration derives `implicit` from legacy Slash records.
- General → 技能 and `/skills` install directory, Markdown, ZIP, snapshot, and wizard
  sources. The dependency-free ZIP reader supports stored and deflate entries, filters
  path traversal, and retains nested text resources. Same-scope/same-name installs reuse
  the existing identity. Removing a skill deletes its File System Access handle and
  resource snapshot from IndexedDB.
- Desktop hosts resolve a native skill directory into the same `LoadedSkillDirectory`
  contract through list/read commands, including bounded text and binary resource snapshots.
  No FSA handle is retained for desktop installs; later runtime expansion uses the persisted
  snapshot first, keeping installed skills usable if the original directory moves.
- `skill-runtime.ts` builds bounded system context for Home, global chat, Canvas
  Copilot, and automations. Explicit Slash skills always inject their rules; enabled
  implicit skills are ranked against the request, with matched rules injected and the
  remaining implicit set exposed as a scoped catalog.
- `{{file:path}}` expansion reads text snapshots first and retained directory handles
  second. Absolute paths and traversal are rejected, each resource is bounded, and
  missing resources remain explicit markers instead of silently disappearing.
- MCP Tokens are server-owned secrets. `.cache/mcp-auth.json` contains enabled state,
  stable Token IDs, labels, previews, and SHA-256 hashes only; `UW_MCP_AUTH_STATE_PATH`
  isolates test or deployment state. Plaintext exists only in the create response.
- `/api/mcp` is the direct JSON-RPC endpoint. `/api/mcp/runtime` is a same-origin command
  queue for the open browser. A Canvas-created Token is bound to that exact runtime
  client before its plaintext is revealed. Commands use the live token binding, while an
  unbound Token falls back to the newest registered client. Only the target can
  receive/complete a command, and disconnect rejects its pending commands and clears the
  binding instead of leaking work to another Canvas. `/api/mcp/tokens` plus
  `/api/mcp/toggle` manage the
  settings surface. Token revocation uses IDs so previews never act as credentials.
- Canvas MCP calls enter `canvas-mcp-bridge.ts`, execute through the active Canvas
  document runtime, and return through the queued HTTP request. Commands time out after
  30 seconds and connections expire after 5 seconds without a poll.
- `scripts/uwMcpHttpBridge.mjs` adapts newline-delimited stdio JSON-RPC to the HTTP
  endpoint for clients that only support command-based MCP servers.
- The native 3D renderer is represented by a Three.js Stage with GLTF loading, animation
  mixers, cameras, gizmos, timelines, and IK controls. True neural depth inference and
  native Blender live-link behavior remain outside browser-only parity.

These boundaries are explicit so the Next project stays maintainable and does not hide
untrusted production bundle execution behind a visual wrapper.

## Verification

- `npx tsc --noEmit`: pass.
- `npm run build`: pass.
- `npm run audit:parity-suite`: 12/12 visual/geometry audits pass; aggregate evidence is
  written to `.audit/parity-suite/summary.json`. Child audits execute serially with
  file-backed logs so inherited Playwright stdio handles cannot block the parent.
- `npm run test:e2e`: 288/288 checks pass. Playwright uses the bundled isolated
  Chromium
  runtime instead of a system Chrome channel. It covers canvas geometry and interaction,
  project persistence, generation providers, Stage 3D authoring, assets, settings,
  asset folders, asset download filename/MIME normalization, browser and native
  save contracts, folder cover revisions, mixed bulk tagging, recycle-bin restore/purge,
  configured trash-retention cleanup, full-video depth sequence inference and temporal
  stabilization, real local Transformers.js depth batch inference, conditional
  animation sequence playback and restoration,
  IK self-collision segment geometry and Xbot avoidance correction,
  Stage transform snap normalization and reopen restoration,
  external asset-library scanning, workflow assets,
  project-directory backup lifecycle, storage diagnostics, automations, model
  catalog discovery, plugin permissions/sandboxing, capability-gated host RPC,
  interrupted Chat/generation run reconciliation, Responses API request/response
  translation, stored-response continuation, native Anthropic Messages
  request/response and SSE conversion, per-model protocol persistence,
  native Gemini request/response
  translation and tool rounds, cross-protocol SSE parsing and incremental rendering,
  selected-model protocol propagation, native memory telemetry and cleanup,
  multi-provider and native-host model catalogs,
  durable desktop Chat job
  start/reload recovery without duplicate consumption, durable Canvas Agent tool
  callbacks with result-cache retry and tool de-duplication,
  persistent desktop-host request correlation, error isolation, and
  cross-command atomic Canvas state, native project-file reads/writes/list/delete,
  bound checks, FFmpeg/FFprobe probes, real Electron preload capability advertisement,
  titlebar controls, host IPC, automatic Next runtime ownership, and provider-backed
  Electron Chat jobs with tool-result continuation, native provider catalogs, and native
  memory telemetry,
  provider-native video/3D/audio task recovery with reference 720-attempt polling,
  KWJM's 12-failure transient policy and strict unknown-status rejection,
  measured home Composer/floating-control geometry,
  revisioned desktop Canvas workspace load/save and host-side closed-tab node tools,
  shared Canvas node border/glow/hover chrome, reference text-node action assets,
  full-bleed media bodies, port-vs-body hover semantics, disabled empty split
  semantics, persisted comment mini-map structures, and settings/Canvas
  action-icon parity, exact Prompt Dock footer composition,
  reference `lang="en"` root typography and surface-specific font contracts,
  home/projects/plugins/automations root-layout SSIM improvements,
  project-card grid/list cover geometry and non-destructive recent removal,
  new-project directory selection and initialization,
  real OPFS project-cover handle persistence and rendering,
  real OPFS new-project directory initialization and handle persistence,
  populated project-grid desktop and narrow-screen density,
  home recent-project ordering and shared root-cover rendering,
  RunningHUB Kling 2.6 motion-transfer controls, capability limits, request
  contract, persistence, and responsive footer spacing,
  projects-page empty-state geometry, skills-page top-level geometry,
  plugins-page tab and empty-state geometry, dark portal-theme inheritance,
  plugin creator tab/action geometry, automations-page form geometry,
  settings-panel and General-subtab geometry,
  settings Interface controls and switch geometry,
  performance-settings top-card geometry,
  Standard API channel/key/Base URL/Cloudinary/list geometry,
  multi-key and custom Base URL reload persistence,
  RunningHUB site/key/application geometry,
  RunningHUB site/key/custom-app reload persistence,
  RunningHUB server-backed Schema synchronization,
  ByteDance credential/asset/CLI geometry,
  ByteDance credential and asset-config reload persistence,
  ByteDance credential testing and asset-group refresh/create flows,
  local Pro entitlement activation and persistence,
  unlocked ComfyUI server/application geometry,
  ComfyUI status polling and workflow import/persistence,
  oversized tool-result spill, bounded summaries, and paginated retrieval,
  MCP Pro gating, Token lifecycle/security, JSON-RPC authentication/tool dispatch,
  exported HTTP/bridge configuration, stdio bridge forwarding, real Canvas MCP node
  creation, skill management/export, explicit and implicit skill prompt injection,
  `{{file:path}}` resource expansion, ZIP skill installation, real plugin compilation and
  manifest diagnostics, temporary preview execution, plugin detail/lifecycle, install
  operation cancellation/recovery, native dependency probing and missing-command states,
  Worker-consumed plugin settings, component tool disabling, retry/cancellation, and
  built-in FFprobe/FFmpeg probe and frame extraction, retry/cancellation, and desktop
  bridge IPC. It also covers Bing/DuckDuckGo HTML parsing, redirect/entity normalization,
  search result limits, plugin-setting-driven search defaults, multipart voice
  transcription, Bearer/language forwarding, and response normalization. The config
  also covers allowlisted terminal execution, capability gating, argument/path validation,
  timeouts, output truncation, and installed agent-loop round/failure behavior. The
  config also covers one-shot subagent prompt/context construction and no-tools requests.
  Auto-review policy and Canvas execution are covered by valid/fenced/malformed decision
  tests plus an end-to-end no-tools review request before node creation. Agent-team tools
  and board use the same persisted task state, dependency graph, and linked automation
  repository in production regression. The config allows
  one controlled
  retry for UI-heavy tests under desktop resource contention.
- Timeline production regression covers multi-track EDL persistence and reload,
  clip split/reorder/trim/delete, independent overlay/audio placement, mirror/reverse/
  freeze/audio-detach flags, context menus, the reference tool rail, area selection,
  multi-timeline tabs, waveform gain editing, and real FFmpeg MP4 output with probed
  stream metadata. Audio gain uses the reference `-∞…+30 dB` display, `0.5 dB/px`
  drag curve, Shift precision, and persisted linear gain. Track lock/hide/mute/solo
  state is normalized in the timeline domain and resolved into per-clip audio
  audibility before export; a direct FFmpeg regression verifies disabled audio produces
  no output stream. Subtitle regression persists serif text, 1.4x size, color
  `#ffcc00`, 35% background, top/left placement, and disabled outline, then verifies
  the same style through a successful FFmpeg export.
- Browser checks covered all main routes, project creation, skill restoration, plugin
  installation, automation creation, every settings section and General sub-tab, theme
  switching, sidebar collapse, canvas node creation, and node execution.
- Desktop viewport checks use 1512 x 828.
- Responsive checks use 390 x 844 with no horizontal overflow.
