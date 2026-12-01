# Functional Parity Roadmap

Goal: reach the closest practical 1:1 behavior of the reference desktop application
before introducing SaaS-only capabilities.

Updated: 2026-11-15.

## Baseline

- Shell, navigation, route-level layout, and general settings structure are largely aligned.
- Twelve canvas node types are present.
- Basic canvas interaction, persistence, history, and node execution are functional.
- Current weighted functional parity is approximately 98%. The remaining
  distance is concentrated in native desktop bridges, provider-specific task
  recovery, true depth inference, advanced 3D manipulation, and pixel-level
  layout polish rather than missing top-level screens.

## Remaining 1:1 Work Queue

The browser-executable product surface is close to complete, but the full desktop
product is not yet a 1:1 acceptance. The remaining work is tracked as seven
acceptance packages:

1. Authenticated/project-populated pixel and geometry closure against the live
   reference, using equivalent project data rather than empty-state samples.
2. Remaining provider-native generation lifecycle depth, especially long-running
   audio/video recovery and provider-specific failure/cancellation semantics.
3. Desktop filesystem and asset fidelity beyond browser FSA/IndexedDB limits,
   including native helper installation and operating-system file semantics.
4. Durable Chat/Agent host ownership: native Canvas tool execution, host-side
   session event storage, and complete reload/interruption recovery outside the
   open Canvas tab. The `canvas:execute-tool` adapter and
   `nativeCanvasTools` capability are implemented. The explicit
   `nativeCanvasDocuments` capability now switches the canvas repository to
   `canvas:load-workspace` / `canvas:save-workspace`, and the reference host
   runner owns an atomic, revisioned workspace plus host-side node, edge, group,
   comment, and selection tools. The actual Electron preload advertises the
   capability; connecting `run_node` to its provider runtime remains.
5. Skill/plugin native environment parity: dependency installation, provider
   catalogs, and verified native-host execution adapters. The typed execution
   contract and browser fallback are implemented; actual packaged-host process
   isolation remains an external desktop implementation requirement.
6. Desktop shell and native integrations, including the packaged window host,
   native media tools, and Blender live-link behavior.
7. Final scenario-by-scenario 1:1 regression across all primary screens,
   authenticated states, canvas samples, media workflows, and desktop boundaries.

`npm run audit:parity-suite` now executes twelve reproducible reference/replica audits in
one command and writes a single aggregate report. Child audits run serially through
file-backed logs so Playwright descendants cannot hold the parent pipe open. It covers
every primary route plus
Empty/Populated Canvas, groups, connections, comments, connected-project Canvas, and the
authenticated API editor. Each child audit still enforces its own geometry assertions and
SSIM threshold before the suite can pass.

The desktop host boundary now includes a persistent
`uw-desktop-host.ndjson.v1` process in `scripts/desktop-host-server.mjs`. It exports the
same validated dispatcher as the one-shot runner, correlates concurrent requests by ID,
bounds requests/responses to 64 MiB, keeps the atomic Canvas workspace across commands,
exposes its supported command contract with `--contract`, and implements the portable
native project-file subset: atomic text/base64 writes, reads, directory creation/listing,
regular-file deletion, and real FFmpeg/FFprobe probes. A packaged Electron/Tauri window
can own this process while the browser-facing `DesktopBridge` contract remains unchanged.

An actual Electron host is now present in `desktop/main.mjs`, `desktop/electron-preload.cjs`,
and `desktop/host-client.mjs`. `npm run desktop:app` starts the frameless 1512x828 window,
loads the configured Next URL, or starts the built `next start` runtime when none is
reachable. The preload advertises only verified capabilities through the existing
`DesktopBridge`; native dialogs, OS notifications, titlebar controls, file open/trash,
project-file commands, media probes, plugin execution, and native Canvas documents route
through isolated IPC. Electron launches are covered by real Playwright smoke regressions.

`desktop/chat-jobs.mjs` now owns provider-backed Chat jobs inside Electron. It accepts the
typed `chat:start-job` request, calls the local `/api/chat` protocol adapter, retains jobs
across renderer reloads, exposes pending tool calls, resumes after submitted tool results,
cancels with an AbortController, and reports provider usage/response IDs through the
existing `nativeChatJobs` contract.

Electron also advertises `nativeProviderCatalog`. The main process forwards
`models:list-catalog` through the local `/api/models` protocol adapter, returning the
resolved provider, redacted endpoint, and normalized model IDs/names/owners without using
the renderer network path.

Electron advertises `nativeMemoryTelemetry` and implements
`get_webview_memory_snapshot` from `app.getAppMetrics()` plus Node system memory. The
snapshot reports the aggregate Electron process working set, total system memory,
available memory, `supported`, and `sampledAt` to the existing HUD and cleanup runtime.

## Phase 1: Canvas Professional Actions

Status: in progress

- Empty Canvas now has a reproducible screenshot audit at `0.994079` SSIM with a
  `0.99` threshold. Its surface, HUD, left tool rail, zoom island, hidden top-tab
  condition, grid rendering, and minimap contract match the reference.
- Shared node chrome now matches the reference idle and hover states: persistent
  media/3D full-bleed bodies, white-10 borders only on text/Stage/timeline/route
  bodies, type-specific blue/pink/violet/amber/cyan selection rings and glows,
  12px type glyphs, hover-only ports/actions, hidden idle resize controls,
  reference text-split/Kling assets, and a disabled empty-text split action.
- The populated Canvas audit creates the same `818,362` text node in both
  runtimes and records `0.994185` full-canvas, `0.999087` node-frame,
  `0.999999` Prompt Dock, and `1.000000` editor-surface SSIM.
- Canvas groups now have a reproducible two-node audit at `0.992674`
  full-canvas and `0.997147` group-crop SSIM. The group run action is disabled
  until a project is connected, matching the reference runtime state.
- Canvas connections now start and end on node edges, use a 50% horizontal
  Bezier control distance, and render the reference white-50% 2px stroke.
  `npm run audit:canvas-connections` records `0.994376` SSIM with identical edge
  geometry.
- Canvas hover chrome is now pointer-motion driven. A node created under a stationary
  pointer keeps its action Dock and transparent ports hidden; moving into the node
  reveals them. Transparent ports retain pointer events so direct connection starts work.
- The minimap viewport rectangle now follows the reference renderer and may extend beyond
  the 200x150 map, where canvas bounds clip it. The previous `180x130` clamp and its
  resulting false viewport edge were removed.
- Comment boxes now use the reference top-aligned 36px title bar, initial
  1px/20% outline, clicked 2px/60% selection outline, and `166x38` floating
  action dock. `npm run audit:comments` records identical node/comment/title/
  toolbar/label geometry and computed styles, with `0.989491` full-canvas and
  `0.998419` comment-crop SSIM.
- The populated minimap now draws persisted comment boxes at the reference
  `0.18` alpha before node rectangles. Groups are excluded because the compiled
  reference renderer does not add group backgrounds to the mini-map. A pixel
  regression verifies the indigo comment structure is present.
- Text Prompt Dock footers now preserve the reference Run child order:
  `Run` text precedes the active/loading/locked state icon. The 360x162 Dock
  audit reaches `0.999999`, while model/settings geometry remains exact.
- Connected-project Canvas now has a repeatable audit that loads the same
  `Parity Project` path through the reference connector and the replica project
  workspace. Sidebar project/session geometry, project tab geometry, Canvas
  surface geometry, and computed styles match exactly; a same-coordinate text
  node reaches `0.999287` SSIM. Scores are `0.996967` connected Canvas,
  `0.997881` sidebar crop, `0.988699` project-populated Canvas, and `0.987298`
  after the Prompt makes Run ready.
- The connected sidebar now reproduces the reference `34px` project row,
  `16x20` folder/chevron control, `24px` new-session and more controls,
  `136x28.5` empty-session region, `176x66` project menu, collapse state, scoped
  conversation rows, session creation, primary-project selection, and removal.
- Canvas Run now follows the reference prerequisite order: project connection,
  UW Pro, then Prompt/input readiness. Text nodes stay disabled
  for an empty Prompt even with Pro and a configured model, and become enabled
  only after the editor contains content. Missing API credentials do not disable
  Run; the executor keeps its explicit local simulation fallback. The generated
  Docks, generic footer, RichEditor Enter action, and group execution use the same
  capability result.
- Action catalog and per-node toolbar: complete.
- Text split, fixed-text and mode toggles, image grid split, image preview, and video
  frame capture: complete.
- Image editing, marking canvas, rectangle selection, inpaint selection preparation, and
  local outpaint expansion: complete.
- Reverse-prompt and video-analysis generation of linked text nodes: complete.
- GLB/GLTF upload, interactive 3D preview, send-to-stage, and stage scene reopening:
  complete.
- Multi-model stage asset references and combined Three.js scene framing: complete.
- Per-model Stage visibility, position, scale and Y-axis rotation transforms: complete.
- In-scene Three.js transform gizmos for model translation, rotation, and scale,
  persisted when a drag operation completes: complete.
- Transform snapping now persists enable state plus translation, rotation-angle,
  and scale steps, applies them through Three.js TransformControls, and exposes
  live snap telemetry: complete.
- Full-screen Stage editor shell with body portal, viewport tool rail, scene
  outliner, inspector, transform fields, asset dock, status bar, grid visibility,
  escape close, and PNG thumbnail capture: complete.
- Stage supports persisted fixed-camera image backgrounds. Images upload into the
  normal asset repository, render behind a transparent Three.js scene, and expose
  contain/cover fitting plus normalized scale and X/Y controls. The persisted
  background restores across Stage close/reopen without participating in 3D
  transforms.
- Stage camera authoring now persists named cameras, position/target/FOV/aspect,
  parent-camera relationships, locked state, active-camera selection, current-view
  capture, scene-view restoration, and delete/reparent behavior: complete.
- Camera timeline authoring now persists duration, keyframe time, position, target,
  FOV, easing, playhead, and selected keyframe. Time-rail scrubbing, keyframe
  capture/drag/delete, linear/ease-in-out sampling, and play/pause preview are
  complete.
- Per-model object animation timelines now persist duration and transform
  keyframes (position, XYZ rotation, scale, visibility, easing). The Stage dock
  switches to `对象时间线` for a single model selection and supports capture,
  scrub, keyframe drag/delete, play/pause, and close/reopen restoration.
- Stage cameras now support a persisted follow-model constraint with world offset,
  damping, optional look-at behavior, and live render-loop tracking. Camera
  timeline seeking/playback temporarily suspends follow so authored shots are not
  overwritten.
- Additional camera rigs now include `看向模型` with damped target switching and
  `路径相机` with persisted polyline points, normalized speed, loop behavior, and
  optional target tracking. The render loop samples the rail continuously and
  exposes live camera/rail telemetry.
- Path cameras can switch between polyline and Catmull-Rom spline sampling with
  persisted tension. Optional model-bounds collision avoidance lifts camera path
  samples outside intersected scene objects.
- Hand-authored cubic Bezier paths now persist per-point in/out handle offsets,
  expose a point selector and XYZ handle editing, and sample each segment through
  Three.js `CubicBezierCurve3`.
- GLTF-embedded animation clips are now enumerated per model and drive a Three.js
  AnimationMixer. Clip index, play/pause, speed, and loop state persist across
  Stage close/reopen.
- A two-clip animation blend layer now supports primary/secondary clip selection
  and persisted blend weight. Both actions run in one mixer with normalized weights
  and expose live blend telemetry.
- Persisted conditional animation sequences now chain GLTF clips through
  clip-end, first-loop, or elapsed-time triggers, with per-step clip selection,
  play count, speed, fade-in, secondary clip blending, and whole-sequence looping.
  Playback exposes current-step/completion telemetry and restores all authored
  conditions after Stage close/reopen.
- GLTF skeletons are discovered from loaded Bone hierarchies. Stage can select any
  bone and apply persisted additive XYZ rotation pose offsets after mixer updates,
  with reset and render telemetry support.
- Basic CCD IK constraints now persist a target point, chain length, iteration count,
  and enabled state. Solving runs after Mixer and additive pose updates, with
  per-frame pre-IK restoration to prevent rotation drift and live error telemetry.
- IK now supports a persisted pole target, per-axis joint angle limits, and target
  lock state. Pole correction preserves the root-to-end axis while joint limits are
  applied during each CCD pass.
- IK foot-plant mode persists a fixed world-space foot height, replacing target Y
  during solving so root/body motion does not drag the constrained foot vertically.
- IK self-collision avoidance now persists radius and iteration settings, excludes
  adjacent/co-located bone segments, detects closest-point penetration across the
  skeleton, applies bounded collision-away rotations to the nearest chain joints,
  and exposes active-constraint, residual-collision, and correction telemetry.
- Path collision handling now supports raycast and bounds modes with persisted
  collision radius. Raycasts between adjacent rail samples retract the camera to a
  safe distance on hit, with bounds lifting as a fallback.
- Stage object selection supports click picking, additive outliner selection, and
  viewport drag box selection. Multiple selected models use a shared pivot
  TransformControls attachment and persist translation, full XYZ rotation, and
  uniform scale back to each model: complete.
- Selected Stage outliner objects expose duplicate and delete controls. Duplication
  clones the source 3D asset, appends `副本`, and offsets the copy on X without
  sharing the source asset ID. Deletion removes the object-owned transforms,
  animation, clips, bone poses, IK constraints, camera follow/look-at references,
  and rail targets while leaving unrelated scene state intact: complete.
- Stage can add the reference built-in `小白人` character from the scene outliner
  or asset dock. It uses the packaged Xbot rig normalized to 1.7m, persists its
  name, color, selected pose and bone rotations, and participates in selection,
  transform, timeline, duplication and deletion workflows: complete.
- Character color and pose editing now matches the reference contract: six named
  colors (`原白 / 珊瑚 / 琥珀 / 薄荷 / 天青 / 紫罗兰`), free color selection,
  the four built-in poses (`站立(T-pose) / 自然站立 / 坐姿 / 挥手`), and
  persisted custom pose creation, rename and delete: complete.
- Stage camera optics now follow the reference 30mm sensor model: FOV and focal
  length update each other, aspect uses the reference presets, and cameras persist
  output width/height plus visible name offset/scale/opacity controls: complete.
- Cameras can be marked as the persisted Main camera and display `Main` / `1st`
  markers in the outliner. First-person cameras track the active model's head bone
  in the render loop and expose live binding telemetry: complete.
- Stage supports persisted per-object/camera world and local gizmo space. The
  overlay coordinate toggle, `V` shortcut, and `Space` translate/rotate/scale cycle
  restore after Stage reopen: complete.
- Stage camera parent relationships now compose local position/target transforms
  through the full ancestor chain for activation, render-loop constraints, and
  initial scene view. Reparenting localizes the current world transform and cycle
  parents are rejected: complete.
- The bottom `预设机位` dock lists cameras and exports the selected or all camera
  views through a real Three.js capture. An export uploads the rendered PNG into
  the asset repository, creates a connected image-input node, selects it, and
  reports completion: complete.
- The persisted Main camera now drives a live picture-in-picture surface through a
  second WebGL renderer. The preview hides editor helpers, keeps its own camera
  aspect/FOV, exposes pin/hide and restore controls, and survives Stage reopen:
  complete.
- Stage scene objects now persist real parent relationships. The inspector and
  outliner drag/drop localize the current world transform under the new parent,
  reject cycles, indent descendants, duplicate parent ownership, preserve hierarchy
  after reopen, and promote children to root when a parent is deleted: complete.
- Camera follow, look-at, rail look-at, and current-offset capture now resolve object
  world positions, so constraints remain correct for nested Stage objects: complete.
- Stage outliner objects now support per-instance persisted names, double-click/F2
  rename, visibility toggles, isolate-selected and show-all actions. Batch visibility
  updates merge against the current document state instead of stale render snapshots:
  complete.
- Skeleton-backed Stage objects now expose pose mode. The selected bone receives a
  rotate TransformControls, dirty poses are excluded from the additive render pass
  while dragging, drag completion persists rotation offsets, and `Esc` exits pose mode
  before Stage close: complete.
- Stage reopening auto-selects the first model unless a currently existing camera
  is selected. Stale camera IDs no longer suppress object timelines: complete.
- Stage rendering is capped at 30 FPS and DOM telemetry is throttled to 10 Hz,
  reducing WebGL main-thread pressure while preserving orbit, gizmo, timeline,
  animation, bone, and IK behavior: complete.
- Sending another 3D model to the canvas now merges into the sole existing Stage
  node while preserving a separate new Stage when multiple scene targets exist:
  complete.
- Video first-frame extraction, nine-frame timeline grids, and grayscale frame derivation:
  complete.
- Video start/end trim selection and MediaRecorder WebM export into linked nodes: complete.
- The single-video quick editor now exposes persisted-in-session fit, width,
  height, X/Y placement, opacity, 90-degree rotation, and horizontal/vertical
  mirror controls. Preview and rendered output consume the same transform model,
  including source audio. Opening either `完整时间线` or `智能剪辑` carries the
  visual transform into the generated timeline clips.
- A standalone reference-shaped `video-timeline` node now owns a persisted
  multi-video EDL instead of treating every edit as a single-video quick trim.
  Selecting video-only nodes exposes `创建剪辑时间线` in the floating selection
  island, creates source-to-timeline edges, and opens the editor immediately.
- The timeline editor supports an ordered video track, playhead seeking, clip
  selection, source in/out trimming, trim handles, split at the playhead,
  drag reordering, deletion, per-clip gain, fade in/out transitions, subtitle
  tracks with editable timing and text, and persisted source/resolution/fps/
  bitrate/fit/mute export settings.
- The persisted EDL now owns independent video, image-overlay, and audio tracks.
  Video clips remain contiguous while overlay/audio clips keep their own timeline
  start, source range, gain, opacity, fit, and normalized transform rectangle.
  Existing single-track timelines migrate automatically on load.
- Video, image, and audio nodes are available from the timeline source picker.
  The picker can also import a local video, image, or audio file directly,
  persist it into the asset repository, and insert it into the correct base,
  overlay, or independent audio track without first creating a canvas node.
  Image overlays support playhead placement, drag movement, trim handles,
  opacity, contain/cover fitting, X/Y position, width, and height. Audio clips
  support independent placement, source trimming, gain, and fade in/out.
- Final composition now uses an FFmpeg service pipeline rather than browser
  MediaRecorder. The server validates media data URLs and bounds, probes source
  audio streams, concatenates video clips, composites image/subtitle layers, mixes
  source and independent audio with delays/fades, and emits H.264/AAC MP4 or
  VP9/Opus WebM.
- Subtitle text is rendered by the browser into transparent PNG overlays before
  entering FFmpeg, so Chinese/Unicode text remains available even when the local
  FFmpeg build has no font/drawtext filter.
- The export surface exposes MP4 and WebM formats, source/720P/1080P resolution,
  24/30/60 FPS, bitrate, fit, and mute controls.
- The reference frame-interpolation modes are now executable. `重复补帧` uses a
  constant-frame-rate filter, while `光流法` uses FFmpeg `minterpolate` motion
  interpolation toward the selected target FPS. CRF defaults to 15, persists,
  and participates in H.264/VP9 encoding alongside the bitrate ceiling.
- The FFmpeg response probes the produced file and reports actual frame rate,
  video/audio codecs, dimensions, and byte size. Production coverage verifies a
  10fps source encoded to a 30fps H.264 MP4 with the requested CRF.
- Video-track boundaries now support real overlap transitions: crossfade,
  dissolve, left/right wipe, left/right slide, and circular crop. Timeline
  normalization overlaps adjacent clips by the effective transition duration,
  so playback/export duration and boundary placement stay consistent.
- FFmpeg composes transitional boundaries through an ordered `xfade` chain while
  ordinary cuts continue through `concat`. `淡入淡出` remains a clip-level fade
  through black; crossfade/dissolve/wipes overlap between adjacent clips.
- Audio clips now decode their real waveform peaks through Web Audio and render
  a bounded waveform inside the timeline block. The reference-style horizontal
  gain line is draggable vertically, updates the shared clip `gain`, supports
  Shift fine adjustment, and persists through the inspector/export path.
- Video clips now persist the reference professional flags `mirror`, `reverse`,
  and `audioDetached`. The inspector exposes 镜像/倒放/分离音频 or 还原音频 as
  active-state controls; the preview mirrors immediately, and FFmpeg applies
  `hflip`, `reverse`, and source-audio suppression/reversal respectively.
- Video and image timeline clips now expose persisted visual transforms:
  contain/cover fitting, normalized width/height, X/Y placement, opacity,
  90-degree rotation, horizontal mirror, and vertical mirror. The preview applies
  the same transform live, and the FFmpeg route executes scale/crop/pad,
  transpose, flip, and position composition for every base video clip.
- Legacy timelines created before video transforms were editable migrated the
  old internal `8% / 84%` rectangle to a full-frame video transform, preventing
  existing projects from unexpectedly shrinking after the new inspector shipped.
- Video clips now support a persisted `freezeAt` source time. The editor exposes
  `定格/取消定格` only when the playhead intersects the selected clip, pins the
  preview to that source frame, and FFmpeg repeats the frame for the clip's full
  configured duration before downstream transforms and transitions.
- Video timeline clips now expose the reference 180px context menu. `基础编辑`
  opens a submenu with `定格/取消定格`, `倒放`, and `镜像`; a divider separates
  `分离音频/还原音频`. Active operations show a state dot, and freeze reports
  `不可用` when the playhead is outside the clip.
- Overlay/audio track empty space now exposes the reference `关闭间隙` context
  action. It computes the next gap on the selected track, shifts that clip and
  every later clip left by the measured empty duration, and persists the new
  schedule through normal timeline history.
- The reference timeline tool rail is now functional: Select (`A`), Split (`B`),
  Select Left (`[`), Select Right (`]`), local/EDL undo-redo, left/right frame
  trim, split, bulk delete, magnetic snapping, and 0.5x-4x timeline zoom.
- The Split tool applies at the clicked timeline position. Clip selection supports
  additive Shift/Cmd/Ctrl selection, and bulk operations use the current selection
  set while keeping `selectedClipId` as the inspector's primary record.
- Video timeline nodes now own a persisted workspace of named timelines. The
  editor exposes reference tabs with active markers, add timeline, double-click
  rename, and guarded delete; legacy nodes with one `videoTimeline` migrate into
  a `时间线01` workspace on open.
- Timeline tracks support reference area selection: dragging on empty rail space
  renders a selection rectangle, intersects real clip DOM bounds across tracks,
  and updates the shared multi-selection set used by bulk delete/move actions.
  Clicking without dragging continues to seek the playhead.
- Timeline subtitles now persist a style model rather than only text/timing.
  Font family, size scale, color, background opacity, top/middle/bottom position,
  left/center/right alignment, and outline are editable in the inspector and
  migrate legacy subtitles to reference-safe defaults.
- Timeline audio now follows the reference volume curve from silence through
  `-60 dB` to `+30 dB`. Clip gain remains a linear EDL value, while the editor
  displays and edits dB, applies `0.5 dB/px` drag with Shift precision, and maps
  the compressed reference display position. Video and audio tracks persist
  lock, hide, mute, and solo state; locked tracks reject edit gestures, and
  mute/solo state is forwarded through the canvas export request into FFmpeg.
- Subtitle style is applied while rendering the transparent browser PNG layer;
  position, wrapping, alignment, outline, and background formatting therefore reach
  the same FFmpeg composition pipeline as the base video.
- Smart editing performs real local shot-boundary detection by seeking sampled
  video frames, calculating normalized RGB histograms, applying adaptive
  median/MAD thresholds, and respecting configurable sensitivity plus minimum
  shot duration. Detected source cuts are converted directly into contiguous
  timeline clip segments with per-shot naming and persisted ranges.
- Detection exposes per-source sampling progress and explicit empty/error
  states. Closing the editor aborts in-flight sampling instead of allowing a
  stale commit.
- The single-video trim editor now offers both `完整时间线` and `智能剪辑`.
  Both routes consume the same video-timeline EDL, detector, persistence, and
  editor rather than maintaining a separate quick-editing model.
- Timeline synthesis is a real sequential Canvas renderer: it seeks each source
  clip to its configured in point, draws source frames with contain/cover fit,
  applies clip fades and active subtitles, optionally mixes source audio through
  Web Audio, and records the result through MediaRecorder. The result can
  overwrite the timeline node or append a linked video-generation node.
- The common modal shell now portals to `document.body`, so canvas dialogs are no
  longer trapped below the workspace sidebar stacking context.
- Video frame capture now uses the current player timestamp instead of always
  taking the first frame: complete.
- Node groups use reference 40px side/bottom padding and 80px top padding,
  persist colors, support inline rename, centered run/ungroup actions, group
  membership actions, and collapsed group cards: complete.
- Group execution now exposes the reference run/stop state. Starting a group runs
  eligible generation nodes in canvas order, switches the toolbar to `停止运行`,
  aborts active node controllers, restores interrupted nodes to their previous
  state, and prevents overlapping group runs.
- The reference `批量反推提示词` group action is implemented. It processes every
  image-input node with an image asset, reuses persisted reverse prompts unless
  rewrite is enabled, requests structured Chinese/English/JSON output through
  the configured reverse-prompt model, persists the result on each image node,
  reports progress/failures, and can create connected text result nodes for the
  enabled distribution formats.
- Multi-selection uses the reference floating island above selection bounds with
  add-to-chat, group, and download-all actions: complete.
- Multi-selection islands now match the reference collapse contract. Selections
  with more than two nodes expose `折叠`; any selected collapsed node exposes
  `取消折叠`. The commands set all selected cards atomically rather than toggling
  mixed card states independently.
- Comment boxes wrap member nodes with reference 50px margins and a 36px title
  bar; title editing, styling, membership actions, and linked movement are
  complete.
- Outer-edge alignment, horizontal/vertical distribution, uniform sizing, and
  the `Alt+A` alignment menu are complete.
- Group-wide dragging and comment-linked movement are complete.
- Node-card collapse, split-connection mode, workflow asset menu, and asset selection
  mode: complete.
- Video trim selection and WebM segment export: complete.
- Grayscale video export through frame-by-frame Canvas processing: complete.
- Per-node dock button ordering, visibility preferences, and persisted toolbar
  rendering: complete.
- Generation task history, status filters, node import, and Seedance/Seed3D task
  panels: complete.
- Camera pose controls now persist azimuth, elevation, and distance, and append
  the pose to the image generation prompt: complete.
- Image-to-image, inpaint, inpaint-crop, and outpaint requests use the image edit
  API with multipart reference/mask uploads and local fallback: complete.
- Connected image inputs now become reference images for image-generation nodes:
  complete.
- Real video generation execution with ByteDance task submission, polling,
  result download, asset persistence, and provider task IDs: complete.
- The empty video node body now matches the reference full-frame `NO VIDEO`
  surface, icon, gray text, and violet selected decoration. Same-coordinate
  production SSIM is `0.973905` full-canvas, `0.999638` node-frame, `0.981160`
  Prompt Dock, and `0.984622` editor surface.
- Video node actions now follow the reference conditional contract: the base
  hover island is `134x38`, contains HD/workflow/Dreamina/Asset, and asset-only
  editing actions are appended when a video resource exists.
- HD now executes through `/api/video-enhance`. RunningHUB uses the active CN/AI
  key, bounded media upload, generated enhancement endpoint, and `/query` polling.
  Explicit MediaKit/KWJM model overrides use their reference snake_case endpoints,
  local Data URL/remote source passthrough, `modelName` validation, and
  `/api/v1/tasks/{id}` polling. The executor downloads the output and writes it
  back through the normal node asset repository.
- UW enterprise RH Upscale uses the reference multipart `/v1/videos` transport with
  MP4/size/duration validation, `seconds`, `upscale_model`, resolution, output FPS,
  and `/v1/videos/{id}` polling. The selected RH model override is preferred when
  its enterprise Base URL is configured.
- Cloudinary is now an executable shared media transport rather than a
  connection-test-only setting. The server route validates bounded image/video/
  audio sources, signs the reference `timestamp={timestamp}{secret}` payload,
  posts multipart data to the matching Cloudinary resource endpoint, and returns
  the normalized secure URL/public ID.
- Model configuration now persists an explicit `auto / Base64 / Cloudinary`
  media upload policy. Canvas image and video generation resolve this policy
  through one provider capability path; public-URL providers receive uploaded
  Cloudinary URLs, while native Data URL providers retain their existing
  transport.
- Image-edit requests accept both Data URLs and bounded remote HTTP(S) media
  sources, so Cloudinary outputs can re-enter the shared edit pipeline without a
  provider-specific bypass.
- Video generation now resolves provider contracts before submission instead of
  routing every model through ByteDance. The shared contract layer covers
  ByteDance `/api/v3`, APIMart `/v1/videos/generations` plus `/v1/tasks`,
  generic `/v2/videos/generations`, MiniMax direct video generation, KWJM model
  families, and RunningHUB model-specific creation with `POST /openapi/v2/query`
  recovery.
- Generation output extraction now normalizes task IDs, statuses, provider
  errors, nested `data.content` file URLs, APIMart result videos, unified output
  fields, and RunningHUB `results[].url` responses through one pure contract.
- Provider identity and model are persisted on generation tasks. The task panel
  refreshes and resumes ByteDance, APIMart, unified, MiniMax, KWJM, or RunningHUB
  jobs through the same typed status request without resubmitting generation.
- RunningHUB video references now use the shared binary media endpoint when the
  provider requires uploaded URLs, with explicit key and bounded-size validation.
- RunningHUB Seedance 2.5 now uses the reference
  `bytedance/seedance-2.5-token/{text-to-video|image-to-video|multimodal-video}`
  contract. Request bodies include native audio, last-frame, bitrate, seed,
  output-format, real-person conversion, web-search, image/video/audio references,
  and bounded 30/10/10 media limits.
- Canvas generation requests now carry image, video, and audio reference groups
  through the shared media transport and provider contract. RunningHUB result
  normalization prefers the actual video output when a task also returns a
  generated last-frame image.
- Video nodes expose a persisted `首尾帧` mode for Seedance 2.5. When enabled with
  1-2 images and no video/audio references, it maps to the reference
  `image-to-video` request; otherwise reference media maps to
  `multimodal-video`.
- Video generation now has a model-aware advanced settings surface backed by the
  shared `generation.videoAdvanced` object. Seedance 2.5 exposes native audio,
  returned last frame, real-person conversion, web search, standard/high bitrate,
  MP4/MOV output, and bounded seed controls. MiniMax H3 exposes its frame/reference
  mode, defaulting one or more media references to multimodal mode.
- Video advanced settings now include real reference-media slots for connected
  image, video, and audio assets. Each slot renders the actual asset preview,
  identifies its type, can focus the source node, replace the source payload, or
  remove the target input edge through canvas history.
- Reference-media presentation now follows the source component contract:
  fixed 48x48 thumbnails, 6px horizontal gaps, one-based 12px number badges,
  hover border, 16px destructive controls, compact grouped headers, horizontal
  scrolling, and container-level bounded format warnings. The previous 44/58px
  two-column cards and visible filename/tool rows were removed.
- Reference slots are grouped into image, video, and audio sections and support
  persisted drag ordering. The order is consumed by the Canvas executor before
  upload, so Seedance 2.5 media arrays and H3 first/last-frame semantics follow
  the visible slot order rather than incidental edge insertion order.
- The primary Seedance/H3 reference mode is now an inline video-Dock menu instead
  of a hidden settings toggle. Labels follow the reference:
  `全能参考 / 首帧/首尾帧` for Seedance 2.5 and
  `全能参考 / 首尾帧` for MiniMax H3.
- Reference groups now expose model-specific capacity labels and dashed
  first/last-frame slots. Frame mode labels the first two fixed-size thumbnails
  as `首帧 / 尾帧`, fills missing positions with 48px placeholders, and keeps
  the global reference order authoritative.
- A shared video-reference capability matrix now drives both Dock grouping and
  pre-submit validation. Seedance 2.5 is bounded to `30/10/10`, H3 to `9/3/3`,
  Veo to image-only references, Kling Omni to `7/1/0`, Kling O3 4K to `7/1/0`,
  and frame modes to `2/0/0`. Connected but unsupported media renders an explicit
  model capability warning and cannot reach provider execution.
- Seedance 2.5 advanced fields now reach APIMart-compatible and unified gateway
  bodies as `generate_audio`, `return_last_frame`, `output_format`, and `seed`,
  rather than applying only to RunningHUB.
- ByteDance task cancellation now uses the reference
  `DELETE /api/v3/contents/generations/tasks/{id}` endpoint. The shared task
  runner attempts remote cancellation when its `AbortSignal` is aborted; providers
  without a verified cancellation contract return an explicit unsupported result
  instead of reporting a false success.
- The Canvas generation task panel now exposes a two-step remote cancel action only
  when the provider capability says cancellation is supported. Cancellation uses
  the same persisted provider/model/base URL as recovery and updates the local task
  ledger to `cancelled` only after the remote request succeeds.
- Provider polling now follows the compiled reference lifecycle: up to 720
  attempts at a 5-second interval, preserving the original provider task ID for
  later recovery. KWJM tolerates 12 consecutive transient query failures before
  reporting an error; other providers retain a bounded 3-failure policy.
- KWJM status normalization now rejects missing or unknown provider states with
  `开物基模返回未知任务状态`, matching the reference instead of leaving a task
  indefinitely at `running`. The provider-aware status check lives in
  `generation-provider.ts`; the API boundary and task panel share it.
- Long-running audio tasks now have the same persisted provider recovery surface as
  video and 3D: `音频任务列表`, correct `audio` provider-kind requests, status
  refresh, interrupted recovery, output download, MIME-aware audio asset import, and
  node restoration.
- Task-panel refresh errors preserve the previous queued/running/interrupted record and
  expose a retryable provider message. Only verified provider terminal states advance
  the persisted ledger.
- Manual provider recovery now preserves verified `failed`, `cancelled`, and `expired`
  terminal states instead of throwing through a catch that restored `interrupted`.
  Provider polling also raises a typed terminal error so the Canvas node runner records
  `expired`/`cancelled` instead of collapsing every terminal provider result into
  `failed`.
- Video advanced settings now cover additional verified provider fields:
  Sora `HD`, Veo `首尾帧 / 多图参考`, and Kling `STD / PRO / 4K` modes.
  Internal orchestration parameters are removed before sending provider bodies.
- Google Veo 3.1 now includes the reference Lite model catalog entry and a real
  RunningHUB adapter. The shared route contract covers Lite, Fast, and Pro;
  standard/official/official-ultra channels; text, image, first/last-frame, and
  three-image reference modes. Lite negative prompts and seeds are persisted and
  sent through the verified camelCase body, while unsupported Lite multi-reference
  and image-count overflow are rejected before a request is submitted.
- MiniMax H3 now has a shared provider contract for APIMart, RunningHUB, and the
  unified gateway. It normalizes legacy `1080P` requests to H3's verified
  `768P/2K` output, enforces integer `5-15s` durations and modality-specific
  media limits, separates first/last-frame fields from multimodal references,
  and emits the gateway's `/v1/videos` multipart text-field contract instead of
  the generic v2 JSON body.
- Kling advanced controls now persist negative prompts, CFG scale, native sound,
  multi-shot state, custom/intelligent shot strategy, up to six timed prompt
  segments, and up to three element references. APIMart maps these to its
  reference snake_case contract; RunningHUB O3 maps them to the verified
  `kling-video-o3-{tier}` camelCase contract. Custom APIMart segment durations
  must total the selected duration, while RunningHUB durations may not exceed it.
- RunningHUB Kling 2.6 now exposes the reference `动作迁移` mode with real
  `1 image + 1 video + 0 audio` capability limits. The Dock persists
  `motionTransferMode`, `motionTransferOrientation`, and `keepOriginalSound`,
  switches the prompt contract to optional motion guidance, and sends the
  verified RunningHUB AI App `nodeInfoList` body with image, video, prompt, mode,
  orientation, and original-audio fields.
- Kling 2.6 motion transfer uses a content-aware Dock width and a responsive
  footer boundary. The three motion controls remain in one row at the default
  width, and the footer wraps safely after an intentional narrow resize instead
  of allowing the left controls to overlap the GEN action.
- The shared Kling domain contract normalizes prompts/elements, validates timing
  before a request is sent, and preserves reference-video `keepOriginalSound`
  through APIMart `video_list` and RunningHUB O3 `videoUrl` fields.
  Model grouping now correctly assigns Kuaishou Kling to the Kuaishou provider.
- Kling O3 now exposes the reference-conditional 4K controls. `多图参考` and
  `保留原声` appear only for O3 at 4K, disappear for STD/PRO, and restore their
  persisted values when 4K is selected again. Enabling multi-image reference
  expands the shared capability matrix from `2/0/0` to `7/1/0` and feeds the
  RunningHUB reference-to-video route and original-audio request field.
- Kling O3 4K reference mode now owns the reference two-column media zone:
  “参考视频” at `0/1` and “多角度参考图” at `0/7`, each with a 48px dashed empty
  slot, 9px tracked headings, 10px semantic icons, and a 12px grid gap. The same
  shared 48px thumbnail component serves this zone and the normal grouped list.
- O3 4K zones are now verified with real connected media: one video updates the
  video column to `1/1`, two images update the image column to `2/7`, cross-slot
  drag ordering persists in `referenceOrder`, and deleting the media restores the
  correct `1/7` or `0/1` count and dashed empty state.
- The O3 4K reference zone now lives in the Prompt Dock content layer instead of
  the advanced-settings popover. It precedes a reference-aligned `主提示词`
  heading, so the visible order is dual-column media, main prompt, then footer
  controls.
- O3 prompt details now continue below the main editor in source order:
  `反向提示词`, multi-shot `分段提示词` cards, and `元素引用` cards. The advanced
  popover retains only mode toggles and shot strategy, while all prompt-bearing
  editors live in the Dock body and persist through the same canvas document.
- O3 prompt-detail geometry now follows the source measurements: a 12px flex
  column gap, 6px negative-prompt spacing, 8px card radius, 10px card padding,
  and editor height inherited from the resizable main editor. Segment/object add
  actions moved into compact Dock footer icon controls rather than appearing as
  extra cards in the prompt body.
- The O3 footer now follows the runtime order observed in the reference:
  model, duration, ratio, Kling settings, conditional add-segment/add-object
  controls, then generate. O3 hides the redundant standalone resolution control
  because quality is owned by Kling STD/PRO/4K mode. Add-segment is hidden until
  multi-shot is enabled.
- O3 special controls are now provider-gated through the Effective Base URL,
  model override, and shared `resolveGenerationProvider()`. Only RunningHUB
  exposes the O3 4K mode, Prompt Details, dual-column media zones, and add
  actions. Comfly defaults retain the generic Kling settings surface.
- Non-RunningHUB O3 now renders the measured generic Kling panel instead of the
  general advanced-parameter shell: 288px outer width, 12px padding, and only
  negative prompt, CFG Scale, and generation sound. The negative prompt defaults
  to `blur, distort, and low quality`, CFG uses 0-1 step 0.05, and sound defaults
  off. No unsupported-channel banner is present in the reference surface.
- Shared media-source validation now uses kind-specific MIME allowlists for image,
  video, and audio media. `application/octet-stream` sources use a bounded file
  extension fallback, while unsupported formats such as SVG or executable files
  are rejected.
- The MIME policy is now a client/server-neutral format contract. Connected
  reference slots surface unsupported-format and size-limit warnings before
  generation instead of waiting for the Provider request to fail.
- Real Seed3D-style task execution with subdivision/file-format parameters and
  GLB/GLTF asset persistence: complete.
- OpenAI-compatible speech generation and ByteDance audio task execution paths:
  complete.
- Per-node duration, resolution, aspect ratio, 3D subdivision, and file-format
  controls now feed provider request bodies: complete.
- Interactive two-image comparison and draggable/zoomable panorama preview:
  complete.
- Video depth actions can call a configured Provider depth endpoint with model,
  source frame, and output format; the Next route normalizes JSON/binary depth
  responses into local image assets: complete.
- Full-video depth actions now sample nine frames, infer each frame through the
  configured Provider, apply edge-preserving temporal stabilization, persist the
  stable sequence, and create connected canvas image nodes: complete.
- Provider and local depth workflows now encode the stabilized sequence into a
  real linked WebM video node. The video follows the source duration, samples at
  12 fps, retains every stabilized depth map as an asset, and creates one
  `黑白深度视频` result instead of treating the image sequence as the final video.
- When no remote Provider is configured, the optional local Depth Anything V2
  Small pipeline performs batched Transformers.js ONNX inference on the Next
  server, caches the quantized model, applies the same temporal stabilization,
  and creates the full depth sequence without provider credentials: complete.
- Unconfigured depth actions are explicitly labeled brightness approximation
  rather than being presented as neural depth: complete.
- Video/audio clips now persist an explicit audio-processing chain with
  three-band EQ and sidechain ducking controls. The export route turns every
  non-zero EQ band into FFmpeg `equalizer`, builds a normalized sidechain bus
  from un-ducked audible clips, copies it with `asplit`, applies
  `sidechaincompress` per ducking target, then mixes the processed labels:
  complete.
- Subtitle styling now has five built-in reusable presets plus persisted custom
  presets per timeline. Saving an existing custom name updates it in place;
  applying a preset changes style only and leaves text/timing untouched. Custom
  presets can be removed, and the persisted final style still flows through the
  image-layer export path: complete.
- Custom transition in/out edges now persist a Bezier easing family and wipe
  direction. The export route emits `xfade=transition=custom` with a
  pixel-expression that honors linear, ease-in, ease-out, or ease-in-out
  progress across left/right/up/down wipes: complete.
- The desktop adapter now exposes typed `media:probe-tools` and
  `media:export-timeline` commands. Timeline export probes native
  FFmpeg/FFprobe first and hands the complete EDL payload to the host when both
  are available; unavailable tools explicitly fall back to the Next FFmpeg
  route. About exposes native media-tool diagnostics: complete at the app/host
  boundary. Actual native process implementation remains owned by the packaged
  Electron/Tauri host rather than the browser bundle.

## Phase 2A: Automation Runtime

Status: complete in an open browser; native/background execution remains.

- The automation landing page now matches the reference 832px form container,
  native polling checkbox, two-column title/type row, conditional schedule field,
  action row, plain-text empty state, scheduled-list geometry, and capacity footer.
- The default Automations screenshot audit now records SSIM `0.999523` with a
  `0.995` threshold and identical form/control/footer geometry.
- Due scheduling, 15-second polling, visibility-triggered checks, overlap protection,
  run counts, success/error state, and plugin-scoped enabled/capacity settings:
  complete.
- The plan domain now uses the reference schedule union: `after`, `every`, `daily`,
  `weekly`, and `cron`. The UI edits interval minutes, HH:mm, or a five-field cron
  expression and persists the structured schedule instead of overloading a scalar
  type/expression pair.
- Plans persist through the explicit versioned `uw-next-automations-domain`
  repository, migrate the prior scalar collection, accept the reference
  `uw.plugin.uw.schedule.items.v1` collection, and restore deterministically after reload.
- The reference page intentionally exposes create, delete, and one full due-check
  action rather than per-plan edit/pause buttons. Manual checks evaluate plans whose
  persisted `nextAt` is due, matching the reference runner instead of force-running
  every future plan.
- Active, ended, inactive, and failed status, last result, last success, last check,
  and run count remain persisted internally for runtime and Agent Team consumers.
- The built-in Automation plugin owns `enabled` and `maxItems`. The page checkbox,
  runtime polling, desktop scheduling, plan retention, and visible capacity footer
  share the same settings store; the reference settings collection is migrated.
- Electron/Tauri hosts now receive typed background schedule registrations with the
  mapped host schedule, prompt, and conversation target. Local polling skips
  host-registered plans; disabling the plugin, schedule changes, and deletion cancel
  or replace the host task as needed.
- Remaining: browser-only operation still requires the app tab to remain open. Native
  process integration is supplied by the Electron/Tauri host contract rather than the
  browser bundle.

## Phase 2: Chat And Agent Context

Status: partially complete

- Canvas Copilot history, rename, delete, canvas references, node location, and pre-send
  context assembly: complete.
- Canvas Agent multi-round tool calls for core node CRUD, connection, selection, and run:
  complete.
- Canvas Agent exposes `create_group`, `delete_group`, `create_comment_box`, and
  `delete_comment_box`. The tools validate referenced node IDs, reuse manual
  Canvas geometry/defaults, preserve member nodes on deletion, and return created
  IDs to the tool-result loop.
- Conversation branching and Slash Skill selection/prompt injection: complete.
- Conversation attachment persistence/multimodal input and Canvas tool approval modes:
  complete.
- Home, Copilot, and global chat share model selection, attachments, slash commands,
  conversation storage, checkpoints, and branching: complete.
- Composer Agent presets now include the built-in modes and persisted custom Prompt
  Agents. Selecting a preset becomes the default for new conversations; empty active
  conversations can still switch, while started conversations keep their original
  built-in mode or custom Agent identity.
- Once a conversation has messages, the Composer preset seat is locked to the
  conversation-owned mode/Agent and cannot visually drift with later default changes.
- Custom Agent System Prompts are prepended to the effective Chat System Prompt, including
  compaction requests and all shared sender surfaces. ChatPanel headers render the
  reference fixed 22px AgentPresetLabel from the conversation-owned preset.
- Composer Agent presets expose the reference `查看配置` guide. The 640x600 surface
  includes mode explanation and usage tabs, built-in behavior details, custom System
  Prompt inspection, example tasks, expected outputs, and per-example copy actions.
- Chat context now uses a reference-aligned token estimate with Chinese weighting,
  image cost, recent-turn retention, deterministic checkpoint summaries, and a
  persisted compact boundary. `/compact` exposes the same operation manually:
  complete.
- Chat runs persist running/completed/failed/interrupted state. A reload or runtime
  restart marks stale running requests as interrupted and appends a recoverable
  conversation message: complete.
- Canvas and global ChatPanel headers expose the reference `后台任务` action when a run
  exists. It separates live and settled runs, reports duration/status/model, expands run
  details, stops a live run with two-step confirmation, and clears settled records.
- Canvas and global ChatPanel now expose the reference `对话 / 轨迹` tabs. Conversation
  trajectory persists bounded message, run, model-response, tool-start, tool-success,
  tool-failure, cancellation, failure, and interruption events from every shared sender
  surface.
- Trajectory tool events now normalize `web_search` and `web_fetch` results into
  specialized cards. Search cards show source title, hostname, snippet, and external
  link; fetch cards show the final URL, HTTP status, complete/truncated state, total
  characters, and the next continuation offset instead of raw JSON.
- `web_fetch` is now a read-only global Chat tool whenever the submitted prompt contains
  an HTTP(S) URL, even without a plugin installation. It shares the bounded web-fetch
  route, tool-result overflow, trajectory cards, and desktop no-tool/tool-enabled job
  paths. If the model requests another tool, the existing Canvas/plugin executor remains
  the fallback.
- Global ChatPanel now exposes granted plugin tools when the conversation is in
  `完全访问 + 自动执行` mode. Canvas/filesystem-bound plugins remain Canvas-only because
  the global panel has no live document runtime; clipboard, network, and built-in tools
  reuse the same plugin invocation and host bridge.
- Global plugin tools now honor all three approval modes: `询问` shows the bounded
  tool-call approval dialog, `审查` runs the existing auto-review policy, and `自动`
  executes directly. The approval contract is shared in behavior with Canvas even though
  the global panel only discovers tools available without a live canvas document.
- Global Copilot now exposes a session-history side rail with new conversation,
  selection, branch, rename, delete, and close-history actions. Tool approval mode is
  visible in the shared tab row, and the compact 360px layout keeps these controls out
  of the message viewport.
- Global Chat attachments now persist into the shared asset repository and versioned
  conversation state. Files are shown as removable compact chips and image attachments
  enter the same multimodal Chat request path used by Canvas Copilot.
- `/api/chat` now preserves Provider usage fields and normalizes OpenAI-compatible token
  and cache shapes. ChatPanel shows a 264px context-usage panel with prompt/window totals,
  system/tool/message segments, cache-hit percentage, output tokens, and an explicit
  Provider/estimated source label.
- Provider requests carry an AbortSignal through chat and tool-call rounds, expose a
  send/stop control across Home, Canvas Copilot, and global chat, and persist
  `cancelled` run state: complete.
- Transient chat failures retry with bounded exponential backoff for network,
  timeout, 429, and 5xx errors while terminal client errors fail immediately:
  complete.
- Persisted generation jobs reconcile on application startup: stale
  `running/queued` records become `interrupted`, persisted canvas nodes leave the
  running state, task panels expose the interrupted filter and retry action:
  complete.
- Interrupted ByteDance generation tasks with persisted provider task IDs can
  query the original provider job after reload, download its completed result,
  and populate the current canvas node without resubmitting generation: complete.
- Tool results over 12 KiB now spill into the IndexedDB
  `unlimited-works-chat-tools` repository. The model receives a compact structured
  summary, bounded preview, byte count, result reference, and retrieval instruction.
- The built-in `uw_read_tool_result` tool pages through stored content with bounded
  200-12,000 character reads, offsets, next-offset, EOF, byte count, and total length.
  Oversized result reads do not recursively spill.
- Stored results retain tool call ID, tool name, conversation ID, timestamp, size,
  and complete serialized content, with a 100-record retention cap.
- The desktop adapter now exposes typed durable Chat job commands
  `chat:probe-jobs`, `chat:start-job`, `chat:get-job`, and `chat:cancel-job`.
  No-tool Chat requests use the host when available, persist the native job ID on
  `ChatRun`, poll to completion, and recover completed, failed, or cancelled jobs
  after reload without duplicating a live run: complete at the app/host boundary.
  Production full regression is `250/250`; the focused durable-job case verifies
  the host protocol, `/api/chat` bypass, reload recovery, and duplicate-consumer
  guard.
- Desktop sessions now expose `chat:append-events`, `chat:list-events`, and
  `chat:clear-events`. Locally committed trajectory events are mirrored in bounded
  batches, while startup merges host-owned history by event ID without duplication.
- Host session events retain message, run, model-response, tool, cancel, failure,
  and interruption history outside the React ChatRuntime lifetime.
- Hosts that advertise `supportsTools` can now run tool-enabled Canvas Agent jobs
  through `chat:submit-job-tool-results`. The Canvas route registers a
  conversation-scoped executor, completed tool results are persisted on the run
  before handoff, and duplicate `pendingToolCalls` are not executed again. A
  regression forces the first result handoff to fail, reloads before completion,
  then verifies the cached result retries successfully while the Canvas tool was
  executed exactly once: complete at the app/host protocol boundary.
- A second durable path covers the case where no Canvas route is mounted.
  `resolveConversationToolExecutor` prefers the registered local Canvas executor;
  on non-Canvas routes, a desktop host advertising `nativeCanvasTools` executes
  pending tools through typed `canvas:execute-tool` with conversation/project
  scope and returns a bounded result for `chat:submit-job-tool-results`.
  Canvas-route recovery waits for the local executor rather than racing it,
  preserving one execution and the open document's live semantics.
- Remaining: the Electron host now owns the durable Canvas document store and
  node/edge/group/comment executor behind `canvas:execute-tool`. `run_node` must
  still be connected to a provider-backed host runtime before closed-tab
  generation is considered complete.
- Model configuration now preserves the reference `chatApiFormat`,
  `contextWindowTokens`, `maxOutputTokens`, and `responsesStore` metadata instead
  of discarding protocol fields during catalog construction.
- `/api/chat` now implements OpenAI-compatible Responses request translation:
  system prompts become `instructions`, multimodal user content becomes
  `input_text`/`input_image`, assistant tool calls and tool results become
  `function_call`/`function_call_output`, and nested Chat tool definitions are
  flattened to Responses function tools.
- Responses output parsing now restores assistant text, function calls, Provider
  usage, cache tokens, and response IDs. The selected model's protocol is carried
  through the shared Chat sender and the desktop durable-job request.
- Chat Completions remains the default for models that do not declare a protocol.
  Production regression verifies a true `/v1/responses` round trip plus the UI
  propagation path for the default `DeepSeek Flash` Responses model.
- Responses models now implement the reference `responsesStore` modes. `auto`
  stores and continues only when a prior response ID exists, `on` stores from the
  first request, and `off` remains stateless. Continuation trims input to the last
  user message or function-call output, omits repeated instructions, and sends
  `previous_response_id`.
- Conversation records persist `lastResponseId`, tool rounds feed each returned
  response ID into the next request, and desktop durable jobs receive and return
  the same continuation identity. Production regression verifies two user turns,
  a Responses tool round, and the stateless `off` mode.
- Native Gemini now activates for the official `generativelanguage.googleapis.com`
  host when the model name starts with `gemini-`, or when a model explicitly
  declares `geminiChatApiFormat: "native"`. Other Gemini-compatible proxy routes
  remain on Chat Completions.
- Gemini native requests use `/v1beta/models/{model}:generateContent`, convert
  system prompts to `systemInstruction`, user media to `inlineData`/`fileData`,
  tool definitions to `functionDeclarations`, assistant calls to `functionCall`,
  and tool results to named `functionResponse` parts.
- Gemini responses restore text, function calls, synthetic stable call IDs,
  response IDs, usage, and cached-content tokens. Production regression verifies
  the official endpoint selection, multimodal request shape, response parsing, and
  a complete tool-round continuation.
- Native Anthropic Messages is now supported for official Anthropic hosts,
  `/anthropic`-compatible gateways, and per-model protocol overrides. System
  prompts, data/remote images, assistant tool calls, tool results, token limits,
  and tool schemas are converted to the reference `messages`, `system`, `tools`,
  and `tool_choice` contract. Response text, tool use, usage, cache-read tokens,
  and message IDs normalize back into the shared Chat result.
- Anthropic stream parsing handles `message_start`, text and JSON tool-use block
  deltas, `message_delta` usage, and stream errors. Model configuration can now
  persist `chat-completions`, `responses`, `anthropic-messages`, `gemini`, or
  automatic protocol detection; catalog synchronization assigns Anthropic
  models to their native protocol instead of routing them through Chat
  Completions.
- Chat now requests streaming by default. `/api/chat` transparently proxies upstream
  SSE for Chat Completions, Responses, native Anthropic Messages, and native Gemini while preserving each
  protocol's endpoint and request body.
- `chat-stream-parser.ts` restores incremental Chat Completions content and
  fragmented tool arguments, Responses text/function-call events and completed
  usage, Anthropic text/tool-use events, and Gemini text/function-call chunks.
- Chat messages are inserted on the first delta and updated in place. Tool rounds
  reuse the same assistant message, while upstream JSON responses still fall back
  to the existing non-stream normalization path.
- Production regression proves text renders before an SSE stream closes and
  verifies raw streaming proxy behavior for Responses and Gemini endpoints.
- Responses models can enable a per-model `responsesBackground` mode for no-tool
  messages. Requests use `background:true`, `store:true`, and non-streaming output;
  `ChatRun` persists the provider response ID and lifecycle status.
- `/api/chat` now accepts `retrieve-background`, validates the Responses endpoint,
  performs authenticated `GET /responses/{id}`, and normalizes queued, in-progress,
  completed, failed, incomplete, or cancelled payloads.
- `/api/chat` also accepts `cancel-background`, validates the Responses endpoint,
  performs authenticated `POST /responses/{id}/cancel`, and returns the normalized
  cancelled state. Active Chat controls bind the provider response ID before polling,
  so stopping a live run and stopping a recovered persisted run both cancel the remote
  provider task rather than merely aborting local polling.
- The shared Chat sender polls provider background tasks to completion and preserves
  cancel/abort behavior. ChatRuntime resumes persisted background runs after reload
  from the same provider response ID instead of marking them interrupted or
  resubmitting: complete for no-tool Chat.

## Phase 3: Project And Asset System

Status: partially complete

- Real project directory handles and persisted File System Access handles: complete.
- Electron/Tauri project directories now use typed native path selection and host
  `read-text`, `write-text`, list-directory, and delete-file commands. Canvas save/load,
  text-file browsing, and backup lifecycle no longer require a browser FSA handle in a
  desktop host.
- Canvas/full-workspace project writes to `Workflow/` with permission checks: complete.
- Desktop project saves now use atomic host write contracts for text and base64 data,
  followed by byte/content verification before the Canvas reports a successful save.
  Canvas JSON, project text creation, and binary uploads share the same safety boundary.
- Project-folder canvas loading with file-picker fallback: complete.
- Redundant project backups, backup pruning, listing, and restore: complete.
- Project backup panel now opens immediately with loading state, lists backup
  timestamps and sizes, creates a backup on demand, restores canvas/assets, and
  deletes selected backups through the real directory handle: complete.
- In Electron/Tauri, deleting a project backup uses the host recycle-bin command rather
  than permanent deletion. Automatic retention pruning remains an explicit bounded cleanup
  path.
- Nested project-directory browsing, file preview, and JSON canvas loading: complete.
- The project file browser can create new folders in the current directory through
  the same native/FSA repository boundary as upload, preview, and trash actions.
  Native hosts receive the typed idempotent `filesystem:create-directory` command;
  browser FSA projects create each bounded path segment and immediately refresh
  the folder listing.
- Project landing page geometry now matches the measured reference title, action
  order, search/sort controls, grid/list toggles, and empty-state placement:
  complete.
- Project cards now follow the reference lifecycle: `16:10` grid cover area,
  `64x48` list cover, opened-at timestamp, Canvas deep link, and direct
  `从最近项目中移除` action. Removing a recent project deletes only the local
  project record/handle and never the on-disk directory.
- Populated project grids now use the reference
  `repeat(auto-fill, minmax(220px, 1fr))` density with a two-column base layout.
  At 1440px the measured result is five columns; below the medium breakpoint it
  remains two columns.
- A same-data six-project audit now measures the reference and replica at
  1440x900. Heading, search, sort, and card geometry are identical, no global
  canvas tool island is visible on Projects, and the production screenshot reaches
  `0.999989` SSIM. `npm run audit:projects` reproduces the capture and enforces
  the threshold.
- Global Canvas tool islands are now mounted only on Home. Canvas owns its own
  viewport chrome, while Projects, Skills, Plugins, and Automations no longer
  inherit the Home overlay.
- Project search now uses the reference `搜索项目名称或路径` placeholder and
  clear action. Sorting uses the native three-option select, and empty/count copy
  distinguishes no projects from no matches and reports how many records are
  currently visible.
- Project folder opening now fails explicitly when the browser exposes no
  File System Access directory picker. It no longer opens the unrelated
  `新建项目` modal or implies that a folder was selected.
- Home and Projects now share one project-directory opener. Home opens the real
  selected project and enters its Canvas deep link; unavailable browser APIs
  remain on the current page with an explicit transport error.
- Reopening an already registered project directory now refreshes the existing
  project record instead of adding a duplicate. Desktop paths compare normalized
  roots; browser directories use real `FileSystemDirectoryHandle.isSameEntry`.
- New projects can now select a directory before creation. Desktop hosts receive
  idempotent directory creation for the root, `Workflow`, `Workflow/Backups`,
  `Content`, and `Config`; browser FSA handles initialize the same tree and are
  persisted before the project record becomes usable.
- Project cover loading now follows the reference root `cover.jpg` contract.
  Electron/Tauri reads through `filesystem:read-base64`; browser FSA reads only
  when read permission is already granted, avoiding page-load permission
  prompts. Missing covers retain the measured gradient fallback.
- Browser project-cover loading is now verified with an actual OPFS
  `FileSystemDirectoryHandle`, not a mock object. The handle is persisted in the
  project database and its root `cover.jpg` reaches the shared card renderer.
- Browser FSA new-project initialization is now exercised with a real OPFS
  handle: the project card is created, the complete directory tree exists, and
  the actual handle is retrievable from the project database.
- Home now reuses the same project cover hook and ranks recent projects by
  `updatedAt` before taking three entries. The grid is therefore the reference
  `新建项目 + 最近 3 个项目` four-cell layout instead of allowing a second row.
- Home recent-project cards now follow the reference selection contract. A single
  click selects the project and updates the Composer's
  `在「…」中新建会话` context; a double click enters that project's Canvas
  deep link. Selection is a persisted project-domain value rather than being
  overloaded onto the unrelated workspace ID.
- Workspace persistence now separates `selectedWorkspaceId` from
  `selectedProjectId` and migrates legacy records where a project ID had been
  stored in the workspace slot. This removes the previous cross-domain
  identity shortcut from Home, Composer, and global Chat skill scoping.
- Home Composer submission now queues the selected project prompt, enters that
  project's Canvas route, opens the Canvas ChatPanel, and dispatches the prompt
  with the conversation created for the selected project. The handoff is stored
  separately from the Canvas document, claimed atomically to prevent duplicate
  Strict Mode sends, cleared only after completion, and restored as a ChatPanel
  draft when an in-progress handoff survives a reload.
- Home-originated Chat context also preserves command behavior. `/compact`
  remains the exact compact command instead of being wrapped inside the normal
  Canvas reference context; the normal canvas-aware request path is retained for
  all conversational prompts.
- Asset folders support nested breadcrumbs, creation, rename, recursive delete,
  drag-to-folder movement, folder tags, and reload restoration. Folder and asset
  mutations use IndexedDB v2 transactions: complete.
- Workflow assets can persist selected nodes, internal edges, groups, and comments,
  then instantiate a new ID-safe copy back into the canvas:
  complete.
- Asset metadata persistence for favorites, tags, hidden state, source-node linkage,
  and workflow membership: complete.
- Asset panel advanced search, status filters, sort modes, date grouping,
  thumbnail scaling, and fill modes: complete.
- External asset libraries connect through persisted File System Access handles,
  recursively scan supported image/video/audio/3D files, deduplicate by library
  path, import into the asset store, and support removal: complete.
- Electron/Tauri external asset libraries use native directory selection,
  recursive directory listing, and bounded base64 media reads through the desktop
  bridge. They share the same 8-level/400-file limits, path deduplication, tags, and
  asset store persistence as browser FSA libraries.
- Asset panel multi-select supports mixed asset/folder selection, counts, bulk tag
  addition and removal, and persisted updates across both asset and folder stores:
  complete.
- Assets can be soft-deleted into an application recycle bin, restored to their
  previous folder, permanently deleted, or cleared in bulk:
  complete.
- Recycle-bin retention is configurable from system settings. Expired trashed
  assets are purged on shell hydration, while `0` keeps them indefinitely:
  complete.
- Asset create, update, trash, restore, and permanent-delete state changes now
  commit to IndexedDB before updating the visible store, preventing a fast reload
  from resurrecting an uncommitted optimistic record:
  complete.
- Folder cards support image cover assignment with persisted asset ID,
  incrementing cover revision, updated timestamp, and restored thumbnails:
  complete.
- Asset cards now expose the reference download action. A shared save layer
  sanitizes filenames, derives missing extensions from MIME/kind, uses native
  save-path selection plus `filesystem:write-base64` on Electron/Tauri, and
  falls back to a real browser download. Multi-selected node downloads use the
  same contract instead of duplicating anchor logic.
- Assets linked to canvas nodes now persist `sourceNodeId` and expose the
  reference `聚焦资产节点` action. Focusing selects the source node and reuses
  the canvas viewport focus function, including the configured focus padding.
- Remaining: application-managed IndexedDB assets cannot be moved into an OS
  recycle bin because no standalone native file exists; project files use the
  native trash path where available.

## Phase 4: Skills And Plugins

Status: partially complete

- Skill directory loading, resource indexing, persistent handles, and Slash invocation:
  complete.
- The public reference catalog now supplies all 74 built-in records (73 visible),
  including full Markdown bodies and embedded resources, instead of the previous
  three lightweight placeholders. Catalog initialization is versioned, lazy
  loaded through the Skills domain chunk, and excludes the five `devOnly`
  records plus the hidden internal canvas-operations skill.
- The populated Skills page now uses the reference three-column card grid,
  artwork tile, filters, count/restore controls, and skill-detail
  enable/delete surface. `npm run audit:skills` reaches `0.996653` SSIM with a
  `0.985` enforced threshold.
- Electron/Tauri hosts can install skill directories through native path selection,
  directory listing, `SKILL.md` reads, and nested text/binary resource reads. The loaded
  skill body and bounded resource snapshots persist in the same skill repository as FSA
  imports, so the original directory is not required after installation.
- Skills landing-page container and toolbar geometry now match measured reference
  positions, including the x=208 content origin and right-aligned refresh/install
  actions: complete.
- Project-scoped skill ownership, project-filtered Canvas Slash/Agent skills, and
  project context propagation from the canvas Copilot: complete.
- General → 技能 now matches the reference management surface: search, select-all,
  reset-to-bundled, selected export, install, edit, enable/disable, and delete.
  The panel is functional rather than a static settings row.
- Skill Markdown parsing now owns frontmatter for `name`, `description`,
  `when_to_use`, `category`, `user-invocable`, and
  `allow_implicit_invocation`. Persisted skills migrate to the new `implicit`
  field while Slash-only callers remain backward compatible.
- Skill installation supports directory handles, browser directory snapshots,
  Markdown files, ZIP archives, and the wizard. The ZIP reader is dependency-free
  and supports stored/deflate entries. Resource metadata and text snapshots are
  stored separately so `{{file:path}}` references can be expanded after reload.
- Same-scope/same-name installs update the existing skill instead of appending a
  duplicate. Removing a skill deletes its persisted directory handle and resource
  snapshot.
- Home, global chat, Canvas Copilot, and automation prompts now pass through the
  shared skill runtime. Explicit Slash skills and relevance-matched implicit
  skills add their full rules to the system prompt; other implicit skills remain
  available as a scoped catalog.
- Skill resource expansion rejects absolute and traversal paths, caps each expanded
  resource, preserves missing-resource markers, and bounds total injected skill
  context.
- Plugin TypeScript compilation, network-disabled Worker execution, tool inspection, and
  manual tool runner: complete.
- Plugin Creator now uses the real TypeScript compiler for syntax diagnostics,
  rejects runtime imports, enforces 256 KiB source/1 MiB program limits, and returns
  a SHA-256 program identity instead of a visual-only validation message.
- Draft validation parses the manifest with stable ID/semver/capability checks,
  executes `describe()` in the isolated Worker, and enforces unique tool names,
  descriptions, handler existence, and object input schemas before preview or install.
- Preview compiles the same validated artifact, binds it to the active conversation,
  exposes declared capabilities for grant/revoke, and runs selected tools through the
  existing capability-gated Worker bridge. Preview state is ephemeral, excludes
  installed duplicates, and clears on input changes, conversation changes, close, or
  unmount.
- Compiled plugin programs are cached by source for repeated preview and Agent tool
  calls, bounded to 24 entries, so validation does not force a fresh TypeScript
  compilation on every invocation.
- The validation report exposes compiled size, tool names, capability declarations,
  and the program hash; install and preview consume the same report instead of
  maintaining separate checks.
- Installed and built-in plugin cards now open a full plugin-detail surface with
  identity/version, runtime components, usage steps/examples, host state, declared
  capabilities, per-capability grants, tool inventory, and source editing for custom
  plugins.
- Plugin lifecycle is explicit: enabled plugins must be stopped before uninstall,
  uninstall requires confirmation, and disabled plugins retain their metadata until
  removal. Built-in catalog entries share the same detail view.
- Market/bundled reinstall is no longer instantaneous. A persisted operation ledger
  exposes verifying, applying, completed, failed, and cancelled states with progress,
  error text, recent-operation retention, and cancellation during verification/apply.
- Operations left in verifying/applying when a page closes are reconciled to failed on
  shell hydration instead of appearing permanently active.
- Built-in native dependencies use an allowlisted server probe instead of static
  readiness labels. The probe searches `PATH` with executable-bit checks, records the
  resolved path, and captures the first tool version line under a bounded timeout.
- Video processing requires both FFmpeg and FFprobe. Built-in cards, plugin detail,
  runtime badges, and host readiness consume the same dependency result; missing or
  unreadable dependencies are shown explicitly and prevent a false `ready` state.
- Dependency checks can be refreshed from plugin detail. Client state is shared through
  a dependency runtime mounted by the app shell rather than being fetched independently
  by every card.
- Plugin manifests can declare grouped text, number, boolean, and select settings.
  Validation enforces setting IDs, kinds, defaults, duplicate detection, option shape,
  and a 50-entry limit; settings persist per plugin and are cleared on uninstall.
- Installed enabled plugins render their setting slots in detail. Values are not UI-only:
  Worker invocations receive a frozen settings snapshot through
  `uw.settings.get()`/`uw.settings.snapshot()`, shared by preview, manual runs, and Agent
  tool calls.
- Component switches persist per plugin/component and are honored by the runtime.
  Disabling a tool component removes it from manual execution and Canvas Agent tool
  discovery; detail reports component state and disables tool execution when no tool
  component remains enabled.
- Plugin settings and component preferences survive reload while installed, and both are
  removed together with permissions on uninstall.
- Built-in video processing now exposes executable `probe_video` and
  `extract_video_frame` tools instead of metadata-only capability cards.
- `/api/plugins/video-processing` accepts only supported base64 video Data URLs up to
  32 MiB, writes a randomized temporary file, invokes fixed FFprobe/FFmpeg argument
  sets, caps frame output, and always removes the temporary media.
- `probe_video` returns normalized FFprobe JSON; `extract_video_frame` returns a PNG
  Data URL at a bounded timestamp. Both are available in plugin detail and the manual
  runtime, and built-in tool bindings are included in Canvas Agent discovery.
- Native dependency install plans are generated server-side for known package managers:
  Homebrew on macOS, winget/choco/scoop on Windows, and apt/dnf/pacman guidance on Linux.
  Only manager commands that do not require elevation are exposed as automatic installs;
  Linux `sudo` plans remain copy-only.
- Electron/Tauri hosts now own dependency discovery, install planning, and package-manager
  execution through typed `plugin:probe-dependencies`,
  `plugin:plan-dependency-install`, and `plugin:run-dependency-install` commands. The
  desktop capability path is preferred before the Next API fallback.
- Pure, network, and terminal source-plugin tools now use the typed
  `plugin:execute-tool` desktop contract when `nativePluginRuntime` is advertised.
  Requests carry the plugin ID, compiled program identity and bytes, tool input,
  granted capabilities, frozen settings, and a bounded timeout. The browser
  adapter validates program byte metadata, capabilities, settings, request/result
  size, and host response shape before accepting the result.
- Clipboard, canvas, and project-filesystem plugins deliberately stay on the
  capability-gated browser Worker. Those capabilities currently depend on
  application-owned RPC methods, so selecting the native executor would otherwise
  bypass the live grant bridge. The route is explicit and covered by regression,
  not a silent fallback.
- The install endpoint rechecks dependency health first, bypasses execution when already
  ready, runs only fixed server-generated argument arrays with a 15-minute timeout, and
  rechecks results afterward. The UI exposes command copy and explicit auto-install.
- Built-in 网页搜索 now follows the reference provider switch. Its persisted
  `搜索提供方` setting is `豆包搜索` or `关闭`; byted mode delegates the
  `web_search` contract to the installed 豆包搜索 plugin and its credentials,
  while off mode removes the runtime tool from detail and Agent discovery.
- The legacy HTML parser route remains bounded to 500-character queries, 1-10 results,
  and 15-second requests, and discards non-HTTP(S) URLs. HTML entities, redirect URLs,
  tags, and malformed rows are normalized without executing page markup.
- The provider bridge reuses 豆包搜索's Global/Custom edition, primary/fallback keys,
  traffic tag, and network capability. Search results are available through plugin
  detail, the manual runner, and Canvas Agent bindings.
- The built-in 豆包搜索 now exposes a real `web_search` tool backed by the reference
  Volcengine endpoints: Global search, Custom web/image search, primary/fallback keys,
  `X-Traffic-Tag`, time range, authoritative-source filtering, and query rewriting.
  Request/response normalization lives in `lib/doubao-search.ts`, and the Next route
  rejects missing keys before network access.
- 豆包搜索 now also exposes `web_fetch`. It accepts public HTTP(S) URLs only, converts
  GitHub blob/repository links into raw/README reads, extracts HTML text, rejects
  private DNS/IP targets, bounds responses to 4 MB, and returns paginated
  `startChar/nextStartChar/truncated` metadata for follow-up reads.
- Built-in 语音输入 now exposes a real `transcribe_audio` tool. Audio Data URLs are limited
  to common audio MIME types and 25 MiB, forwarded as multipart to the configured HTTP(S)
  transcription endpoint, and normalized from `text`, `result`, `transcript`, or nested
  `data` response shapes.
- Voice plugin settings now provide endpoint, optional Bearer API Key, and language.
  Requests use a 30-second timeout, and API details are passed only to the configured
  endpoint. The tool is available in plugin detail, the manual runner, and Agent bindings.
- Built-in 终端 now exposes a controlled `run_terminal_command` tool behind a dedicated
  `terminal` capability grant. Programs are limited to `pwd`, `ls`, `rg`, `wc`, `uname`,
  `ffprobe`, and read-only git subcommands.
- Terminal execution uses argument arrays without a shell, a fixed workspace working
  directory, at most 50 bounded arguments, path-escape checks for file-oriented commands,
  read-only git option filtering, 1-30 second timeouts, and 4-512 KiB output caps.
- Timeout and output settings persist through plugin settings. Results expose stdout,
  stderr, exit code, cwd, and truncation state; invalid programs/options fail explicitly.
- Built-in Agent 循环 now controls the actual shared Chat/Canvas tool loop. Installed
  settings clamp `maxToolRounds` to 1-12 and `maxConsecutiveToolFailures` to 1-6; absent
  or disabled plugins use the reference defaults of four rounds and two failures.
- Consecutive tool failures reset after a successful tool result and stop the loop when
  the configured threshold is reached. The policy is shared across every `useChatSender`
  surface rather than duplicated in individual chat panels.
- Built-in 子智能体 now exposes a real `spawn_subagent` tool. It resolves the current Chat
  channel unless a model override is configured, applies a dedicated System Prompt, and
  sends one bounded task/context request through the existing chat route.
- Subagent requests intentionally expose no tools, limiting execution to one layer instead
  of allowing unbounded recursive subagents. Task/context is capped at 60,000 characters,
  empty model output fails explicitly, and results report the actual model and task.
- Successful subagents persist a one-shot child conversation with prompt, response, model,
  and parent identity. The ChatPanel `子智能体` action lists those records and opens a
  read-only conversation whose composer is replaced by the reference one-shot boundary.
- Built-in Auto review adds a third tool approval mode beside Ask/Auto. When installed and
  enabled, Canvas Copilot cycles Ask → Auto → Review → Ask and displays a distinct review
  state.
- Review mode performs a separate no-tools Chat request before canvas tool execution,
  requesting strict JSON with `allow` and `reason`. Missing plugin/API configuration,
  provider errors, malformed JSON, and missing `allow` all fail closed.
- Tool names/arguments are bounded before review, denied calls surface the review reason,
  and approved calls continue through the normal Canvas tool path. MCP token-authorized
  tools retain their explicit-grant bypass.
- Built-in 智能体团队 now owns a persisted shared task repository. Agent/manual tools
  `team_create_task`, `team_list_tasks`, `team_update_task`, and
  `team_create_automation` provide task, dependency, and schedule access without a
  separate server process. The compiled reference aliases `team_task_create`,
  `team_task_claim`, `team_task_complete`, and `team_task_list` are also executable
  against the same repository.
- Plugin detail embeds the same task board used by the tools. Tasks support title,
  description, assignee, todo/in-progress/blocked/done status, timestamps, status updates,
  deletion, default assignee, and a 1-200 task retention limit.
- Canvas and global ChatPanel headers now expose the reference 500px `智能体团队` action
  when the built-in plugin and its UI component are enabled. Its roster includes the
  current session and configured Agent presets, with current/running state, model,
  member-session entry, and a 320px compact form when there is one member and no task.
- Shared-task cards expose reference fields for owner, ready/blocked state, dependency
  titles, write scopes, status, expandable descriptions, and session filtering. Task IDs,
  `sessionId`, and `writeScopes` are persisted with the shared domain.
- Team tasks now have validated dependency graphs. Self-dependencies, missing task IDs,
  cycles, starting/completing before dependencies finish, reverting a completed upstream
  task, and deleting a task that still has dependents all fail explicitly.
- Dashboard dependency chips/selectors drive the same domain rules as Agent tools.
  Unavailable status choices are disabled, while validation errors surface inline instead
  of becoming silent UI state.
- A task can own one linked automation. `team_create_automation` and the board share the
  automation repository, return the existing schedule instead of duplicating it, and link
  directly to `/automations`; deleting an unreferenced task also removes its schedule.
- Team task state survives reload and is shared immediately between the plugin UI, manual
  runner, and Canvas Agent, avoiding a second parallel project-management model. Its
  version 3 migration normalizes pre-dependency/pre-session persisted tasks, and retention
  trimming never removes a task that is still referenced.
- Plugin landing-page content origin, tabs, creator action, and empty-state geometry
  now match measured reference positions: complete.
- The Plugins header now includes the reference width-defining information mark,
  natural-width tab contract, 12px creator/market actions, and single-owner
  empty-state action spacing. `npm run audit:plugins` reaches `0.999646` SSIM
  with a `0.99` enforced threshold.
- Plugin view tabs now use the reference effective cascade: the tab list keeps
  the live `zinc-200` border, the active tab keeps the `zinc-900` underline and
  inherited `zinc-100` text, and inactive tabs remain `zinc-500`. This replaces
  the mismatched workspace `dark:` overrides with measured runtime semantics.
- Portal dialogs now inherit the active document theme at the shared `Modal`
  boundary. Plugin creator tabs, editor surfaces, and action buttons use the
  reference gap, current-border, 38px control height, and icon/text composition;
  the regression checks the real dark portal and computed colors.
- Plugin Worker execution uses a 30-second budget so slow host RPC round trips do
  not produce false capability failures under heavy browser load: complete.
- Network capability enforcement and namespaced plugin tools exposed to Canvas Agent:
  complete.
- Capability-gated host RPC for clipboard, canvas node operations, and the
  connected project filesystem: complete.
- Manifest capabilities and user grants are now distinct. Grants persist per plugin
  and capability, can be granted or revoked from plugin detail and the runner,
  and are cleared when a plugin is installed or removed: complete.
- Canvas Agent exposes only plugin tools whose declared capabilities have all been
  granted: complete.
- The built-in plugin view lists bundled runtime capabilities with real ready,
  missing, checking, or probe-error dependency status: complete.
- Process-isolated plugin execution now has a standalone host runner at
  `scripts/plugin-host-executor.mjs`. It validates the compiled program/hash/byte counts,
  executes in a separate Node process with only `uw.settings` and bounded console, and
  enforces sync/async timeouts and 4 MiB input/result bounds. Network, terminal,
  clipboard, canvas, and filesystem capabilities remain on the browser Worker until a
  typed host bridge or OS-level sandbox is available. The provider-specific Doubao
  search catalog/runtime and native dependency installation are complete at the
  app/host boundary. The Electron host advertises `nativePluginRuntime` and routes
  eligible pure/network/terminal tools through the persistent host runner; live
  canvas/filesystem/clipboard grants remain on the browser Worker.
- `scripts/desktop-host-command-runner.mjs` now provides the stable stdin/stdout
  dispatcher for host commands. It routes `plugin:execute-tool` through a real child
  process, provides `app:get-info`, titlebar-theme, and notification responses, validates
  request/response bounds, and rejects unknown commands explicitly. The Electron shell
  uses this dispatcher without duplicating the security and protocol checks.
- `scripts/desktop-host-server.mjs` now turns the command dispatcher into a long-lived
  NDJSON host protocol instead of requiring one process per command. Requests and
  responses are correlated by ID, independent commands may run concurrently, malformed
  or oversized lines fail without terminating the host, and the atomic Canvas workspace
  survives across calls. Production regression launches the real process, sends
  concurrent requests, rejects an unknown command, then creates and reloads a host-owned
  Canvas node through the same session.
- The persistent host now owns native project-file semantics used by the browser bridge:
  absolute-path validation, bounded UTF-8 and base64 reads/writes, atomic temp-file and
  rename commits, directory creation/listing, regular-file deletion, and real
  FFmpeg/FFprobe command probes. A production regression writes/read-backs project JSON
  and binary media through the same host session, inspects the directory listing, deletes
  the text file, and verifies the probe result shape.
- A real Electron window now loads the production Next application through a sandboxed,
  context-isolated preload. The custom frame exposes the reference titlebar controls,
  advertises native dialogs/filesystem/media/Canvas/plugin capabilities, forwards trusted
  host commands, opens/closes/restores the window, uses Electron native notifications,
  open-path, and trash commands, and owns the host process lifetime.
- Electron regression launches the real application bundle against an existing Next
  server, verifies the preload API and titlebar controls, invokes `app:get-info`, writes
  and reads a native project file, and closes cleanly. A second regression launches with
  no external server, verifies `desktop:app` starts `next start` on the configured port,
  hydrates the real Home route, and shuts the child runtime down with the window.
- Electron now advertises and implements `nativeChatJobs`. A provider-backed regression
  starts a real job through preload IPC, receives a mock Provider tool call, submits the
  result through `chat:submit-job-tool-results`, runs the second tool round, verifies the
  final content and usage in the persisted job snapshot, and confirms execution does not
  route through the renderer.
- Electron provider-catalog regression invokes `models:list-catalog` through preload IPC
  against a real OpenAI-compatible `/v1/models` server. It verifies the native host result,
  provider hint, model normalization, and capability advertisement without using the
  renderer `/api/models` fetch path.
- Electron memory regression invokes `get_webview_memory_snapshot` through preload IPC and
  verifies a positive aggregate process working set plus coherent system total/available
  memory values. No native values are fabricated in browser-only mode.

## Phase 5: Settings Depth And Desktop Boundaries

- General → 提示词 now includes the reference Agent preset section with separate built-in
  and custom card groups, persistent new-task default selection, per-card configuration
  guides, custom Agent creation/edit/delete, and existing generation-runtime linkage.
- The reference `让 Agent 帮我创建预设模式` flow now calls a real no-tools Chat request,
  requires strict JSON `{name, systemPrompt}`, validates fields locally, persists the
  returned custom Agent, and surfaces missing API/configuration or malformed responses.
- The settings overlay now matches the reference 800x800 panel, 188px navigation,
  top-right close control, 40px primary tabs, and 28px General sub-tabs.
- The General/Interface page now matches the reference full-width theme row,
  44x24 switches, left-aligned segmented controls, full-width window-size choices,
  and configuration import/export placement.
- Prompt library persistence, editing, import/export, and Slash integration: complete.
- Editable shortcut bindings, conflict checks, per-key reset, and Canvas runtime use:
  complete.
- HUD visibility, performance render mode, canvas autosave toggle, and image import
  compression: complete.
- Canvas General settings now match the reference control ranges: zoom sensitivity
  `0.1-2`, focus padding `0.25-1`, island button count `5-15`, and custom default
  node width `225-840` at step 5.
- Default node size is now a persisted `default/custom` model. Ordinary node creation
  and Canvas Agent text-node creation apply the custom dimensions; specialized
  filmboard and named-route sizes remain independent.
- Focus padding now drives selection fit zoom. The global fit remains fixed at 100%,
  while selected-node and automatic fit focus use the persisted padding fraction.
- Legacy percentage focus padding values normalize to fractions during hydration.
- ChatPanel Agent default text, image, and video model controls now use searchable,
  vendor-grouped selectors backed by the live model catalog instead of static buttons.
- Default image/video models are applied to newly created canvas nodes, and the
  default text model is used for Agent-created text nodes.
- Prompt optimization modes are persisted independently for image, video, audio,
  text, storyboard polishing, and storyboard addition. Legacy single-mode values
  migrate to all six targets.
- Reference-image auto-description now selects and persists a concrete Chat model ID
  from the live catalog.
- Reverse-prompt settings persist a default Chat model, mode, custom template, and
  Agent preset. Default/custom templates plus prompt-lighting instructions are used
  by the real image-analysis runtime.
- Prompt optimization persists a shared optimization model and per-target
  `mode/customPrompt/agentId` configuration. Default templates and custom/Agent
  inputs are available for all six targets.
- Prompt Agent presets now persist in the prompts domain with create/edit/delete UI
  and are selectable in reverse-prompt and optimization Agent modes.
- Performance settings now expose save intervals plus reference-total and
  per-image compression limits that were previously persisted but not editable.
- The Performance landing card now matches the measured full-width mode selector.
- Independent API channel configuration and secret-aware import/export: complete.
- Real endpoint diagnostics for all configured API channels and proxy targets: complete.
- Runtime log capture, inspection, clearing, and JSON export: complete.
- Performance settings measure browser usage/quota, IndexedDB asset bytes, folder
  count, localStorage keys/bytes, and generation-task cache size against
  `localCacheLimitMb`: complete.
- Performance storage diagnostics now scan every connected project directory for
  `Workflow/Backups/*.bak` through FSA or native host listing without requesting
  new permissions. The panel reports backup count/bytes, connected versus scanned
  projects, latest backup time, and bounded directory-read errors: complete.
- Generation-task cache can be cleared from Performance settings and storage
  diagnostics refresh without treating user assets as disposable cache: complete.
- API channels can synchronize OpenAI-compatible `/models` catalogs. Discovered
  models persist in a versioned catalog domain, appear in Composer by channel,
  and route through that channel's Base URL and key: complete.
- Legacy `globalBaseUrl/globalApiKey` settings now normalize against the standard
  API channel during every hydrate, import, or replace operation: complete.
- The Standard API channel now follows the reference structure and measured
  geometry: 28px contiguous channel tabs at y=109, a 40px tagged-key row,
  inline Globe Base URL field, 220px Base URL preset selector, three-column
  Cloudinary credentials, and the reference API-list tools.
- API channels now use a versioned, migrated multi-key model. Labels, colors,
  active-key selection, add/remove behavior, and custom Base URL presets persist
  across reload without losing legacy single-key values.
- Cloudinary testing performs a real authenticated Admin API request through the
  server diagnostics route and reports status/latency instead of exposing a
  placeholder control.
- The API model list supports list/type/provider grouping, per-model ping,
  copied models with delete, model overrides, channel catalog synchronization,
  and partial/full restore-default semantics.
- RunningHUB workflow settings now match the measured site card, multi-key row,
  application-list header, category group headers, first application row, and
  row-action geometry.
- CN and international site credentials persist independently with colored,
  named API keys and active-key selection. The selected site determines the
  RunningHUB endpoint used by application synchronization and runtime metadata.
- Workflow applications and categories persist in the versioned
  `uw-next-workflow-app-domain` store. Applications support category grouping,
  drag reorder, add/edit/delete, parameter editing, restore-default, and reload
  restoration.
- RunningHUB Schema synchronization now goes through
  `/api/workflow-apps/sync`, which extracts the app ID, tries the documented
  demo/input endpoints, normalizes node parameters, and updates the persisted
  application without exposing the API key to client logs.
- ByteDance API settings now match the reference three-card structure: Volcengine
  access control, private asset library, and Jimeng CLI.
- Access Key and API Key modes persist independently with their matching credential
  fields. Volcengine project name and default asset group also persist across reload.
- `/api/byte-dance` implements credential testing, Volcengine V4 signed Ark
  asset-group listing/creation, Bearer API Key mode, and restricted local CLI
  detection.
- Asset groups can be refreshed, selected as default, and newly created. Errors
  surface explicitly instead of being hidden behind fallback data.
- Pro entitlement now has a persisted local-research activation path. Activating
  from UW Pro changes the API tab label and unlocks ComfyUI without a remote
  licensing dependency.
- Unlocked ComfyUI settings match the reference server card and application-list
  geometry, including server test, URL, workflow import, restore, add, row actions,
  and category position.
- `/api/comfyui` provides `system_stats` connectivity, workflow-file enumeration
  through `userdata?dir=workflows`, and workflow/object-info synchronization with
  normalized parameter Schema output.
- Imported workflows persist as ComfyUI applications, can be edited/deleted/reordered,
  and retain their workflow filename and parameter metadata across reload.
- General → 生成 now includes the reference-depth MCP server surface: Pro-gated
  enablement, endpoint/connection status, labelled Token creation, one-time Token
  display, persistent Token metadata, revoke, and HTTP/Bridge configuration export.
- MCP Tokens are persisted server-side as SHA-256 hashes with stable IDs and previews.
  Plaintext appears only in the create response and is never stored in `AppSettings`,
  localStorage, or subsequent Token-list responses.
- `/api/mcp` implements authenticated JSON-RPC `initialize`, `ping`, `tools/list`, and
  `tools/call` over Bearer Tokens. The exposed tools cover canvas summary, text-node
  creation, updates, connections, deletion, selection, and node execution.
- Canvas tools execute through the open browser document runtime, preserving the same
  history, persistence, selection, generation, and asset behavior as local Agent calls.
  Remote calls authorized by a user-created Token bypass the interactive Ask approval
  modal because Token creation itself is the explicit grant.
- `scripts/uwMcpHttpBridge.mjs` translates stdio MCP clients to the HTTP endpoint, and
  the settings UI exports copy-ready `.mcp.json` templates for direct and bridge modes.
- Runtime connection status is ephemeral and reports only clients that are polling with
  an open Canvas. Disabling MCP clears queued commands and active connections.
- Creating a Token while Canvas is open binds that stable Token identity to the exact
  runtime client. Later MCP calls remain pinned to the same Canvas instance; fallback
  newest-client selection is used only for unbound Tokens or after the bound client
  disconnects.
- Provider discovery now recognizes OpenAI-compatible `data[]`, Gemini
  `models[]`, Anthropic `data[].display_name`, and Ollama `models[].model`
  response schemas within one bounded normalizer.
- `/api/models` now selects provider endpoints and authentication explicitly:
  bearer auth for OpenAI-compatible/Ollama, query-key auth for native Gemini, and
  `x-api-key` plus `anthropic-version` for Anthropic.
- Electron/Tauri hosts expose the typed `models:list-catalog` contract. API settings
  prefer an authoritative native catalog when the host supports it and fall back to
  the Next route otherwise.
- Production regression verifies every schema/header/endpoint combination, native
  host precedence without calling `/api/models`, dynamic model persistence, and the
  existing OpenAI-compatible routed Chat path.
- The four API settings pages are functionally and geometrically aligned. Real
  ComfyUI usage still requires a reachable user-owned server; native/server discovery
  remains a deployment concern rather than a browser fallback.
- Authenticated Standard API editing now follows the reference state machine:
  a Base URL without a matching preset exposes one full-width key field and helper
  copy for adding a custom preset; preset-bound URLs enable tagged multi-key controls.
  Settings shell colors, 28px radius, navigation metrics, segmented controls, model
  provider normalization/icons, row height, and visible provider labels are locked by
  regression.
- The authenticated API state now also matches the reference provider-header
  geometry, sticky/list structure, two-layer backdrop, action colors, and
  draggable list-height resizer. `npm run audit:api-settings` reaches `0.991871`
  SSIM with a `0.99` enforced threshold.
- Provider grouping uses the compiled reference include rules and produces the same
  OpenAI-through-Suno groups. `Veo 3.1 Lite` retains generation availability through
  `settingsHidden` while being omitted from the reference API settings list.
- Browser/Electron/Tauri desktop capability detection, native file-system/terminal capability
  flags, and optional titlebar window controls: complete.
- Desktop theme changes now synchronize to the native titlebar through
  `set_title_bar_theme` instead of updating only DOM classes.
- Electron/Tauri hosts expose `blender:probe-livelink` and
  `blender:send-livelink-image`. Image-input nodes validate an uploaded PNG/JPEG/WebP,
  require an available connected host, and send a bounded Base64 frame with node identity.
  Browser hosts retain an explicit unavailable boundary.
- The desktop adapter now defines typed host commands for file/directory selection,
  opening paths, native recycle-bin moves, background task registration/cancellation, and
  system notifications. The About bridge diagnostic exercises the non-destructive command
  contract through the active Electron/Tauri IPC transport.
- Empty-home Composer and floating controls now match measured reference geometry
  and no longer expose canvas-only node actions: complete.
- The empty Home state now also matches the reference motion-asset fallback,
  workspace/mode icon semantics, access/reasoning/model controls, direct
  create-project icon, and hidden global islands. `npm run audit:home` reaches
  `0.996976` SSIM with a `0.995` enforced threshold.
- Composer input now uses the reference contenteditable RichEditor contract,
  including controlled text synchronization, multiline input, plain-text paste,
  IME composition, and Cmd/Ctrl+Enter submission: complete.
- Canvas context and file attachments now render as inline atomic RichEditor
  chips with reference dimensions, node-kind data attributes, locate/removal
  interactions, and persisted conversation-state updates: complete.
- RichEditor copy/paste now round-trips reference tokens. Known tokens restore
  atomic chips and unknown references degrade to readable labels: complete.
- Canvas RichEditor now supports the reference `@` mention menu with grouped
  node filtering, keyboard navigation, atomic-chip insertion, and persisted
  conversation context: complete.
- Large mention catalogs now use the reference `全部节点` section pagination:
  the first 10 entries render, scrolling near the list end or moving selection
  beyond the visible boundary appends another 10, and the section header reports
  `(visible/total)`. Search includes labels, chip labels, descriptions, node
  types, explicit search text, and category aliases. The optional reference
  `search-input` mode adds the `搜索标题筛选...` field with Arrow, Enter, and
  Escape handling.
- Canvas mention construction now lives in a domain catalog helper. Node Prompt
  catalogs prioritize connected input nodes and scope marker contexts to those
  connected image slots plus the current image node's own markers. The global
  ChatPanel catalog still includes every node/marker, while persisted chips
  resolve through that global reference catalog.
- Image marker mode now creates persistent normalized rectangles on the image
  surface. Marker chips/tokens appear in RichEditor mention/reference flows and
  persist `markerId` against conversation context: complete.
- Text-node Prompt Dock now uses the shared RichEditor node variant with
  reference 90px text metrics, neutral selection border plus node-type ring,
  reference model/settings/Run footer, and project-connected Run gating:
  complete.
- Node prompt optimization now uses editor-scoped hover instead of inheriting
  the outer node hover state, and empty node editors render the reference
  `Type '/' for commands or ask AI...` placeholder. A same-coordinate text-node
  production sample reaches `0.988875` full-canvas, `0.999287` node-frame,
  `0.999999` Prompt Dock, and `1.000000` editor-surface SSIM.
- Canvas-node prompt `@` mentions now insert persisted RichEditor chips, survive
  reload through the canvas repository, locate their target node, and expand
  bounded node/marker content into execution context before Run: complete.
- Image, video, audio, and 3D generation Prompt Docks now use the reference
  frame/editor/footer geometry and provider-specific control rows. Audio nodes
  persist title/style, Suno 4.5/5/5.5 version, and Single/Custom mode, then
  forward the selected custom fields to Suno: complete.
- Generation model controls now expose provider-grouped two-column model
  pickers. Image/video resolution and ratio, video duration, and 3D
  format/mesh selections use explicit persisted option menus: complete.
- Model switching now normalizes generation capabilities through pure helpers:
  image resolutions, video durations, and video resolutions are constrained by
  the selected model's catalog capabilities instead of retaining unsupported
  stale values: complete.
- Canvas prompt optimization now uses the configured default/custom/Agent
  instructions, supports Ctrl/Meta extra requirements and Alt restoration, and
  surfaces failures through the runtime toast channel: complete.
- Generated Prompt Dock width/editor-height resizing now uses transient local
  geometry with one persistence commit on pointer-up: complete.
- Audio generation model selection now uses the provider-grouped catalog picker;
  Suno-specific metadata and mode controls are capability-gated: complete.
- MiniMax, Doubao, MiMo, separation, and generic audio models now render
  provider-specific controls. MiniMax voice/emotion/quality parameters are
  forwarded through the audio runtime: complete.
- 3D generation controls now follow provider capability. Seed3D, Hyper3d, and
  Tripo expose their reference-specific format/parameter/settings rows. Tripo
  now owns the measured 420px generation/post-process popover, persists every
  generation setting, maps text/image/multiview/Splat parameters into official
  v3 requests, and exposes texture/segment/complete/decimate/convert
  post-processing with task recovery metadata. ZIP model results are unpacked
  to the preferred supported model file before becoming assets: complete.
- RunningHUB audio separation now exposes the reference vocal/background
  submenu on audio-input and audio-gen nodes, uploads the source, polls the v2
  task, creates a same-width audio-input result node, records parent/task
  metadata, and persists the automatic source-to-result connection: complete.
- The populated mini-map now uses the reference canvas renderer and click-to-pan
  world mapping instead of DOM block approximations. Its selected text-node
  bounds match the reference green-pixel bounds exactly: complete.
- Project files now support binary uploads and native `filesystem:write-base64`
  writes. Timeline exports materialize MP4/WebM output under `Content/Exports`
  while keeping the canvas asset record: complete.
- Project files now read binary content through desktop/FSA transports, preview
  images, video and audio inline, and expose safe download actions: complete.
- Project-file browsing now exposes a two-step removal action. Electron/Tauri
  hosts move the selected file through `filesystem:move-to-trash`; browser FSA
  projects explicitly fall back to directory-entry removal because browsers do
  not expose a system-trash primitive: complete at the transport boundary.
- Root theme state, body colors, workspace-page surface, initial Composer
  suggestion, Projects search copy, Plugins action styling, and Automations form
  heading weight now match the live reference runtime. The root `lang="en"`
  contract and surface-specific font stacks now match the reference DOM, including
  the 258.45px home title run, medium-weight landing headings, system-font Settings,
  and reference Composer control metrics.
- The reproducible 1440x900 screenshot baseline now records Home `0.972252`,
  Projects `0.969940`, Skills `0.911664`, Plugins `0.965809`, Automations
  `0.981665`, and Canvas `0.988272`.
- Desktop bridge health is now probed with a real host version/IPC command,
  latency and failure telemetry, and About-page diagnostics: complete.
- Native memory telemetry now uses the reference `get_webview_memory_snapshot`
  host command and a real JS Heap snapshot. Performance settings persist memory
  HUD visibility, automatic cleanup, and the 1-4 GB cleanup threshold.
- The canvas HUD renders WebView2 process memory, JS Heap usage/limit, and live
  automatic-cleanup status. Browser-only mode explicitly reports WebView2 memory
  as unavailable instead of fabricating native process values.
- Manual and automatic cleanup dispatch the reference runtime cleanup event, run
  available Chromium GC, re-sample native and JS memory, honor active Chat/generation
  work before cleanup, apply a 60-second cooldown, persist settings across reload, and
  record before/after telemetry in runtime logs: complete at the desktop host boundary.
- Remaining non-model desktop discovery surfaces and external server availability
  remain deployment concerns rather than browser fallbacks.
- Performance, API channel, compression, browser cache diagnostics, project backup,
  proxy, and log behavior are implemented at the browser boundary.
- UW Pro status is an explicit external licensing boundary; local activation does
  not fabricate a successful remote entitlement.
- Explicit desktop/native bridge adapters where browser APIs cannot provide parity.

## Guardrails

- A visible control is either functional or explicitly marked unavailable.
- Do not add a placeholder in place of a known reference behavior.
- Persist user data through versioned, validated repositories.
- Add regression coverage before considering a feature aligned.
- Canvas history mutates before React state submission, not inside a state
  updater. This prevents Strict Mode's purity check from consuming multiple undo
  snapshots and keeps drag/resize undo deterministic.
- The app shell exposes a hydration marker and Playwright waits for it before
  interacting with event-driven controls after navigation or reload.
