# Parity Audit - 2026-11-11

This audit records evidence for the current practical parity baseline. It is not
a claim of complete 1:1 visual identity.

Updated: 2026-11-15.

## Verified Runtime

- `npx tsc --noEmit`: pass.
- `npm run build`: pass.
- Playwright: 288/288 checks pass on the production runtime using bundled Chromium,
  with one controlled retry available for UI-heavy tests. The latest full run
  completed in 7.0 minutes after the Electron native Chat-job regressions.
- `git diff --check`: pass.
- Route/API gates: Home `200`, Canvas `200`, empty generation task `400`.
- Unified visual suite: `npm run audit:parity-suite` passes 12/12 audits in
  `95.0s` and writes `.audit/parity-suite/summary.json`.

Latest suite metrics:

| Audit | Primary score |
| --- | ---: |
| Projects | `0.999683` |
| Skills | `0.996653` |
| Plugins | `0.999646` |
| Automations | `0.999523` |
| Home | `0.996972` |
| Canvas | `0.994074` |
| Populated Canvas | `0.994185` |
| Canvas groups | `0.992669` |
| Canvas connections | `0.994525` |
| Canvas comments | `0.993320` |
| Project Canvas | `0.996853` |
| API settings | `0.991871` |

## Evidence Added

- Shared Canvas node chrome now matches the reference idle node contract:
  bordered text/structure nodes use `1px rgba(255,255,255,.1)`, node-type glyphs
  use the measured 12px size, selection uses the reference type-specific glow,
  ports/floating actions are hover-only, and resize controls hide while the
  pointer is outside. The regression verifies border, hover opacity, and action
  semantics.
- Canvas action Dock visibility now follows actual pointer motion. Nodes created beneath
  a stationary pointer keep the Dock and transparent ports hidden; entering the node
  reveals them. Transparent ports remain clickable for direct connection starts.
  Populated Canvas whole-frame SSIM improved from `0.988912` to `0.994185`.
- The Canvas minimap now draws the reference-sized viewport rectangle even when it exceeds
  the 200x150 map, where canvas bounds clip it. Pixel regression requires the right
  viewport edge at or beyond x=165 instead of the previous incorrectly clamped edge.
- The compiled reference's node-type presentation rule is now explicit:
  image/video/audio inputs, image/video/audio generation, and 3D nodes use a
  borderless full-bleed body; text, Stage, timeline, route, and filmboard nodes
  retain the white-10 border. Selection rings and glow colors now follow the
  reference blue/pink/violet/amber/cyan map instead of a generic node color.
- Port activation is now distinct from node hover. Ending a connection drag on a
  port no longer opens the node action dock, matching the reference runtime.
  Canvas connection parity improved from `0.989468` to `0.994491`, and the
  selected media-node body regression verifies the full-bleed border and blue
  glow contract.
- Text-node action chrome now uses the reference assets and capability state:
  `T_文本拆分.png` at `30x30`, the `lock-keyhole-open` icon at 12px, the Kling
  provider mark at `12x12`, and a disabled split action when the text node has
  no content. The action icon model is shared by Canvas and Settings.
- API settings now preserve three measured reference structures: the navigation
  title uses the inherited 16px/500 white style rather than a 12px zinc override;
  the Base URL preset trigger contains only its label and disclosure chevron;
  and model rows use a 58px border-box height while expanding normally in the
  edit state. The drag handle uses the reference zinc-500 color. The authenticated
  API settings audit improved from `0.990060` to `0.991871`.
- Skills now use the reference page and card contracts: the 40px page gutter and
  full-width 1192px content column, `mt-2` zinc-400 subtitle, 16px search icon,
  `搜索名称、描述或分类` placeholder, reference installed-count typography, and
  visible/aria/title names sourced from `displayName` before falling back to the
  internal skill ID. The Skills screenshot audit improved from `0.988761` to
  `0.996653`.
- Plugins now reproduce the reference effective dark-theme cascade instead of
  applying the project workspace's `dark:` variants to the tab strip. The tab
  list uses the live `zinc-200` bottom border, the active item keeps the reference
  `zinc-900` underline and inherited `zinc-100` text, while inactive text remains
  `zinc-500`. The Plugins screenshot audit improved from `0.993457` to
  `0.999646` with identical measured geometry.
- The shared `Modal` now re-applies the document theme inside its `body` portal.
  This fixes the root cause behind dark-theme dialogs losing their `dark:` scope
  when they leave the workspace subtree. The plugin creator now uses the
  reference tab spacing/current-border contract, `zinc-200` editor text, 38px
  action rows, and icon-bearing validate/preview/install controls.
- The populated Canvas minimap now follows the compiled reference renderer:
  comment rectangles are drawn at the reference `0.18` alpha before nodes,
  while groups are intentionally excluded. The regression samples minimap
  pixels and fails if the persisted comment structure disappears. Canvas
  comments improved from `0.981519` full / `0.972226` crop to `0.989525` full /
  `0.998419` crop. Canvas groups remain at `0.992677` full / `0.997147` crop.
- Text Prompt Dock footers now preserve the reference Run content order:
  localized `Run` text first, then the play/loading/lock state icon. Model and
  Settings control geometry was already exact. The 360x162 Prompt Dock crop
  improved from `0.988834` to `0.999999`; populated Canvas, connected-project
  Canvas, and prompt-ready project Canvas now measure `0.988915`, `0.988852`,
  and `0.987465`.
- Multi-selection collapse regression creates three real canvas nodes, verifies
  the reference `折叠` island action, checks all three cards collapse to the
  64px card height, then verifies `取消折叠` restores every card to 280px.
- Node-group reverse-prompt regression creates two real image-input nodes in one
  group, enables Chinese/English distribution with a mocked structured model
  response, then verifies two model calls, two persisted reverse-prompt records,
  four linked text nodes, and four source-result edges.
- Group execution regression starts a delayed text-node group run, observes the
  toolbar transition from `整组运行` to `停止运行`, aborts the active nodes, checks
  the stop notification, and verifies every node returns to its previous idle
  state.
- Home Composer submission is verified as a real project handoff rather than a
  transcript rendered on the Home route: selecting a recent project creates a
  project-scoped conversation, persists the queued prompt, navigates to the
  Canvas route, opens ChatPanel, sends with canvas context, and clears the
  handoff only after the response is committed.
- A second regression seeds an in-progress handoff and verifies that reloading
  the Canvas restores the prompt into the ChatPanel input, clears the pending
  record, and reports the recovery instead of resending a duplicate message.
- Home recent-project selection is verified against the reference card
  contract: a single click marks `data-project-selected`, updates the Composer
  project context, and persists `selectedProjectId`; a double click navigates
  to `/canvas` with the selected project query. The workspace-domain migration
  maps legacy project-in-workspace IDs to the dedicated project slot without
  losing the project.
- Canvas task history is persisted and used by Seedance/Seed3D task panels.
- Camera pose is persisted per image node and injected into image prompts.
- Image edit operations send multipart source-image and mask data to
  `/api/image`, with local fallback when no API is configured.
- Image-generation nodes send connected image assets as edit references.
- Video nodes submit ByteDance tasks, poll task status, download generated media,
  and expose provider task IDs in the task panel.
- 3D nodes use the provider task lifecycle with subdivision and output-format
  parameters; generated GLB/GLTF files become canvas assets.
- Audio nodes support ByteDance task downloads and OpenAI-compatible speech
  output through `/api/audio`.
- Audio provider routes now distinguish MiniMax TTS, OpenAI-compatible speech,
  Suno task creation/polling, and ByteDance audio tasks.
- Video capture frame operations use the current video timestamp.
- Image comparison and panorama preview expose real interactive controls.
- Canvas dock button order and visibility are persisted by node type.
- Asset favorite/tag/hidden metadata persists through IndexedDB and the asset
  panel exposes real search, filtering, sorting, date grouping, and scale
  controls.
- Asset cards now download through a shared save contract. Filename sanitization,
  MIME/kind extension fallback, browser download, and the Electron/Tauri
  `dialog:select-path` + `filesystem:write-base64` path are covered independently.
  Multi-selected node downloads reuse the same contract.
- Uploaded node assets persist their source node and expose a focus action that
  selects the node and reuses the configured viewport focus padding.
- Project skills carry `projectId` and are filtered in Canvas Slash/Agent context.
- Runtime logs capture unhandled browser errors, node execution, diagnostics,
  and persistence failures; settings can inspect and export them.
- API and proxy connectivity checks call the server-side diagnostics route
  instead of displaying a toast-only placeholder.
- The packaged reference home screen is now reproducible at 1440x900 through a
  minimal connector and missing slash-command config shim. Measured titlebar,
  sidebar, project-card, and tool-island corrections are recorded in
  `2026-11-11-home-visual-audit.md`.
- Home Composer controls now match measured reference geometry for workspace,
  agent mode, access mode, reasoning, model, suggestion text, document tab, and
  the ChatPanel launcher. Canvas-only actions no longer leak into the home state.
- Empty Home now uses the reference missing WebP motion source, Folder/Sparkles
  workspace controls, Plus context action, BrainCircuit reasoning icon, provider
  logo model control, direct 28px create-project icon, and hidden global-island
  state. `npm run audit:home` reaches `0.996976` SSIM with a `0.995` threshold.
- The root document language now matches the reference `lang="en"` contract.
  Controlled DOM measurement changed the home H1 text run from `273.61px` to the
  reference `258.45px`. Projects/Skills/Plugins now use the reference medium heading
  weight and normal tracking, Settings uses the shared system-font contract, and the
  Composer uses measured system-font controls plus `#161616`/`#1a1a1a` surfaces.
- Production SSIM after the root typography correction: Home `0.972252`, Projects
  `0.969940`, Plugins `0.965809`, Automations `0.981665`, Canvas `0.988272`.
  Skills remains `0.911664` because the reference sample contains its known
  connector-error banner.
- The current empty-canvas audit records `0.994127` SSIM at a `0.99` threshold.
  The surface `168,32,1272x868`, HUD `1311,48`, left Asset/Chat tools at
  `199/364/408`, and zoom island `184,852,152.906x32` match. Empty-canvas top
  tabs remain in the DOM but are hidden, matching the reference.
- The populated-canvas audit creates the same text node at `818,362` and reaches
  `0.988915` full-canvas, `0.999287` node-frame, `0.999999` Prompt Dock, and
  `1.000000` editor-surface SSIM. Node/dock/editor geometry and placeholder
  contract are identical.
- The canvas-group audit creates the same two nodes and group in both runtimes.
  Group bounds/fill/outline, title label, toolbar geometry, and the disabled
  project-gated run button match. Scores are `0.992677` full-canvas and
  `0.997147` for the group crop.
- The canvas-connection audit creates the same image-input → text workflow and
  edge. Path endpoints, Bezier controls, white-50% 2px stroke, and node geometry
  match, with `0.994491` whole-canvas SSIM.
- A same-coordinate populated text-node production sample now measures `0.988915`
  full-canvas SSIM, `0.999287` for the node frame, `0.999999` for the Prompt Dock,
  and `1.000000` for the empty editor area.
- The final editor discrepancy came from two root causes: the optimizer used a
  generic `.group` hover and was activated by the outer node hover, while node
  editors lacked the reference `::before` placeholder. Both now use editor-scoped
  hover and the exact `Type '/' for commands or ask AI...` placeholder contract.
- The same-coordinate empty video-generation node now measures `0.973905`
  full-canvas, `0.999638` node-frame, `0.981160` Prompt Dock, and `0.984622`
  editor-surface SSIM. Its full-frame body uses the reference Video icon,
  gray-600 `NO VIDEO` label, and violet selected ring/glow.
- Video action isolation now matches the reference base contract: the action dock is
  hidden until pointer movement and measures `x=961, y=316, 134x38` with
  `视频画质增强 / 启用工作流模式 / 启用即梦模式 / Asset ID / 资产管理`.
  Asset-only edit/depth/capture/grid/task actions are appended only when a video
  asset exists. The current full-canvas video-node SSIM is `0.978465`.
- RunningHUB video enhancement is executable end to end. Shared server transport
  handles bounded binary upload, generative enhancement task creation, running/
  success/failed polling, output normalization, and CN/AI host validation. Canvas
  HD execution resolves the active RunningHUB key/site, downloads the output, and
  persists it as the node's video asset.
- The provider adapter also covers the reference MediaKit and KWJM contracts:
  exact fast/generative/standard endpoints, snake_case bodies, model-name checks,
  local Data URL/remote source passthrough, and `/api/v1/tasks/{id}` polling.
  Canvas HD prefers an explicit non-RunningHUB model override and falls back to
  RunningHUB upload only when no direct provider is configured.
- UW enterprise RH Upscale is now executable at the app/server boundary:
  `api.yukirito.com/v1/videos` multipart submission, MP4/100MB/3600s limits,
  duration rounding, reference metadata fields, task-ID normalization, and
  `/v1/videos/{id}` polling.
- Cloudinary settings now drive a real signed media-upload runtime. Image data
  uses `/image/upload`; video and audio use `/video/upload`; multipart fields
  match the reference `api_key`, timestamp, signature, and resource type
  contract. Sources are bounded to 10MB for images and 100MB for video/audio.
- Model-level media upload policy persists as `auto`, `base64`, or
  `cloudinary`. Canvas image/video generation share one resolver, and providers
  identified as public-URL-only receive Cloudinary URLs instead of local Data
  URLs. Image edit requests apply the same bounded media-source reader for
  remote or inline references.
- Video submission is now provider-aware. ByteDance, APIMart, generic v2,
  MiniMax direct, KWJM, and RunningHUB contracts own their endpoint paths,
  request bodies, status methods, task-ID shapes, errors, and output extraction.
  RunningHUB status recovery is POST-based, matching `/openapi/v2/query`.
- Persisted generation tasks retain provider and model identity. Task-panel
  refresh/resume uses the same provider contract and imports completed output
  without resubmitting the original generation request.
- RunningHUB Seedance 2.5 is executable through its reference token endpoint.
  Pure and production API regressions verify all three mode paths, media arrays,
  native-audio/last-frame/bitrate/seed/output controls, POST polling, and video
  selection when both video and last-frame image results are returned.
- Canvas video generation transports image, video, and audio assets through the
  same upload policy and provider request. The Seedance 2.5 frame-reference toggle
  is persisted in the canvas document and restored after reload.
- Seedance 2.5 advanced controls persist through `generation.videoAdvanced` and
  are verified across reload: native-audio off, high bitrate, MOV output, and a
  bounded integer seed all reach the saved canvas document. H3 frame mode maps to
  the reference first/last-frame endpoint only when requested; default media input
  remains multimodal.
- Reference-media slots are backed by actual canvas edges rather than display-only
  arrays. Production regression uploads an image into an upstream input node,
  connects it to Seedance 2.5, verifies the rendered slot, replaces the source
  image, focuses that source node, removes the input edge, and confirms the
  persisted edge count returns to zero.
- Multi-reference regression connects two image sources, verifies the grouped
  `参考图片` section, drags the second slot ahead of the first, checks the
  persisted `referenceOrder`, reloads the canvas, and verifies the visual order
  remains restored.
- Video-Dock mode regression verifies Seedance 2.5 switches between
  `全能参考` and `首帧/首尾帧`, persists the advanced fields, and restores them
  after reload. MiniMax H3 independently verifies `全能参考 / 首尾帧` persistence
  through `generation.videoAdvanced.framesMode`.
- Reference-slot regression verifies frame mode reports a 2-image limit, keeps the
  connected first image, and renders an explicit dashed tail-frame placeholder.
  Group counters use model limits (`30/10/10` for Seedance, `9/3/3` for H3).
- APIMart production API regression verifies Seedance 2.5
  `generate_audio=false`, `return_last_frame=true`, MOV output, and an integer seed
  reach the upstream request body.
- Provider cancellation regression verifies ByteDance sends a real `DELETE`
  request and returns `cancelled=true`; APIMart returns `501` because it has no
  verified remote cancellation endpoint.
- Production UI regression launches a real simulated ByteDance 3D task that
  remains `running`, opens the task panel, performs two-step cancellation, verifies
  the emitted `DELETE`, and observes the local `cancelled` state. Provider
  capability tests verify cancellation is enabled only for ByteDance.
- A long-running audio recovery regression persists a running audio task across reload,
  observes `interrupted`, forces the first refresh status response to `503`, verifies
  the task remains recoverable, resumes the same provider task ID, downloads an audio
  fixture, imports it as `audio/mpeg`, and restores the Canvas node without resubmitting.
- Provider terminal-state regression resumes a persisted 3D task whose provider reports
  `expired`, then verifies the panel and persisted ledger retain `expired` and the
  provider error instead of reverting to `interrupted`.
- Web trajectory regression seeds completed `web_search` and `web_fetch` events into a
  real conversation, opens the Canvas ChatPanel trajectory, and verifies source cards,
  external links, HTTP status, truncation, and continuation metadata.
- Global read-tool regression sends a URL-bearing prompt through the real Canvas Chat
  sender, verifies `web_fetch` is exposed to the model, intercepts the bounded fetch
  route, and confirms fetched text returns as a tool message before the final response.
- Global plugin-tool regression installs a source plugin, enables full automatic mode,
  sends through the Home ChatPanel, verifies the namespaced plugin definition reaches the
  provider, executes the real Worker tool, and confirms its result returns before the
  final answer.
- Global plugin approval regression switches to `询问`, verifies the tool-call dialog
  renders the namespaced tool and arguments, approves execution, and only then observes
  the Worker result and final provider response.
- Global conversation management regression opens history, creates and switches
  conversations, renames the active session, branches it, and verifies the same
  persisted chat store updates used by Canvas Copilot.
- Global attachment regression uploads a real PNG into the global ChatPanel, verifies the
  persisted removable chip, and confirms the provider request contains the corresponding
  image Data URL alongside the text prompt.
- Provider polling now matches the reference long-running contract: 720 attempts at a
  5-second interval. KWJM tolerates 12 consecutive `429`, `5xx`, timeout, or network
  failures, while other providers retain a bounded three-failure policy. A route
  regression returns an unknown KWJM status and verifies the API fails with
  `开物基模返回未知任务状态` rather than treating it as `running`.
- Provider-contract regression verifies Sora HD, Veo first/last-frame and
  multi-reference bodies, APIMart Kling mode mapping, and absence of internal
  orchestration parameters in upstream JSON. Video-menu regression verifies the Veo
- Native project regression asserts Canvas JSON uses
  `filesystem:write-text-atomic` followed by `filesystem:read-text`, while binary upload
  uses `filesystem:write-base64-atomic` followed by `filesystem:read-base64`. The mock
  host returns exact stored data, proving the client verifies the write before reporting
  success.
  multi-reference choice persists in the canvas document.
- RunningHUB Veo regression verifies the Lite/Fast/Pro route table, official and
  official-ultra suffixes, the Pro-official three-image reference endpoint,
  Lite first/last-frame fields, and provider-level rejection of unsupported
  references. The Canvas menu regression verifies the new Lite catalog model,
  Veo negative prompt, and numeric seed persist in the document.
- A production API-route test submits a RunningHUB Veo Lite start/end task, checks
  the outgoing camelCase request body, recovers through `/openapi/v2/query`, and
  normalizes the completed video URL.
- Kling UI regression verifies provider grouping, PRO mode, a bounded negative
  prompt, `0.72` CFG scale, native sound, multi-shot enablement, custom shot
  strategy, two timed prompt segments, and one element reference persisted in the
  canvas document.
- RunningHUB Kling 2.6 motion-transfer regression verifies the PRO-only controls,
  orientation toggle, original-audio persistence, motion-specific prompt
  placeholder, `1/1/0` media limits, and no overlap between the footer controls
  and GEN. Provider-contract coverage verifies the motion-transfer AI App
  `nodeInfoList` body and the separate Kling 2.6 Pro video endpoints.
- Conditional Kling O3 regression selects 4K, toggles multi-reference and
  original-audio state, switches to PRO to verify both controls disappear, then
  returns to 4K and confirms both states restore and persist in the canvas
  document.
- The same regression measures the O3 4K media zone as a two-column 12px grid,
  verifies the video and image headings/counters, and checks both dashed empty
  slots at exactly 48x48.
- Populated-zone regression connects two image inputs and one video input to O3
  4K multi-reference, checks `2/7` and `1/1`, verifies one-based badges, drags the
  image slots into a new order, confirms the persisted `referenceOrder`, then
  deletes image/video references and checks the regenerated empty states.
- DOM placement regression verifies the dual-column zone is outside
  `data-video-advanced` and inside `data-canvas-node-prompt-area`, with the
  `主提示词` label rendered directly below the zone.
- O3 prompt-details regression edits the Dock-level negative prompt, enables
  multi-shot, adds a timed prompt segment, adds an element reference, and verifies
  DOM placement plus all persisted fields. The existing non-O3 Kling advanced
  editor regression remains passing.
- Geometry assertions cover the 12px flex gap, 6px negative heading/editor gap,
  8px card radius, 10px card padding, and at least 80px prompt editor height.
  Regression activates add actions from the footer controls and confirms their
  resulting cards appear in the Dock body.
- Footer regression verifies O3 has no standalone resolution button, keeps the
  settings trigger after duration/ratio, hides add-segment until multi-shot is
  enabled, and preserves left-to-right control order through add-object.
- Provider-gating regression starts with the default Comfly channel, verifies no
  O3 4K mode/Prompt Details/add actions and a generic Kling negative-prompt field,
  switches persisted settings to RunningHUB, reloads the canvas, and verifies the
  special O3 surfaces appear without losing the persisted node/model.
- Comfly O3 regression measures the 288px generic Kling settings shell, 12px
  content padding, default negative prompt, 0.05 CFG step, and default-off sound
  state before switching to RunningHUB.
- Provider-contract regression verifies APIMart Kling `multi_shot`, `shot_type`,
  `multi_prompt`, `element_list`, `audio`, and reference-video
  `keep_original_sound` mapping, rejects a custom prompt plan whose duration does
  not equal the selected duration, and verifies the RunningHUB O3 4K
  reference-to-video endpoint/body.
- MiniMax H3 regression verifies APIMart first/last-frame and multimodal bodies,
  `768P/2K` normalization, `5-15s` and `9/3/3` media guards, RunningHUB
  mode selection and output-resolution normalization, and the unified
  `/v1/videos` multipart
  request. A production API-route test intercepts the actual outgoing
  `multipart/form-data`, checks repeated `imageUrls`/video/audio text fields,
  recovers through `/v1/videos/{id}`, and reads the completed `resultUrl`.
- Media-format regression verifies PNG images, MP4 extension fallback for generic
  binary responses, audio MP4 support, and rejection of SVG and executable content.
- The reference-slot UI regression also replaces a valid image with SVG, verifies
  the inline unsupported-format warning, then restores a supported PNG before
  continuing with focus and removal checks.
- Reference-slot geometry regression verifies the source-derived 48x48 thumbnail
  size, flex row, 6px gap, one-based badge, and grouped limit counter. The warning
  assertion moved to the reference container-level `1 条提示` surface while
  retaining the detailed MIME message in its tooltip.
- Capability regression verifies Seedance 2.5 `30/10/10`, frame-mode `2/0/0`,
  H3 `9/3/3`, Veo image-only limits, and Kling Omni `7/1/0`. A production Canvas
  case connects image and audio inputs to Kling Omni and verifies the image group
  limit updates to seven while the audio group is replaced by an explicit
  unsupported-media warning.
- Composer input is now a `contenteditable` rich-editor surface matching the
  reference `div[data-rich-editor="1"]` contract, 770x72 geometry, and 16px/26px
  typography. Controlled value synchronization, IME composition, plain-text
  paste, multiline input, and Cmd/Ctrl+Enter share one component across Home and
  ChatPanel.
- Canvas context and attachments now render as reference-style inline atomic
  chips inside the RichEditor. Chips are `contentEditable=false`, use the measured
  22px/11px/600 contract, expose node-kind data attributes, and remove the same
  persisted `contextRefs`/`attachments` records used by chat context assembly.
- RichEditor copy emits bounded reference tokens, and paste restores matching
  references as atomic chips. Unknown tokens fall back to their display label,
  so copied prompt text never exposes unresolved internal node IDs.
- Canvas RichEditor now exposes the reference `Mention 引用` menu on `@`.
  CanvasPage passes an unreferenced node catalog, filtering stays inside the
  editor, and keyboard/mouse selection inserts an atomic chip plus persisted
  conversation context.
- Large-catalog regression seeds 35 canvas nodes, verifies the first page
  renders 10 entries with `(10/35)`, advances keyboard selection beyond the
  boundary to reveal `(20/35)`, and selects item 11 as an atomic reference.
  A second query filters directly to `CatalogNode27` and inserts the matching
  chip. The menu search covers label, chip label, description, node type,
  explicit search text, and image/text/marker/audio/video category aliases.
- Slot-scope regression seeds two image sources with separate markers plus an
  image-generation target connected to only source A. The target Prompt shows
  `主体A` and excludes `主体B`; source A's own Prompt can reference its own
  marker while still excluding the unconnected source's marker.
- Image nodes now persist normalized marker rectangles from the real marker-mode
  image surface. Markers survive reload, appear in the `标记` mention group, and
  round-trip `[[marker:nodeId:markerId|label]]` chips while storing `markerId` in
  conversation context.
- Project file I/O now includes binary writes. The project-files dialog uploads
  files into the active directory, and desktop regression verifies the
  `filesystem:write-base64` path, MIME and complete payload. Timeline exports use
  the same repository to materialize finished media under `Content/Exports`.
- Project file reading distinguishes text from binary content. Desktop
  `filesystem:read-base64` and FSA data URLs feed inline image/video/audio
  previews plus a download action; production regression uploads a PNG through
  the dialog and verifies the rendered preview/link.
- Project landing-page content starts at the measured x=200 position. Top action
  order, search/sort widths, 40px grid/list controls, and empty-state placement
  are covered by a viewport regression.
- Project cards expose the reference grid `16:10` and list `64x48` cover
  geometry, Canvas deep links, and direct `从最近项目中移除` semantics.
  Regression seeds a persisted project, measures both layouts, removes the
  recent record, and confirms no on-disk deletion is implied.
- Project cover regression mocks the native electron bridge and verifies the
  exact `filesystem:read-base64` request for `<project>/cover.jpg`, then renders
  the returned binary as the card cover without changing either layout.
- Home recent-project regression seeds four projects with different open times,
  verifies only the newest three render beside the create tile, checks their
  descending order, and confirms each card requests and renders its root cover.
- Project search/sort regression uses the reference native select, verifies the
  clear-search action and no-match state, and checks the visible project count
  copy after filtering.
- Browser directory fallback regression removes `showDirectoryPicker`, clicks
  `打开文件夹`, verifies an explicit transport-unavailable toast, and confirms
  the create-project dialog remains closed.
- Home regression uses the same fallback and verifies the page remains at `/`
  instead of navigating to the unrelated project-creation route. The shared
  opener owns desktop selection, FSA handle persistence, and error reporting.
- Desktop new-project regression selects a directory, verifies name/path
  autofill, creates the persisted project card, and checks the exact root,
  `Workflow`, `Workflow/Backups`, `Content`, and `Config` directory commands.
- Browser cover regression creates an OPFS directory and `cover.jpg`, stores the
  actual structured-cloneable directory handle in IndexedDB, then verifies the
  Projects card renders the resulting data URL without requesting new permission.
- Browser new-project regression returns a real OPFS handle from the picker,
  creates the project, verifies `Workflow/Backups`, `Content`, and `Config`, and
  reads the persisted directory handle back from IndexedDB.
- The same regression opens the identical OPFS directory again and verifies the
  project-card count remains one through real handle identity comparison.
- Populated project-grid regression seeds six projects and measures five columns
  at 1440px plus two columns at the narrow breakpoint.
- The repeatable `npm run audit:projects` comparison injects the same six projects
  into the live reference and production replica, then measures heading
  `200,68,45.703x32`, search `200,128,320x40`, sort `528,128,166x40`, and the
  first card at `200,192,228.797x205.75` on both runtimes. FFmpeg SSIM reaches
  `0.999989`, and neither Projects page exposes a visible global tool island.
- Root causes corrected during that audit were scoped global-island mounting,
  the project grid’s 24px top gap, the native sort contract and 166px width,
  borderless 5% filter surfaces, 18px/1.6 sidebar icons, the active view ring,
  `gray-400` placeholder text, `LayoutGrid`, the folder card fallback icon, and
  the natural-width header actions.
- Skills landing-page content starts at the measured x=208 position. Heading,
  right-aligned refresh/install actions, category/search/source/status rows, and
  control dimensions are covered by a viewport regression. Source and status now
  use the reference native selects, including the `bundled` source value and the
  visible ordered option sets.
- The default Skills catalog now contains the reference 74 public records, with
  the internal `uw-canvas-operations` record hidden and all five `devOnly`
  records excluded. The 73 visible built-ins are seeded once through a versioned
  store migration and loaded as a domain-only async catalog chunk.
- Skills cards now use the reference 32px artwork tile, 15px title, three-line
  14/20px description, 148px minimum height, 16px radius, and three-column
  `389.33x148` grid. Clicking a card opens the persisted enable/delete detail
  surface with the reference `对话框` contract.
- Built-in embedded resources are retained in the generated catalog and expanded
  by the shared skill runtime before Chat/Canvas injection. The extraction is
  reproducible with `npm run extract:skills`.
- The populated Skills screenshot audit reaches `0.988761` SSIM with a `0.985`
  enforced threshold; all measured top-level and first-card geometry matches the
  reference.
- Plugins landing-page content starts at x=208. Creator action, 34px tab row,
  empty heading, and market button geometry are covered by a viewport regression.
  The installed-empty state now also owns the reference 1192x458 dashed container
  and inline runtime/MCP capability row.
- The Plugins title now includes the reference subtitle information mark that
  defines the measured `162.922px` title width. Tabs use natural content width,
  and the create/market actions use the reference 12px radii without an extra
  action wrapper.
- A reproducible Plugins screenshot audit reaches `0.999646` SSIM with a `0.99`
  threshold and matching heading, subtitle, tab list, empty surface, market
  button, and capability-row geometry.
- Automations page uses the measured 832px container, two-column title/type row,
  34px inputs, full-width task content, and reference action/scheduled positions.
  Schedule type now uses the reference native five-option select rather than a
  custom popover. Input, select, and textarea dark surfaces now share the
  reference white-4% fill, `zinc-200` text, and compact vertical padding.
- A reproducible Automations audit now verifies the title/description, polling
  label, `388,140,832x356` form, all controls/actions, empty copy, and capacity
  footer with SSIM `0.999523` at a `0.995` threshold.
- Settings overlay uses the measured 800x800 panel, 188px navigation, top-right
  close, 40px primary items, and 28px General sub-tabs.
- Settings Interface uses the measured full-width theme row, 44x24 switches,
  left-aligned segmented choices, full-width window-size controls, and config
  action positions.
- Performance settings use the measured full-width mode card. Save interval,
  reference-total compression limit, and per-image compression limit are exposed
  as editable persisted controls.
- Multi-selection now uses reference selection-bounds positioning and exposes
  add-to-chat, group, and download-all actions above the selection.
- Node groups now use the reference 40px side/bottom and 80px top padding,
  persisted color/outline, inline title controls, centered group actions,
  membership actions, and collapsed group cards.
- Comment boxes now use the reference 50px margin and 36px title-bar geometry,
  support title/style/membership actions, and drag member nodes with the box.
- The repeatable comment audit creates the same `818,362` text node and uses a
  real `C` keypress in both runtimes. Node `420x280`, comment `520x416`, title
  bar `520x36` at the comment top, title label, and `166x38` action dock all
  match exactly in geometry and computed styles. Initial comments keep the
  1px/20% outline; clicking the title bar adds the 2px/60% selected outline.
  Current SSIM is `0.989525` full-canvas and `0.998419` for the comment crop.
- The project-connected Canvas audit now uses the real project load flow against
  the reference connector and the same project record in the replica. Sidebar
  `168x868`, project row `8,325,152x34`, folder control `16,332,16x20`,
  new/more controls at `102/128`, empty sessions `24,359,136x28.5`, project tab
  `229,47,122.469x28`, and surface `168,32,1272x868` all match exactly.
  Current SSIM is `0.996967` full-canvas and `0.997881` for the sidebar crop.
- The same connected audit creates a text node at `818,362`, verifies the node
  and Run control geometry, and reaches `0.988852` project-populated Canvas and
  `0.999287` node-frame SSIM.
- Run gating is now measured at both ends of the reference state machine. With a
  project and Pro but an empty Prompt, both Run buttons are
  disabled with an empty title. Filling the same Prompt enables both buttons
  without changing the `1126.922,783,68.078x27` Run geometry. Prompt-ready SSIM is
  `0.987465` full-canvas and `0.999287` for the node frame.
- Alignment now uses the selection's outer edges and supports horizontal and
  vertical distribution through the `Alt+A` menu.
- Stage editing now uses a full-screen body portal with the reference 320px
  outliner/inspector sidebar, 150px asset dock, 28px status bar, viewport tool
  rail, grid toggle, thumbnail capture, and real Three.js gizmos.
- Stage cameras are node-owned entities with persisted name, parent camera,
  position, target, FOV, aspect, lock state, and active-camera selection.
  Current-view capture, activation, deletion/reparenting, and scene-view
  restoration are wired through the canvas document store.
- Empty-canvas visual regression now verifies the reference 30px dark dot pattern,
  the minimap's `rgb(6,6,7)` surface, weak texture, 8% white viewport outline, and
  the `rgb(27,27,28)` sidebar background in addition to their existing geometry.
- Camera timelines persist duration and keyframes with position/target/FOV and
  linear or ease-in-out interpolation. The Stage bottom dock supports time-rail
  scrubbing, keyframe capture/drag/delete, and play/pause camera preview.
- Object timelines persist per-asset duration and transform keyframes with
  position, XYZ rotation, scale, visibility, and easing. The same dock supports
  object-track capture, scrubbing, keyframe editing, and playback preview.
- Active Stage cameras can follow a model with persisted world offset, damping,
  and look-at behavior. The render loop tracks live object movement, while camera
  timeline authoring suspends the constraint to avoid competing transforms.
- Stage camera rigs also support damped look-at target switching and polyline path
  cameras with speed, loop, and optional model tracking. Render-loop telemetry
  exposes the current constraint type, camera transform, and rail progress.
- Path rigs support Catmull-Rom spline sampling, persisted tension, and optional
  model-bounds avoidance with collision telemetry.
- Path rigs now support hand-authored cubic Bezier handles per point with direct
  XYZ editing and arc-length segment sampling.
- Path avoidance now supports raycast collision resolution with configurable radius
  and telemetry, retaining bounds lifting as a fallback.
- GLTF animation clips drive per-model AnimationMixers with persisted clip selection,
  play/pause, speed, and loop behavior.
- GLTF clips support a persisted primary/secondary blend layer with weighted
  AnimationActions and live blend telemetry.
- Conditional animation sequences persist ordered clip steps and support
  clip-end, first-loop, and elapsed-time triggers. Each step owns play count,
  speed, fade-in, optional secondary blending, and live step/completion telemetry;
  whole-sequence looping is supported.
- GLTF Bone hierarchies expose persisted additive pose offsets per bone, applied
  after AnimationMixer updates and verified against the reference Xbot model.
- Basic CCD IK constraints persist target, chain length, iterations, and enabled
  state, with post-mixer solving and live error telemetry.
- Advanced CCD controls include persisted pole targets, per-axis joint limits, and
  target lock state.
- IK supports a persisted fixed-height foot-plant target and exposes active
  foot-plant telemetry.
- IK self-collision avoidance persists collision radius and iteration count,
  computes closest points between non-adjacent skeleton segments, applies bounded
  away-rotation corrections to the nearest chain joints, and exposes residual
  collision plus correction telemetry. Degenerate/parallel/collinear segment
  geometry is independently covered.
- Stage transform snapping persists enable state, translation step, rotation
  angle, and scale step. Values are normalized, applied through TransformControls,
  exposed in telemetry, and restored when the Stage is reopened.
- Stage select mode supports click picking, additive outliner selection, and
  projected-bounds drag-box selection. Multi-model selections attach a shared
  pivot to TransformControls and persist XYZ rotation plus uniform scale for all
  selected models.
- Stage outliner object lifecycle regression duplicates a loaded GLTF model,
  verifies the `副本` object raises the outliner count to `2`, deletes it, verifies
  the count returns to `1`, and confirms the original model remains selectable.
  Cleanup removes object-owned transforms and animation state while clearing any
  camera follow/look-at or rail target that referenced the deleted object.
- Stage character regression adds the built-in `小白人`, waits until the real Xbot
  rig is loaded and appearance state is applied, selects the reference mint color,
  applies `挥手`, saves and renames a custom `Kickoff Pose`, duplicates and deletes
  a character instance, and verifies the selected color and custom pose still
  restore after closing and reopening the Stage.
- Pure Stage character coverage verifies the exact six-color palette, the four
  built-in pose labels and rotations, the default T-pose character factory, and
  deep-cloned pose arrays during duplication.
- Stage camera regression adds a real mannequin and camera, marks the camera as
  `Main`, verifies linked 60° FOV / 26mm focal conversion, switches to a 50mm lens,
  selects `4:3` and `1080×1920`, edits label geometry, binds the camera to the
  Xbot head, and verifies live first-person telemetry.
- The same regression toggles a character into local gizmo space, verifies the
  `V` world/local shortcut and `Space` mode cycle, then closes and reopens the
  Stage to confirm Main, lens, ratio, resolution, label, head binding, and gizmo
  space all persist.
- Pure Stage camera coverage verifies the reference aspect/resolution lists, the
  30mm sensor conversions, ratio labels, and bounded custom resolution values.
- Stage camera hierarchy regression creates a parent and child camera, localizes
  the child under its parent, activates it, verifies local values survive reopen,
  opens the `预设机位` dock, exports the current view, and confirms a new connected
  image node with the exported camera title appears on the canvas.
- Main-camera regression also verifies the live picture-in-picture canvas produces
  non-empty PNG pixels, can be hidden and restored through the pin controls, and
  keeps its persisted visibility state while other camera settings are exercised.
- Pure hierarchy coverage verifies parent-space world resolution, localize/world
  round trips, hierarchy depth, and rejection of cycle-forming parents.
- Stage object hierarchy regression adds two real characters, drags the second onto
  the first in the outliner, verifies localized transforms and depth indentation,
  checks that the parent cannot be reparented under its descendant, closes and
  reopens the Stage, then deletes the parent and confirms the child returns to the
  scene root.
- Pure Stage object hierarchy coverage verifies scale/rotation/translation world
  composition, localize/world round trips, depth, and cycle rejection without a
  static Three.js dependency.
- Stage object editing regression verifies F2 instance rename, independent visibility
  hide/restore, isolate-selected hiding unrelated objects, show-all restoration, and
  rename/hierarchy persistence after Stage reopen. The batch isolate path caught and
  now guards against stale-snapshot overwrites by merging each transform into current
  document state.
- Mannequin regression enters Stage pose mode, verifies the rotate gizmo and pose
  status surface, switches to `mixamorigRightArm`, and confirms `Esc` exits pose mode
  while leaving the Stage editor open.
- Repeated `置入导演台` operations merge into an unambiguous existing Stage node
  instead of silently multiplying scene nodes.
- Automation plans use the reference `after / every / daily / weekly / cron`
  discriminated schedule union. A shared parser owns validation, next-run
  computation, due checks, status, and human-readable labels.
- The reference UI contract is now explicit: native polling checkbox, conditional
  schedule controls, no per-plan edit/pause actions, plain-text empty state,
  summary-only plan rows, and the plugin capacity footer. Production geometry covers
  both empty and populated states.
- Manual checks evaluate only due plans, matching the reference runner. One-shot
  plans transition to ended after a run; malformed time/cron plans remain saved but
  inactive rather than being presented as runnable.
- Plans persist in version 3 of `uw-next-automations-domain`. Hydration migrates the
  prior scalar domain and reads the reference
  `uw.plugin.uw.schedule.items.v1` plus settings collection without clearing
  unrelated localStorage domains.
- Automation `enabled` and `maxItems` are built-in plugin settings shared by the page,
  runtime, desktop host reconciliation, and plan-retention boundary.
- The production automation focus suite now covers six pure schedule/settings checks,
  form/card geometry, legacy migration, desktop scheduling, due execution, and Agent
  Team linkage (`11/11` passing).
- The 1440x900 Automation route SSIM improved from `0.930119` to `0.959619`.
- API settings can synchronize OpenAI-compatible model catalogs per channel.
  Discovered models persist in `uw-next-model-catalog-domain`, appear in Composer,
  and route chat requests through the owning channel endpoint and key.
- Settings hydration now normalizes legacy global API fields against the standard
  channel so older persisted configurations cannot split the endpoint used by the
  settings UI and chat runtime.
- The asset database now uses a second object store for nested folders. Folder
  rename, recursive delete, and drag-to-folder moves update folder and asset paths
  transactionally and restore across reload and global/canvas asset surfaces.
- Canvas workflows can be packed into versioned workflow assets containing selected
  nodes, internal edges, groups, and comments. Re-import remaps all structural IDs
  and creates a new editable copy.
- Chat context compaction estimates weighted text and image cost, preserves recent
  turns, persists a compact-boundary checkpoint, and rebuilds later requests from
  that boundary. `/compact` exposes manual compaction.
- Chat runs persist running/completed/failed/interrupted status. Stale running
  requests are recovered after reload and append an explicit conversation message.
- Chat runs now propagate AbortSignal through provider and tool rounds, expose a
  stop control on all primary chat surfaces, persist cancelled status, and retry
  transient network/429/5xx failures with bounded exponential backoff.
- Durable desktop Chat jobs use the typed host probe/start/get/cancel contract,
  persist `nativeJobId` and provider identity on `ChatRun`, bypass `/api/chat`
  for no-tool requests, and survive reload. Production regression starts a second
  native job, reloads before completion, observes the same job ID, and restores
  the completed assistant message without duplicate consumption.
- Tool-enabled host jobs use `supportsTools`, a Canvas conversation executor
  registry, and `chat:submit-job-tool-results`. Pending calls are converted through
  the same bounded tool-result spill path as in-app Agent rounds. Results are
  persisted on `ChatRun` before submission so a failed handoff can be retried after
  reload without executing the Canvas operation twice.
- Host session events now round-trip through `chat:list-events` and
  `chat:append-events`. Regression seeds one external host tool event and one interrupted
  local run; startup merges the host event, recovery adds interruption/message events, and
  the mirrored host payload contains both `message-assistant` and `run-interrupted`
  without duplicate IDs.
- Chat model definitions now retain the reference `chatApiFormat` metadata.
  Responses models route through `/v1/responses` with converted message, image,
  tool-call, tool-result, and function-tool payloads. Response text, function calls,
  usage, cached tokens, and Provider response IDs are normalized back into the shared
  Chat contract.
- Production regression performs a real Responses mock round trip against the Next
  route and verifies the default `DeepSeek Flash` UI sender emits
  `apiFormat: "responses"`. Chat Completions fixtures explicitly select a
  Chat-Completions model so both protocol paths remain independently covered.
- Responses storage now follows the reference modes. `auto` stores and uses
  `previous_response_id` after the first response, `on` stores stateless starts, and
  `off` always sends the full input with instructions. Continuations trim to the
  latest user input or tool output and persist `Conversation.lastResponseId`.
- Regression covers two user turns with response-ID propagation, a tool-call round
  whose next request contains only the new function-call output, the explicit `off`
  mode, and desktop host jobs carrying the continuation ID.
- Native Anthropic Messages production regression verifies the `/v1/messages`
  endpoint, `x-api-key` and `anthropic-version` headers, system/message/image
  conversion, tool-use blocks, tool-result blocks, `input_schema` tools,
  `max_tokens`, usage/cached tokens, and returned tool calls. Additional coverage
  verifies official-host and `/anthropic` path detection, explicit protocol
  override precedence, persisted per-model protocol selection, shared Chat sender
  routing, and text/tool-use SSE parsing.
- Native Gemini protocol selection is centralized in the shared Chat API contract.
  The official Google host and Gemini model names select native `generateContent`
  automatically; proxy endpoints remain OpenAI-compatible unless a model explicitly
  opts into native Gemini.
- Native Gemini request conversion covers system instructions, text and image parts,
  function declarations, assistant `functionCall` history, tool `functionResponse`
  output, and generation temperature. Response parsing restores text, function calls,
  usage, cached-content tokens, and response IDs.
- Production regression verifies the exact query-key endpoint, absence of bearer
  authorization for Google native requests, inline image conversion, response
  normalization, UI protocol propagation, and a complete native Gemini tool round.
- Chat Completions, Responses, and Gemini now share an SSE parser with protocol
  specific normalization. Chat Completions aggregates fragmented tool arguments,
  Responses handles output-item/function-argument/completed events, and Gemini
  handles candidate text/function-call chunks.
- Streaming assistant messages are inserted on the first delta and updated in place.
  Upstream servers that return JSON despite `stream:true` continue through the
  existing normalized JSON fallback.
- Production regression proves a delayed Chat Completions SSE renders text before
  the stream closes and verifies raw Responses/Gemini streaming endpoints and request
  bodies.
- Desktop memory telemetry uses `get_webview_memory_snapshot` with camel/snake byte
  normalization and a real `performance.memory` JS Heap snapshot.
- Performance settings persist HUD visibility, automatic cleanup, and a clamped
  1-4 GB threshold. Browser-only mode shows WebView2 memory as unavailable.
- Manual and automatic cleanup dispatch the reference runtime cleanup event, optionally
  run Chromium GC, re-sample before/after values, defer while Chat/generation work is
  active, and apply a 60-second cooldown.
- Production regression verifies host memory rendering, system-memory display,
  threshold persistence, manual cleanup toast/log evidence, Canvas HUD restoration,
  and reload persistence.
- Provider catalog discovery now normalizes OpenAI, Gemini, Anthropic, and Ollama
  response schemas without assuming every endpoint returns `data[]`.
- Native Gemini uses query-key authentication, Anthropic uses `x-api-key` with the
  required version header, and OpenAI-compatible/Ollama retain bearer auth where
  configured.
- Electron/Tauri hosts advertise `nativeProviderCatalog` and can serve
  `models:list-catalog`. API settings use a supported host result as authoritative and
  fall back to `/api/models` only when the native path is unavailable.
- Production regression verifies all four schemas/endpoints, auth headers, secret
  masking in returned endpoints, native host precedence without a server route call,
  persisted discovered models, and routed Chat through an OpenAI-compatible catalog.
- Stage reopen no longer lets a stale camera ID suppress model selection. The Stage
  renderer is capped at 30 FPS and telemetry DOM writes are throttled to 10 Hz.
- Plugin manifests and user capability grants are separate persisted state. Grants
  can be toggled per capability, are required before manual execution, are cleared
  on plugin replacement/removal, and control which plugin tools reach Canvas Agent.
- The built-in plugin view exposes bundled runtime readiness and native dependency
  status instead of a placeholder empty state.
- Desktop dependency regression advertises `nativePluginRuntime`, blocks every
  `/api/plugins/dependencies` request, probes a missing FFmpeg state, requests a
  Homebrew install plan, runs `plugin:run-dependency-install`, and observes the detail
  surface switch to ready paths/versions. Package-manager work therefore stays on the
  desktop host instead of the Next web process.
- Performance settings report browser quota/usage, IndexedDB assets/folders,
  localStorage bytes/keys, generation-task cache size, and configured cache-limit
  pressure. Generation task cache can be cleared independently from user assets.
- Depth actions use `/api/depth` with a configured Provider endpoint, model, source
  frame, and output format; the proxy accepts JSON or binary depth results. Missing
  configuration is explicitly reported as brightness approximation rather than
  neural depth.
- Full-video depth actions sample nine frames, infer each sequentially, blend
  low-gradient changes with the previous frame while preserving depth edges, and
  create connected, persisted image nodes for the stable sequence.
- Provider and local depth regressions now verify a real WebM depth-video asset is
  created and connected to the source video node, in addition to nine persisted
  stabilized PNG frames.
- Local monocular depth is available without Provider credentials through
  `/api/depth/local`, Depth Anything V2 Small, quantized ONNX, a mirror-defaulted
  model host, disk caching, and one batch request for up to 24 frames.
- Interrupted generation records with a persisted ByteDance provider task ID expose
  a recovery path that polls the original task, downloads its completed file, and
  fills the current node. A regression verifies that no replacement task is created.
- Stage cleanup now disposes scene geometries, materials, textures, animation
  mixers, controls, and the WebGL context before removing the editor portal,
  preventing GPU resource accumulation across repeated Stage sessions.
- Stage shell regression uploads a real PNG background, verifies fixed preview and
  controls, changes contain fitting/scale/position, closes and reopens the Stage,
  then confirms all persisted background values restore while the 3D scene remains
  transparent over the image.
- Project-directory backups now have a complete tested lifecycle through a real
  OPFS/FSA directory handle: immediate loading state, timestamp/size listing,
  manual creation, JSON restore with assets, and deletion.
- Plugin Worker execution uses a 30-second budget across heavy-load host RPC tests.
- Persisted generation `running/queued` tasks reconcile to `interrupted` on startup,
  canvas nodes leave stale running state, and task panels expose retry through the
  normal node runner.
- External asset libraries use persisted FSA directory handles, recursive scanning,
  per-library path deduplication, IndexedDB asset import, and removable bindings.
- Asset bulk selection can mix files and folders and applies add/remove tag
  operations to their respective persisted stores.
- Asset soft deletion preserves previous folder identity, supports recycle-bin
  listing, restore, permanent purge, and empty-trash behavior.
- Recycle-bin retention is configurable through `trashRetentionDays`. Startup
  cleanup removes only trashed assets beyond the configured age, and `0` disables
  expiry.
- Asset mutations now commit to IndexedDB before updating visible store state, so
  immediate reloads cannot restore uncommitted optimistic rows.
- Folder covers persist a contained image asset, monotonic revision, updated
  timestamp, and thumbnail restoration across reload.
- Desktop adapter detection now performs a real host version/IPC probe, reports
  latency and failure state in About, records the result in runtime logs, and keeps
  Tauri/Electron titlebar window controls on the actual host IPC path.
- Native shell regression verifies initial dark and subsequent light theme transitions
  reach `set_title_bar_theme`. It also uploads a real image-input PNG, probes a connected
  Blender host, and verifies the bounded Base64 frame plus node ID reach
  `blender:send-livelink-image`.
- Desktop command-contract regression exercises five additional host channels: select
  path, open path, schedule background task, cancel task, and show notification.
- Desktop automation regression creates a plan in a Tauri host, verifies host scheduling
  and persisted task identity, pauses/re-enables it, and confirms cancellation/replacement
  plus deletion cancellation.
- Native-project regression selects a Tauri directory, opens it as a project, navigates to
  Canvas, writes the project file through host IPC, verifies JSON content, and browses the
  project root through native directory listing.
- The same regression creates a desktop backup and verifies explicit backup deletion is
  routed through `filesystem:move-to-trash`.
- Desktop asset-library regression selects a native directory, verifies recursive host
  listing and base64 image reads, then confirms path deduplication, MIME metadata, and
  persisted imported asset state.
- Desktop skill regression selects a native directory, reads frontmatter plus nested
  resources through host IPC, and verifies the skill and resource snapshot persist without
  retaining an FSA handle.

- Standard API settings now match the measured reference channel-tab, key-tag,
  Base URL, Cloudinary, API-list header, and action-control geometry.
- Authenticated API regression seeds a key plus a non-preset Base URL, verifies the
  full-width single-key field and helper copy, then checks Settings shell
  colors/radius/navigation metrics and reference segmented-tab styles.
- Model-list regression verifies the reference `y=537` provider header, 58px
  total row height, first-row `y=566`, provider labels, action colors, status
  geometry, the 28px draggable bottom resizer, and the `settingsHidden`
  exclusion of Veo 3.1 Lite from the API settings list.
- The Settings backdrop now uses the reference two-layer construction:
  opaque `#151517` under a full-screen 50% black mask. The authenticated API
  screenshot now reaches `0.991871` SSIM with a `0.99` enforced threshold.
- Multi-key labels/colors/active selection and custom Base URL presets persist in
  the versioned settings domain and migrate legacy single-key values.
- Cloudinary test uses authenticated server-side diagnostics. The API model list
  supports grouping, per-model ping/copy/edit, and copied-model deletion.
- Canvas history now mutates before React state submission. The previous
  updater-side mutation was double-consumed during Strict Mode purity checks,
  making the first drag undo appear to do nothing. The pure commit path is
  regression-tested.
- The reference's standalone video timeline node is now represented directly.
  `video-timeline` nodes persist an ordered clip EDL, source in/out ranges,
  transitions, subtitles, playback state, and export settings instead of
  overloading single-video trim actions.
- Video-only multi-selection exposes the reference `创建剪辑时间线` action,
  writes source edges into the canvas document, and opens the timeline editor.
- The production regression creates two uploaded WebM nodes, splits a clip,
  adds a subtitle and fade transition, changes export settings, synthesizes a
  new linked video node, inspects the IndexedDB EDL, reloads the canvas, and
  confirms the three-clip timeline restores.
- Timeline synthesis uses sequential source seeking, Canvas frame composition,
  subtitle painting, optional Web Audio source mixing, and MediaRecorder output.
- `canvas-video-shot-detection.ts` samples source frames, builds normalized RGB
  histograms, and detects hard cuts through adaptive median/MAD scoring. The
  regression uses a generated red-to-blue WebM and verifies two source clips
  become four persisted shot clips.
- Detection sensitivity and minimum shot duration are exposed in the timeline
  editor, with live percentage/progress text and abort-on-close behavior.
- The single-video trim editor now creates a full timeline from the selected
  in/out range or runs the same detector for smart clip creation.
- The same production regression sets cover fitting, 70% width, 75% height,
  10%/12% position, 80% opacity, 90-degree rotation, and both mirror axes in the
  quick editor, verifies the transformed preview CSS, then confirms every value
  is carried into the full timeline clip inspector.
- Timeline migration now adds the reference `video`, `overlay`, and `audio`
  tracks while preserving legacy clips as contiguous video clips.
- The production regression uploads real video, PNG, WAV, and subtitle inputs,
  adds image/audio clips at independent starts, edits overlay opacity/transform,
  exports through FFmpeg, confirms a new linked video node, reloads the EDL, and
  samples the exported frame plus audio track.
- Desktop project-file regression creates a real `Agent Notes` folder from the
  browser, verifies the native `filesystem:create-directory` command, and confirms
  the refreshed directory listing includes the new folder before upload/preview
  and trash behavior continue.
- Timeline source-picker regression imports a real PNG directly from a local file,
  verifies it is stored in the asset repository, appears on the independent image
  overlay track, and increments the persistent clip collection without a source
  canvas node.
- The sampled MP4 proves the image overlay changes the rendered pixel and exposes
  a non-empty audio stream; persisted track order is video/overlay/audio and the
  subtitle text survives reload.
- `/api/timeline/export` enforces a 48-clip/32 MiB-per-clip/128 MiB-total/600s
  boundary, uses fixed FFmpeg argument arrays in an isolated temporary directory,
  probes source audio, and removes all temporary media after completion.
- Timeline export settings persist `frameInterpolation` and `crf`. The reference
  `重复补帧`/`光流法` modes map to `fps` and `minterpolate`, and a direct production
  API regression verifies a 10fps WebM becomes a 30fps H.264 MP4 with CRF 22.
- The export response probes the finished media and exposes output frame rate,
  codecs, dimensions, and byte count instead of returning an opaque file.
- Transition normalization now derives executable overlap from the outgoing or
  incoming clip edge. Pure coverage verifies two 2-second clips with a 0.5-second
  crossfade start at `0/1.5` and produce a `3.5s` timeline.
- A production API regression sends the same two-clip crossfade EDL to FFmpeg and
  verifies the probed output duration is `3.5s`, frame rate is 30fps, and video
  codec is H.264.
- The editor exposes crossfade, dissolve, wipe-left/right, slide-left/right, and
  circle-crop transitions in addition to cut and clip-level fade.
- Audio regression decodes a real WAV into 72 waveform peaks, drags the in-clip
  gain line to `1.3x`, then verifies the persisted EDL, inspector value, and
  FFmpeg export path.
- Video-clip regression persists mirror/reverse/detached-audio flags, reopens
  the timeline, and exports through the FFmpeg route where the transform and
  source-audio filters execute.
- The same production timeline regression sets cover fitting, 70% width, 75%
  height, 10%/12% position, 80% opacity, 90-degree rotation, and both mirror axes,
  verifies the values after close/reopen and IndexedDB persistence, and exports
  through the real FFmpeg route with the transformed base video.
- The same regression sets and clears freeze state around the playhead; production
  FFmpeg coverage exports a frozen frame alongside mirror/reverse/detached-audio
  flags and verifies valid output metadata.
- Right-clicking a production video clip opens the reference-shaped context menu;
  the regression opens `基础编辑`, toggles mirror from the submenu, then toggles
  detached audio from the root menu and verifies persisted/active states.
- Independent-track gap regression creates two audio clips with a real empty
  interval, right-clicks the audio track at the gap, executes `关闭间隙`, and
  verifies the later clip moves from `4s` to `2s` in the persisted EDL.
- Tool-rail regression switches to Split with `B`, splits at a clicked position,
  undoes/redoes through Cmd+Z/Cmd+Y, toggles magnetic snapping, switches back to
  Select with `A`, and verifies 2x zoom increases the timeline rail width.
- The same regression adds a second timeline, renames it to `B-roll`, switches
  between timelines with different clip counts, closes and reopens the editor,
  and verifies the active tab persists.
- Area-selection regression drags from the ruler across both split clips, observes
  the visible selection rectangle, and verifies two clips enter the same selection
  set used by bulk timeline operations.
- Subtitle regression changes font, 1.4x size, color, 35% background, top/left
  placement, and disabled outline, then verifies persisted EDL values and a valid
  FFmpeg export.
- Timeline audio parity now maps `0 dB` to linear gain `1`, silence to `-∞dB`, and
  the reference maximum `+30 dB` to gain `31.623`. The volume line uses the
  reference compressed vertical scale and `0.5 dB/px` drag (`0.12 dB/px` with
  Shift).
- Video and audio tracks persist lock, hide, mute, and solo state. Locked tracks
  cannot split, trim, delete, move, or gain-drag. Audio audibility resolves through
  one domain rule: any solo track suppresses non-solo tracks, and mute always wins.
- The canvas export request forwards resolved audibility per clip. A production
  FFmpeg regression sends a real video plus WAV with both tracks disabled and
  verifies the H.264 result has no audio stream.
- Pure domain regressions cover contiguous normalization, split/trim/reorder/
  delete behavior, transition opacity, subtitle clamping, playhead bounds,
  histogram cut detection, shot-cut EDL application, independent overlay/audio
  clip normalization, xfade overlap geometry, and export-setting clamping.
- The shared modal now uses a body portal. This fixes sidebar pointer
  interception inside transformed canvas stacking contexts for timeline,
  settings, project, image, video, and Stage dialogs.
- Production service was rebuilt and replaced at `127.0.0.1:4173`; `/` and
  `/canvas` return HTTP `200`, and the four focused production regressions pass.
- RunningHUB settings now match the reference site/key/application coordinates.
  CN and international keys persist independently; workflow applications,
  categories, parameter schemas, custom apps, ordering, and active site persist
  through `uw-next-workflow-app-domain`.
- Schema synchronization uses a server route and updates persisted parameter
  definitions from RunningHUB demo/input responses.
- ByteDance settings now match the reference access-control, private-asset, and
  Jimeng CLI card geometry.
- Volcengine Access Key/API Key modes, project name, and default group persist in
  `uw-next-byte-dance-domain`. Credential testing, V4-signed asset-group
  list/create, and restricted local CLI detection use `/api/byte-dance`.
- Pro has a versioned local-research entitlement. Activated state dynamically
  changes the API tab and renders the full ComfyUI settings surface.
- ComfyUI server status, workflow enumeration, workflow/object-info Schema import,
  persisted applications, editing/deleting/ordering, and reload restoration are
  implemented and geometry-tested.
- Oversized Chat tool results spill into IndexedDB with compact summaries and
  paginated retrieval through the built-in `uw_read_tool_result` tool. The
  production regression verifies a 30KB plugin result, bounded first-hop context,
  tail-marker retrieval, and complete persisted content.
- General Canvas settings now use reference ranges for zoom, focus, island count,
  and custom node dimensions. A `600x400` custom default persists and is applied
  to a newly created text node in production regression.
- General Generation settings now provide searchable model selectors and independent
  per-node-type prompt modes. Production regression changes all three defaults,
  verifies persistence, and confirms image/video nodes are created with the chosen
  models.
- Reference-image description model, reverse-prompt model/template/mode, shared prompt
  optimization model, per-target custom/Agent config, and Prompt Agent presets persist
  and are covered by production regression.
- MCP settings now expose the reference Pro gate, connection status, labelled Token
  creation, one-time secret display, persistent token metadata, revoke, and HTTP/Bridge
  config export. Token hashes live in `.cache/mcp-auth.json`; the API never returns
  stored plaintext.
- `/api/mcp` validates Bearer Tokens and implements JSON-RPC initialization, tool
  discovery, and tool execution. Seven canvas tools are dispatched to the open browser
  runtime through an in-memory command queue with timeout and connection cleanup.
- `scripts/uwMcpHttpBridge.mjs` forwards newline-delimited stdio JSON-RPC to the HTTP
  endpoint and supports both JSON and SSE responses.
- Production MCP regression verifies Pro gating, token create/list/revoke persistence,
  secret non-disclosure, invalid/valid authentication, tool listing, real text-node
  creation, canvas summary, exported config contents, and stdio bridge forwarding.

## Timeline Audio Parity Audit - 2026-11-14

REA analyzed `reference/compiled-frontend`, selecting
`assets/index-DCG6pvV7.js` as the source artifact (Evidence
`ev_f388cb5d9446f52248696a275a215a4b81541f8c9f6ed213f7bcc6a856a60d32`).
The full bundle exceeded the analyzer worker heap, so the graph result remains
explicitly partial; targeted byte-range inspection supplied the behavior evidence.

- The reference timeline volume control uses linear gain internally but presents
  `-∞dB` through `+30dB`.
- Vertical volume dragging changes `0.5 dB` per pixel, or `0.12 dB` per pixel
  with Shift.
- The visible volume line uses a compressed scale: `-60 dB…0 dB` occupies the
  lower third and `0 dB…+30 dB` occupies the upper two-thirds.
- Track headers expose lock, hide, mute, and solo affordances.
- The compiled reference timeline itself has no ducking/EQ control. Those terms
  appear only in built-in smart-editing skill guidance, so they remain future
  processing-chain work rather than being presented as reference timeline UI.

Production verification:

- Timeline domain suite: `11/11` passing.
- Full Playwright suite: `123/123` passing.
- The focused media regression persists the dB-derived gain, toggles mute and solo
  back to off, exports real multi-track media, and verifies the output stream.
- A separate FFmpeg regression verifies disabled timeline audio produces H.264
  video with `audioCodec: null`.

## MCP Runtime Audit - 2026-11-13

Reference behavior was read from the compiled Settings bundle and live General → 生成
surface:

- MCP is Pro-gated and lives under General → 生成.
- Enabled state persists server-side; Tokens have labels and previews and are revoked by
  stable identity.
- Token plaintext is shown once.
- HTTP and stdio-bridge configurations are exported as `.mcp.json`.

The replica uses `http://127.0.0.1:4173/api/mcp` as the direct endpoint rather than
fabricating the reference's separate port `9466`. The visible port reflects the actual
running Next server. This keeps exported client configuration executable instead of
showing a dead port.

Production verification:

- MCP focused suite: `3/3` passing.
- Full Playwright suite: `120/120` passing.
- The authenticated `canvas_create_text_node` call created a real persisted Canvas node,
  and the before/after `canvas_summary` calls proved count growth and returned its node ID.
- Commands are pinned to the runtime client explicitly observed on the current Canvas,
  preventing stale browser contexts from receiving subsequent MCP calls.
- Canvas-created Tokens bind to that runtime client before the one-time Token is shown;
  the MCP suite passes twice consecutively in the same server process without retry.

## Skill Runtime Audit - 2026-11-13

The compiled reference Settings bundle was inspected for General → 技能. The
reference exposes search, select-all, reset, export, install, edit, enable, and delete
controls over a persisted skill collection rather than a single static row.

The replica now implements that management surface and the runtime behind it:

- Skill definitions persist through `uw-next-skills-domain` version 3 and migrate
  legacy records by deriving `implicit` from the existing Slash flag.
- Frontmatter parsing separates `user-invocable` and
  `allow_implicit_invocation`; generated Markdown exports both fields explicitly.
- Directory and snapshot resources live in separate IndexedDB stores from skill
  metadata. `{{file:path}}` expansion reads a text snapshot first and falls back to
  the retained File System Access handle.
- The Markdown/ZIP importer parses stored and deflate ZIP entries without a vendor
  runtime dependency, filters directory/path-traversal entries, and preserves nested
  text resources.
- Same-scope/same-name installation reuses the existing skill identity, and deletion
  removes both the directory handle and resource snapshot.
- Home, global chat, Canvas Copilot, and automation requests use the shared
  `skill-runtime.ts` prompt builder.
- Explicit Slash calls inject the selected skill in `slash` mode. Enabled implicit
  skills are ranked against the user request, and the best matches inject full rules
  in `implicit` mode while all available skills remain in the bounded catalog.

Production verification:

- Skill focused suite: `3/3` passing.
- Full Playwright suite: `120/120` passing.
- The focused runtime regression inspected the actual provider request body. A
  Slash skill included `mode="slash"` and expanded resource text with no unresolved
  placeholder. A no-Slash prompt matched the implicit skill and included
  `mode="implicit"` plus its rule body.

## Plugin Creator Runtime Audit - 2026-11-13

The compiled reference `PluginSourceEditor`, `pluginSourceCompiler`, and isolated
executor bundles were inspected. The reference validates source and manifest before
exposing preview or install actions, and preview state is temporary for the active
conversation.

The replica now replaces the former static validation messages with the same execution
boundary:

- `compilePluginProgram()` runs TypeScript diagnostics, rejects runtime imports,
  enforces source/program size limits, and hashes the compiled CommonJS output.
- Manifest validation enforces plugin ID syntax, semver, required name/description,
  known capabilities, and normalized string-array tags.
- Worker inspection executes `describe()` and validates non-empty unique tool names,
  descriptions, exported handler functions, and object input schemas.
- Install and preview both consume one `PluginValidationReport`; the UI exposes tool
  names, compiled bytes, capability declaration state, and the `sha256:` identity.
- Preview binds an ephemeral plugin to the active conversation, allows capability
  grant/revoke, and executes tools through the same capability-gated Worker bridge used
  after installation.
- The preview plugin is excluded from duplicate installed bindings and clears when
  source/manifest changes, the conversation changes, the editor closes, or the page
  unmounts.
- Compiled programs use a bounded 24-entry source cache shared by inspection,
  installation execution, manual runs, and Agent tool calls.
- Installed and built-in cards open a full detail surface with plugin identity,
  components, usage, host/capability state, tool inventory, source editing, enable,
  disable, guarded uninstall, and confirmation.
- Reinstall operations persist a bounded ledger with verifying, applying, completed,
  failed, and cancelled states. Verification/apply operations can be cancelled, and
  stale active records are reconciled to failed after page-close recovery.

Production verification:

- Plugin/creator focused suite: `21/21` passing.
- Full Playwright suite: `120/120` passing without retry.
- Validation regressions cover a missing handler, TypeScript syntax diagnostics, and
  malformed manifest JSON.
- Preview regression compiles successfully, starts against an active conversation,
  executes the uppercase helper, returns `PREVIEW-OK`, and stops back to the normal
  preview action.
- Detail regression covers built-in navigation, operation completion, enable state,
  guarded uninstall, confirmation, and removal.
- Operation regressions cover in-flight cancellation and page-close interruption
  reconciliation.
- Native dependency regression calls `/api/plugins/dependencies`, verifies the
  allowlisted FFmpeg/FFprobe checks, injects ready and missing probe results, and
  confirms the same state reaches built-in cards and plugin detail.
- Setting/component regression installs a source plugin with a boolean setting,
  changes Worker output from uppercase to lowercase, persists the value across reload,
  disables the tool component, and verifies the detail run action becomes unavailable.
- Native plugin execution regression advertises `nativePluginRuntime`, installs the
  reference source-plugin template, and verifies the manual runner sends
  `plugin:execute-tool` with the plugin ID, compiled program bytes/hash, tool name,
  input, empty capability set, frozen settings, and `30s` timeout. The mocked host
  result reaches the dialog, proving the native path is used instead of the Worker.
- The clipboard bridge regression now runs with the same desktop host capability
  advertised and verifies `plugin:execute-tool` is never called for a
  clipboard-dependent plugin. Its capability-gated Worker still returns the live
  clipboard value, preventing native execution from bypassing browser-owned RPC.
- Built-in runtime regression uses a real 2-second WebM fixture. Direct API calls verify
  duration/stream metadata and PNG frame extraction; the plugin detail manual runtime
  independently executes both tools through the same route.
- Dependency-install regression requests the platform plan, verifies the plan reason and
  readiness gate, and confirms auto-install returns `ready` without executing an
  installer when FFmpeg/FFprobe are already available. Plugin detail opens the install
  dialog and reports “依赖已就绪”.
- Search parser coverage includes Bing and DuckDuckGo markup, redirect unwrapping, HTML
  entities, snippets, and result limits. The web-search runtime regression verifies the
  reference `豆包搜索 / 关闭` provider switch and confirms off mode hides the runtime
  tool.
- Provider-bridge regression installs and configures 豆包搜索, grants its `network`
  capability, then runs the 网页搜索 manual tool and verifies the actual
  `/api/plugins/doubao-search` request receives the shared edition and primary/fallback
  keys.
- Doubao search coverage verifies Global image count clamping, Custom web fields,
  `X-Traffic-Tag`, normalized snippets/ranks/hostnames, provider error messages,
  persisted primary/fallback keys, capability gating, the installed manual runtime,
  and the API boundary rejecting missing keys before network access.
- Doubao web-fetch coverage verifies GitHub URL preparation, HTML text extraction,
  paginated continuation, manual `web_fetch` execution, and API rejection of
  localhost/private-IP targets.
- Voice regression uses a local multipart transcription provider and verifies the audio
  payload, `Authorization: Bearer`, language field, normalized transcript, and repeat via
  the installed plugin manual runtime.
- Terminal regression verifies real `pwd` output, workspace cwd, successful exit, rejection
  of a non-allowlisted shell program, required terminal capability grant, settings-driven
  limits, and manual tool execution.
- Agent-loop regression installs the built-in plugin with `maxToolRounds=1` and
  `maxConsecutiveToolFailures=1`, then verifies a model repeatedly requesting tools
  produces exactly one provider request.
- Subagent regression runs from the installed plugin runtime and verifies dedicated
  System Prompt, task/context construction, one actual Provider response, and absence of
  `tools` in the subagent request.
- The same regression verifies a persisted one-shot subagent conversation, the ChatPanel
  subagent catalog, model/result metadata, and the read-only child composer boundary.
- Auto-review parser regression covers valid JSON, fenced JSON, malformed JSON, and a
  missing `allow` field. Canvas integration verifies an installed review plugin produces
  one no-tools review request before a real text-node creation and final chat response.
- Agent-team regression creates a task through the built-in tool, verifies immediate board
  rendering, updates status in the board, then uses `team_list_tasks` to read the same
  persisted done task back through the manual runtime.
- Dependency regression creates an upstream and dependent task, rejects cycle and
  self-dependency mutations, verifies unavailable status controls before completion,
  unlocks status changes after the upstream is done, blocks upstream rollback, and
  prevents deleting a still-referenced task.
- Team automation regression creates a schedule through `team_create_automation`, verifies
  the linked task and `/automations` destination, reloads the plugin detail, and confirms
  the association persists through the versioned task repository.
- Reference Agent Team regression executes `team_task_create`, `team_task_claim`,
  `team_task_complete`, and `team_task_list`, then opens the Canvas ChatPanel action in
  production. It measures the 500px panel and verifies the current-session roster,
  configured Agent member, member-session entry, completed shared task, and write scope.
- Background-task regression starts a real provider request, opens the ChatPanel job
  action, performs two-step cancellation from the job row, verifies completed/cancelled
  run truth, then clears settled jobs and confirms the persisted ledger is empty.
- Trajectory evidence comes from real provider runs: the Agent-preset regression verifies
  message/model/completion events, while the reviewed Canvas tool regression verifies
  tool-start and tool-complete entries before switching back to conversation view.
- Canvas Agent structure-tool regression creates two real nodes, sends a two-call
  tool round for `create_group` and `create_comment_box`, then verifies both rendered
  structures and the tool definitions exposed for deletion.
- Closed-Canvas host-tool regression seeds a persisted native Chat job on the Home
  route, verifies the host receives `canvas:execute-tool` with conversation and
  project scope, executes the pending `create_text_node` call, submits the bounded
  result through `chat:submit-job-tool-results`, and completes the assistant message
  without opening Canvas or calling `/api/chat`.
- Plugin host-executor regression spawns the real Node process, executes a compiled
  CommonJS tool with frozen settings, confirms `process` and `require` are unavailable,
  checks network is unavailable without a typed host sandbox, rejects network/terminal
  capabilities, and verifies the asynchronous timeout response.
- Desktop host command regression dispatches `plugin:execute-tool` through the host
  runner, verifies app metadata and notification commands, and confirms unknown commands
  fail explicitly.
- Persistent desktop-host regressions spawn one long-lived
  `uw-desktop-host.ndjson.v1` process, issue concurrent correlated commands, verify an
  unknown command fails without killing the session, and create then reload a node in the
  host-owned atomic Canvas workspace. The host contract enumerates only the commands the
  reference runner actually implements.
- Native host-file regression uses that same persistent process to create a project
  directory, atomically write and read project JSON, atomically write/read a binary cover,
  verify the sorted directory listing, probe FFmpeg/FFprobe, delete the text file, and
  confirm the deleted file reports `exists: false`. Paths must be absolute; text and binary
  payloads are bounded to 64 MiB and 256 MiB respectively.
- Electron smoke regression uses Playwright's real `_electron` launcher. It verifies the
  frozen preload capability contract, custom 32px titlebar controls, correlated host IPC,
  project file write/read-back, and graceful process close.
- Electron self-start regression reserves an unused local port, launches
  `desktop/main.mjs` without an external application server, verifies the built
  `next start` child becomes reachable and hydrates the Home route, then confirms the
  window closes without leaving its owned runtime behind.
- Electron Chat-job regression launches a mock OpenAI-compatible Provider, invokes
  `chat:probe-jobs`, `chat:start-job`, discovers the first tool call, submits a bounded
  tool result, then polls the second provider round to completion. It verifies the host
  retained assistant/tool messages, returned provider usage, and did not use the renderer.
- Electron provider-catalog regression serves a real `/v1/models` response and invokes
  `models:list-catalog` through preload IPC. It verifies OpenAI provider resolution,
  normalized IDs/names/owners, and the `nativeProviderCatalog` capability.
- Electron memory regression invokes `get_webview_memory_snapshot` and verifies the
  aggregate positive process working set, system total/available memory, support flag,
  and sample timestamp returned by the real Electron main process.
- Provider usage regression returns prompt/completion/cached token fields from a real
  `/api/chat` round trip and verifies the rendered percentage, cache hit, output count,
  and `Provider usage` source marker.
- Agent-preset regression selects a persisted custom Agent from the Composer, sends a real
  provider request, verifies its System Prompt contains the Agent instructions, confirms
  the new conversation owns the preset/built-in mode, and opens the fixed header label in
  Canvas ChatPanel. It also inspects the guide's explanation/usage tabs and example-copy
  controls before sending. After the first message, the Composer preset seat is verified
  disabled and remains aligned with the conversation-owned preset.
- Settings regression selects PTC as the built-in default, opens its compiled guide,
  creates a custom Agent, sets it as the new-task default, and verifies both Chat and
  prompts repositories persist the expected selection.
- Agent-creator regression sends a real no-tools provider request, verifies the strict
  JSON instruction, accepts a fenced valid response, and confirms the generated custom
  Agent is immediately rendered and persisted.

## Known Gaps

- Audio now has provider paths for MiniMax, OpenAI-compatible speech, Suno task
  creation/polling, and ByteDance audio tasks. Persisted long-running recovery and
  transient-poll retry are implemented; remaining work is rare provider-specific
  failure, cancellation, and status semantics.
- Plugin clipboard, canvas, and project-filesystem operations now use
  capability-gated host RPC. The manual plugin runner deliberately exposes only
  clipboard methods; canvas/filesystem methods are available in Canvas Agent
  context. Native dependency installation, provider catalogs, and pure-plugin host
  execution contracts are implemented. The Electron host advertises
  `nativePluginRuntime` and routes eligible plugin tools through the isolated host
  child. Live clipboard/canvas/filesystem callbacks remain on the browser Worker
  by design.
- Stage now uses Three.js TransformControls for translation, rotation, and scale
  gizmos with persisted drag results, snapped transform steps, and the full-screen
  editor shell.
- Browser automation execution still requires an open application tab. Electron/Tauri
  hosts receive typed schedule/cancel commands and avoid duplicate browser polling, while
  native task execution remains the host's responsibility.
- Desktop host jobs now cover text-only Chat and tool-enabled Canvas Agent rounds
  when the host advertises `supportsTools`, with persisted native IDs, pending tool
  callbacks, cancellation, and reload recovery. Canvas tool execution still needs
  the open Canvas runtime for live document semantics unless the host advertises
  `nativeCanvasDocuments`. That capability now activates revisioned
  `canvas:load-workspace` / `canvas:save-workspace` persistence and a host-side
  executor for node, edge, group, comment, summary, and selection mutations. The
  executable reference host runner implements the atomic store and closed-tab tool
  path. The packaged host must advertise the capability and connect `run_node` to
  its real provider runtime; session event storage is implemented through the typed
  host event bridge. The persistent NDJSON process and correlated command protocol are
  implemented. Electron window ownership, the sandboxed preload, and provider-backed native
  Chat jobs, provider catalogs, and native memory telemetry are now covered by real
  launches; Tauri parity, Blender LiveLink, and provider-backed `run_node` remain host
  responsibilities.
- Chat protocol support covers streaming OpenAI-compatible Chat Completions,
  Responses with stored-response continuation, native Anthropic Messages with
  tool-use/tool-result loops, and native Gemini
  `generateContent`/`streamGenerateContent` with function-call loops. No-tool
  Responses Chat can submit provider background jobs, poll lifecycle status, and
  recover the same response ID after reload. Active and persisted background runs
  cancel through authenticated `POST /responses/{id}/cancel`; regressions verify the
  upstream path, authorization, active Chat cancellation, and persisted `cancelled`
  state.
- Desktop capabilities now include native memory telemetry and provider catalogs.
  External server availability remains a deployment concern rather than a browser
  fallback.
- Blender LiveLink now has a typed desktop probe/image-send contract and production UI
  regression. Actual Blender socket/process ownership remains the native host's
  responsibility and is unavailable in browser-only operation.
- Asset folders and recycle-bin semantics are application-managed. External asset
  library scanning is implemented through FSA handles and folder covers persist
  monotonic revisions. Project files use native OS trash on desktop hosts; encoded
  IndexedDB assets remain application-managed because they have no standalone
  native file.
- A repeatable 1440x900 screenshot/SSIM baseline now exists for all primary
  routes against the live reference runtime. The populated Projects state is now
  covered by `npm run audit:projects` at `0.999989`; further pixel work should
  target authenticated editor states and additional canvas samples with
  identical node data.
- All four API settings pages are aligned. Real ComfyUI execution remains dependent
  on a reachable user-owned ComfyUI server.
