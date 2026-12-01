# Unlimited Works Next Replica

`prototype/` is a maintainable Next.js reconstruction of the Unlimited Works desktop
frontend extracted from `reference/compiled-frontend`.

The primary experience no longer uses the compiled application through an iframe. The
App Router owns the shell, routes, state, menus, persistence, settings, and canvas
interaction. Extracted production assets and CSS remain available as a visual baseline.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Home composer, model and Agent menus, recent projects |
| `/projects` | Local project library with create, search, sort, grid/list, and delete |
| `/canvas` | Interactive node canvas with pan, zoom, selection, dragging, connections, run state, minimap, assets, Copilot, project, and export panels |
| `/skills` | Skill filters, restore built-ins, Markdown import, install wizard, toggle, and delete |
| `/plugins` | Installed/built-in/market tabs, plugin install and toggle, source plugin creator |
| `/automations` | Recurring plan creation, polling toggle, schedule list, and local persistence |
| `/studio` | Earlier standalone React Flow mock retained for comparison |

## Architecture

- `src/app/(workspace)/` contains the route group wrapped by the shared application shell.
- `src/components/workspace/` contains shell composition: titlebar, sidebar, splash, and
  global tool islands.
- `src/features/` is organized by domain. Each feature owns its state, services, and UI:
  `app-shell`, `workspace`, `chat`, `settings`, `canvas`, `assets`, `skills`, `plugins`,
  and `automations`.
- Domain stores use Zustand selectors and versioned persistence. The former monolithic
  workspace context has been removed.
- Chat request construction and runtime selection are centralized in
  `src/features/chat/chat-service.ts`.
- Canvas Copilot conversations now support real history selection, rename, delete,
  canvas node references, reference removal and node location. Referenced node prompts are
  included in the model context.
- Canvas is split into repository-backed document history, geometry, abortable node
  execution, selection commands, viewport interactions, node transforms, keyboard
  bindings, node card, and panels.
- Drag and resize frames use transient per-node geometry. Pointer movement only updates
  the active node and guides; the document and IndexedDB are committed once on pointer up.
- Canvas Run availability now comes from one capability resolver covering project
  connection, UW Pro, and node prompt/input readiness. Node cards,
  generated Docks, Enter-to-run, and whole-group execution share the same gate.
- Provider task recovery now covers long-running video, 3D, and audio tasks with the
  reference 720-attempt/5-second polling lifecycle. KWJM retries 12 consecutive transient
  query failures and rejects unknown statuses; manual refreshes preserve the prior
  persisted state instead of turning a network error into a terminal failure.
- Desktop project writes now use typed atomic text/base64 host commands followed by
  read-back verification. Canvas JSON, project text files, and uploaded binary files no
  longer rely on direct overwrite semantics.
- Desktop Chat sessions mirror trajectory events to host-owned storage and merge host
  history back into conversations on startup. Message, run, model-response, tool,
  cancellation, failure, and interruption events no longer depend only on tab-local memory.
- Desktop plugin dependency probes, install planning, and package-manager execution now
  use host-owned `plugin:*` commands. Web deployments retain the existing server-side
  routes as the capability fallback.
- Desktop theme changes synchronize through `set_title_bar_theme`, and image-input nodes
  can send PNG/JPEG/WebP assets through typed Blender LiveLink probe/image commands.
- Canvas node action definitions mirror the reference professional action map. Text split,
  fixed-text/mode toggles, image 3×3 split, image preview, and video first-frame capture
  have concrete browser implementations.
- Canvas image actions now open a functional editor with brush, rectangle selection, undo,
  reset, outpaint expansion, and save-as-new-node behavior.
- Reverse-prompt and video-analysis actions send image data through the configured
  multimodal chat endpoint and create linked text result nodes.
- 3D nodes accept GLB/GLTF uploads and open an interactive Three.js preview with orbit
  controls. Models can be sent into linked stage nodes and reopened as a 3D scene.
- Video nodes can extract nine timeline frames into linked image nodes and derive a
  grayscale representative frame for downstream workflows.
- Provider and local neural depth workflows stabilize nine sampled frames and encode
  them into a linked WebM `黑白深度视频` node while retaining every depth frame as an
  asset.
- Canvas documents now support node groups, collapsed groups, selection of a whole group,
  and editable comment frames through the reference shortcuts `Ctrl+G`, `Z`, and `C`.
- Comment frames use the reference top-aligned 36px title bar, default 1px/20% outline,
  fixed-width floating action dock, and title-bar click selection ring.
- Opening a project binds it to the shared shell sidebar. The project row, folder/chevron
  collapse affordance, new-session action, project menu, empty-session state, and scoped
  conversation list match the reference geometry and remain available after returning Home.
- Group headers drag all member nodes as one transient frame. Comment frames can be moved
  and resized with local override state and commit once on pointer up.
- Group toolbars expose run/stop and real batch reverse-prompt actions. Batch reverse
  processing persists structured prompts on image-input nodes and can distribute Chinese,
  English, and JSON results as connected text nodes.
- `Z` collapses individual cards as well as groups. `S` enters split-connection mode,
  `Shift+E` opens a workflow-action menu, and `Tab` enters asset-selection mode so assets
  can be assigned to the active node.
- Multi-selection islands expose `折叠` for more than two selected nodes and
  `取消折叠` when any selected card is collapsed.
- Opening a project folder persists its File System Access directory handle in IndexedDB.
  Canvas saves write to the project `Workflow` directory when permission is available and
  fall back to JSON download otherwise.
- Loading a project canvas first reads from its authorized `Workflow` folder and falls back
  to the JSON file picker.
- When redundancy backup is enabled, saves create timestamped copies under
  `Workflow/Backups`, prune old copies to the configured limit, and expose backup listing
  and restore through the project menu.
- The project menu includes a real directory browser with nested navigation, text/JSON
  preview, folder creation, binary upload/preview, trash actions, and one-click loading
  of JSON canvas files.
- Canvas Copilot now supports OpenAI-compatible tool calls for creating/updating nodes,
  connecting/deleting nodes, selection, and node execution when access mode permits writes.
  Canvas Agent can also create and delete node groups and comment boxes without deleting
  their member nodes.
- Copilot conversations support branching from the current history, and `/` opens enabled
  slash skills whose instructions are injected into the model system prompt.
- Home Composer submissions now queue a project-scoped prompt, enter Canvas, open the
  ChatPanel, and run through the canvas-aware Chat sender. The versioned handoff is
  claimed once and restored as a draft if navigation or reload interrupts sending.
- The shared RichEditor mention menu now follows the reference large-catalog
  contract: the `全部节点` section reveals 10 items at a time, appends another 10
  on keyboard or scroll progress, displays `(visible/total)`, searches label,
  category, node type, description, and aliases, and supports the reference
  `search-input` mode with `搜索标题筛选...` keyboard handling.
- Canvas mention catalogs now distinguish global conversation scope from node
  prompt slot scope. Connected image inputs are prioritized, only their marker
  contexts appear in the target Prompt, and an image node can reference markers
  on its own surface without exposing unrelated markers.
- Copilot attachments are stored as asset references in the conversation; image attachments
  are sent as multimodal inputs. Canvas Agent defaults to per-tool approval and supports an
  explicit automatic-execution mode.
- Skill directories now load `SKILL.md`/`skill.md`, persist directory handles, and index
  resource files. Source plugins are TypeScript-compiled and executed inside a network-
  disabled Web Worker with a dedicated tool runner.
- Enabled source plugins register their declared tools with Canvas Agent using namespaced
  function names; plugin execution remains sandboxed and follows the same tool-approval
  policy as native canvas tools.
- Prompt commands are now a persisted library with typed create/edit/delete, default
  restore, JSON import/export, and Composer Slash-menu integration.
- Responses models can opt into provider-native background execution. The Chat sender
  persists the response ID/status, polls queued/in-progress jobs to a terminal state,
  resumes the same provider task after reload without resubmitting, and stops it through
  an authenticated provider `POST /responses/{id}/cancel` request. Active and persisted
  runs now share the same cancellation semantics rather than only aborting local polling.
- Keyboard shortcuts are user-editable and persisted. Canvas commands, panel toggles, save
  actions, grouping, comments, collapse and split-connection mode read the configured
  bindings instead of hardcoded keys.
- Performance settings now control HUD visibility, automatic versus global render modes,
  canvas autosave enablement, and image-import compression thresholds/quality.
- API settings now persist independent Base URL/Key pairs for Standard, RunningHub,
  ComfyUI, and ByteDance channels while keeping the Standard channel backward-compatible
  with the existing global settings.
- A `src/platform/desktop-bridge.ts` adapter detects browser, Electron and Tauri hosts,
  exposes desktop capability flags, and drives native titlebar window controls when the
  host provides them. The About settings panel reports the active host and capabilities.
- `scripts/desktop-host-server.mjs` provides the persistent
  `uw-desktop-host.ndjson.v1` command process for a packaged Electron/Tauri shell. It
  correlates concurrent requests, bounds payloads, keeps the atomic Canvas workspace
  across commands, exposes its implemented command contract with `--contract`, and owns
  bounded atomic project-file, binary-media, directory, deletion, and media-probe
  commands.
- `npm run desktop:app` launches the real Electron host in `desktop/main.mjs`. It uses a
  sandboxed preload, custom titlebar controls, native dialogs/notifications/shell actions,
  the persistent host process, and automatically starts the built Next runtime when no
  external server is reachable.
- Electron also owns provider-backed Chat jobs through `desktop/chat-jobs.mjs`, including
  renderer-reload recovery, pending tool calls, tool-result continuation, cancellation,
  usage, and response IDs through the existing `nativeChatJobs` bridge contract.
- Electron advertises `nativeProviderCatalog` and resolves `/v1/models`-style catalogs
  through the local normalized model protocol before returning them to the renderer.
- Electron advertises `nativeMemoryTelemetry`; the memory HUD and cleanup panel receive
  real aggregate process working-set and system memory values from the Electron host.
- Video nodes now open a non-linear trim editor with start/end selection, real segment
  playback, MediaRecorder export, and creation of a linked WebM video node.
- The quick trim editor exposes fit, scale, position, opacity, rotation, and mirror
  controls. Its Canvas renderer applies them to exported video and carries them into
  full or smart timeline clips.
- Multi-selected video nodes can create a dedicated `剪辑时间线` node. The persisted
  timeline editor supports clip trimming, splitting, drag reordering, fade transitions,
  subtitles, gain, export settings, and sequential Canvas/Web Audio synthesis into either
  an overwrite result or a linked video node.
- The timeline source picker can import local video, image, and audio files directly,
  persist them into the asset repository, and place them on the appropriate base,
  overlay, or audio track.
- Timeline and single-video trim surfaces expose real local smart editing. Frame histogram
  sampling detects hard shot boundaries with adjustable sensitivity and minimum shot
  duration, then splits the persisted EDL into named shot clips without FFmpeg or provider
  credentials.
- Timelines now include independent video, image-overlay, and audio tracks. Overlay and
  audio clips can be positioned separately, trimmed, faded, and parameterized. Final
  composition runs through a bounded local FFmpeg route and emits H.264/AAC MP4 or
  VP9/Opus WebM, with browser-rendered Unicode subtitle overlays.
- Export settings include repeat-frame or optical-flow interpolation, target FPS, CRF,
  bitrate ceiling, format, resolution, fit, and mute. The route probes its final output
  and reports the actual frame rate and codecs.
- Video boundaries support executable crossfade, dissolve, horizontal wipe/slide, and
  circle-crop transitions. The persisted EDL overlaps adjacent clips by the transition
  duration and the FFmpeg route composes them with an ordered `xfade` chain.
- Audio clips render decoded waveform peaks and an in-clip draggable gain line. Gain changes
  update the same persisted clip used by inspection and final FFmpeg mixing.
- Timeline video and image clips persist contain/cover fitting, width, height, X/Y
  placement, opacity, 90-degree rotation, and horizontal/vertical mirroring. The live
  preview and FFmpeg export consume the same transform model.
- Video clips persist mirror, reverse, and detached-audio flags. The editor exposes active
  state controls and FFmpeg applies horizontal flip, reverse playback, and source-audio
  suppression/reversal through the same EDL.
- Video clips can freeze a playhead-selected source frame for the clip duration. Freeze
  state is persisted, reflected in preview, and rendered by FFmpeg before mirror, scaling,
  transitions, and overlays.
- Timeline video clips expose the reference right-click menu with Basic Edit (freeze,
  reverse, mirror) and detached-audio controls, matching the same persisted EDL flags used
  by the inspector and export route.
- Independent overlay/audio tracks support a reference `关闭间隙` context action on empty
  track space, shifting the next and subsequent clips left by the measured gap.
- Timeline editing has the reference floating tool rail: select/split tools, left/right
  selection, undo/redo, trim/split/delete, magnetic snapping, and timeline zoom, with
  A/B/[/]/Cmd+K/Cmd+Z/Cmd+Y/Delete keyboard bindings.
- A timeline node can persist multiple named timelines with active-tab switching, add,
  double-click rename, and guarded delete. Legacy single-timeline nodes migrate on open.
- Empty timeline rail space supports drag-box selection across tracks; clips intersecting the
  rectangle join the active multi-selection set, while a click without movement still seeks.
- Subtitle clips persist font, size scale, color, background opacity, position, alignment,
  and outline controls; the same style is rendered into the final FFmpeg composition.
- Stage nodes can retain multiple 3D asset references, and the Three.js stage viewer loads,
  spaces, frames and orbits the complete model set.
- Stage image backgrounds are uploaded into the asset repository and persist fit, scale,
  and X/Y controls behind the transparent 3D scene.
- Stage outliner objects can be duplicated or deleted. Duplicates receive independent
  asset-backed scene state, and deletion removes object-owned transforms, animation,
  IK, and camera/rail references.
- Stage can add a built-in `小白人` character backed by the packaged Xbot rig. Named
  and custom colors, the reference T-pose/standing/sitting/waving presets, and
  persisted custom pose create/rename/delete state survive Stage reopen.
- Stage cameras persist a 30mm-sensor lens model with linked FOV/focal length,
  reference aspect presets, output resolution, label controls, Main-camera state,
  first-person head binding, and node-owned world/local gizmo space.
- Parented Stage cameras now resolve local transforms through the camera hierarchy,
  reject cycle-forming parents, indent in the outliner, and can export a rendered
  preset view into a real connected image node on the canvas.
- A persisted Main-camera picture-in-picture view renders a live second WebGL pass,
  hides editor helpers, exposes pin/hide controls, and restores its visibility state.
- Stage scene objects now support persisted parent hierarchies through outliner drag
  and drop or the inspector, including local/world transform conversion, cycle
  rejection, depth display, duplication, and child-to-root cleanup on parent delete.
- Stage outliner objects also support independent instance names (`F2`), visibility,
  isolate-selected, and show-all controls without renaming the shared asset record.
- Stage skeleton rigs expose a real pose mode that attaches TransformControls to the
  selected bone, persists rotation offsets during drag, and exits with `Esc` without
  closing the Stage.
- Each Stage model can persist independent visibility, XYZ position, uniform scale and
  Y-axis rotation controls.
- The video editor exports both normal trimmed WebM clips and grayscale video produced by
  frame-by-frame Canvas processing plus MediaRecorder.
- Automation plans now track run count, last success, last error and last check; browser
  visibility triggers an immediate due check, overlapping runs are blocked, and the store
  enforces the 20-plan limit.
- Canvas HUD telemetry is isolated from the page so timer updates do not re-render the
  entire workspace.
- Settings has a nine-section shell. General settings is a small navigation container over
  six independently owned sub-sections.
- `src/lib/` contains shared domain types, IDs, hooks, API primitives, and the extracted
  model/workflow catalog.
- `src/styles/original-ui.css` is the extracted production visual baseline.
- `src/styles/tailwind.css` generates the utility variants used by the reconstructed components.
- `src/styles/replica.css` contains only new canvas, responsive, theme, and integration rules.
- `/projects` is validated against the live reference with the same six persisted
  projects at 1440x900. The shared global canvas islands are intentionally mounted
  only on Home; Canvas owns its own chrome and library routes do not inherit it.

## Reference Audit

`npm run audit:parity-suite` runs all visual/geometry audits sequentially and writes a
single report to `.audit/parity-suite/summary.json`. The latest run passed 12 audits in
68.2 seconds: Projects `0.999989`, Skills `0.988761`, Plugins `0.993457`, Automations
`0.999523`, Home `0.996807`, Canvas `0.994163`, populated Canvas `0.986129`, groups
`0.980731`, connections `0.990803`, comments `0.981540`, project Canvas `0.997010`,
and authenticated API settings `0.990060`.

`npm run audit:projects` launches isolated reference and replica pages, injects the
same six-project state, measures the heading, search, sort, and project-card
geometry, captures both screenshots, and enforces an FFmpeg SSIM threshold. The
current committed baseline is `0.999989`, with identical measured geometry and no
visible global tool islands on either Projects page.

`npm run audit:api-settings` seeds the same API key and custom Base URL into both
runtimes, opens Settings → API 配置, verifies the single-key field, provider-group
header, model-row geometry, and list resizer, then captures the authenticated editor
state. The current baseline is `0.990060` with a `0.99` enforced threshold.

`npm run audit:skills` opens the connector-backed reference and production Skills
page with the default built-in catalog, verifies the 73-card three-column grid,
category/filter geometry, and first-card contract, then captures both runtimes.
The current baseline is `0.988761` with a `0.985` enforced threshold.

`npm run audit:plugins` compares the reference and production Plugins empty state,
including the title information mark, natural-width tabs, market action, and the
full dashed empty surface. The current baseline is `0.993457` with a `0.99`
enforced threshold.

`npm run audit:automations` compares the default scheduled-task form and empty
list across both runtimes, including polling, form controls, action alignment,
empty copy, and capacity footer. The current baseline is `0.999523` with a
`0.995` enforced threshold.

`npm run audit:home` compares the empty Home composer, workspace/mode controls,
access/reasoning/model controls, recent-project card, and hidden global-island
state. The current baseline is `0.996976` with a `0.995` enforced threshold.

`npm run audit:canvas` compares the empty Canvas surface, HUD, left tool rail,
zoom island, and hidden top document-tab island. The current baseline is
`0.994099` with a `0.99` enforced threshold.

`npm run audit:canvas-populated` creates the same text node at `818,362` in both
runtimes and compares the full canvas, node frame, Prompt Dock, and editor.
Current scores are `0.985628 / 0.999286 / 0.988762 / 1.000000`.

`npm run audit:canvas-groups` creates the same two text nodes, multi-selects and
groups them in both runtimes, then verifies the group/title/toolbar geometry and
the project-connected run state. Current scores are `0.980128 / 0.971807`.

`npm run audit:canvas-connections` creates the same image-input → text workflow
and verified edge in both runtimes. Current SSIM is `0.990227` with identical
endpoints, Bezier path, stroke, and node geometry.

`npm run audit:comments` creates the same text node and uses the real `C`
shortcut in both runtimes. It verifies the node, comment, top title bar, label,
and action-dock geometry plus their computed styles. Current SSIM is `0.981089`
full-canvas and `0.972226` for the comment crop, with a `0.97` crop threshold.

`npm run audit:project-canvas` loads the same named project into both runtimes,
verifies the connected sidebar project/session row, project tab, Canvas surface,
  Run gating, and a same-coordinate text node. Current scores are `0.997029` for
the connected Canvas, `0.997881` for the sidebar crop, `0.986174` for the
project-populated Canvas, `0.985167` for the Prompt-ready Canvas, and `0.999286`
for both node frames.

## Data

The current implementation is a local research build:

- Projects, workspaces, conversations, skills, plugins, automations, and settings use
  versioned localStorage persistence with explicit legacy migration.
- Canvas workspaces and binary assets use IndexedDB. Canvas writes are debounced and
  serialized; legacy local canvas documents migrate automatically.
- Asset writes are serialized and propagate IndexedDB failures. Optimistic asset updates
  roll back when persistence fails instead of reporting false success.
- Model and workflow catalogs are imported from the extracted `config/app.default.json`.
- Chat and text nodes call a real OpenAI-compatible endpoint when an API key is configured.
- Image generation uses an OpenAI-compatible `/v1/images/generations` proxy and stores the returned image as a local asset.
- Without an API key, chat, text nodes, and media nodes use explicit local simulation.
- Canvas documents export to JSON and can be loaded back through the project panel.
- The original desktop bridge and native file-system APIs are not required by the reconstructed routes.

API keys stay in local browser storage and are sent only to the local Next route, which
forwards the request to the configured provider. The settings exporter omits API secrets
unless the user explicitly enables sensitive export.

Cloudinary credentials use the same local-route boundary. The signed media uploader
serves image, video, and audio references when a model requires a public URL.

## Run

```sh
npm install
npm run dev
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173).

```sh
npx tsc --noEmit
npm run build
npm run test:e2e
```

The development server is configured on `127.0.0.1:4173`. Playwright reuses an
already-running development server when available.
