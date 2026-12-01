# Home Visual Audit - 2026-11-11

## Reference Runtime Setup

The packaged reference app requires a local connector on `127.0.0.1:9466` and
the missing `config/slashCommands.default.json` asset must be answered. With a
minimal connector and that route fulfilled, the reference home screen reaches a
stable DOM at 1440x900.

## Cross-Route Root Theme Audit - 2026-11-14

The current reference runtime was re-sampled at 1440x900 after EULA acceptance,
splash completion, and the local connector/config shim. Root measurements:

- `html.className`: `theme-dark`.
- Root `color-scheme`: `normal`.
- Body background: `rgb(9, 9, 11)`.
- Body text: `rgb(244, 244, 245)`.
- Workspace content/page surface: `rgb(21, 21, 23)`.

Corrections applied:

- The root body font now uses the reference Apple/system font stack rather than
  Inter. Component-specific code and display fonts retain explicit rules.
- The Next root now starts with `theme-dark` and `data-uw-theme="dark"`, while the
  shell keeps the persisted theme class synchronized after hydration.
- Theme CSS explicitly sets reference `color-scheme: normal`, body background,
  body text, and the separate `#151517` workspace-page surface.
- `uw-workspace-page` owns the semantic page surface, so Home, Projects, Skills,
  Plugins, and Automations share the reference background while Canvas retains its
  own `#09090b` surface.
- The initial Composer suggestion was corrected to
  `梳理这个项目的创作脉络`.
- Projects search now uses the reference `项目名称` placeholder.
- The Plugins `制作插件` action now uses the reference dark 13px/500-weight button.
- Automations now follows the reference schedule form and list structure rather
  than layering status/action controls that are absent from the source UI.
- The document root now uses the reference `lang="en"` contract. Under the same
  Chromium/font stack this restores the home H1 text run from `273.61px` to the
  reference `258.45px`.
- Projects, Skills, and Plugins headings use the reference medium weight and normal
  tracking. Settings controls use the shared Apple/system font stack; the Composer
  uses its measured system-font controls, `#161616`/`#1a1a1a` surfaces, and the
  36px agent motion asset.

Production screenshot baseline at 1440x900, measured with FFmpeg SSIM against
the live reference after the corrections:

| Route | SSIM All | Before |
| --- | ---: | ---: |
| Home | 0.972252 | 0.775086 |
| Projects | 0.969940 | 0.743658 |
| Skills | 0.911664 | 0.697678 |
| Plugins | 0.965809 | 0.699207 |
| Automations | 0.981665 | 0.734722 |
| Canvas | 0.988272 | 0.890676 |

The original Skills sample intentionally contained its connector-error banner.
With the reference connector shims enabled and the complete default built-in
catalog loaded, the reproducible Skills audit now reaches `0.996653`; the old
`0.911664` value is retained only as the pre-catalog baseline.

### Empty Home Audit - 2026-11-15

`npm run audit:home` now compares the connector-backed reference and production
Home at 1440x900:

- H1 and editor: `414,80,780x44` and `419,189,770x72`.
- Workspace/mode: `418,148,122.781x28` and
  `548.781,148,97.859x28`.
- Access/reasoning/model: `457/918/996.75`, y=263, with widths
  `100/74.75/148.25`.
- Recent section and create tile: `414,358,780x269` and
  `414,358,189x189`.
- No visible global ChatPanel or zoom island in empty Home.

The reference motion asset resolves to the missing
`/agent-motion/motion-slow.webp`, so its 36x36 title slot renders empty. The
replica now uses the same source instead of displaying the PNG fallback. Current
whole-page SSIM is `0.996976` with a `0.995` enforced threshold. The previous
`0.972252` Home value predates these Composer, project-tile, motion-asset, and
empty-island corrections.

## Populated Projects Parity Audit - 2026-11-15

`npm run audit:projects` now injects the same six project records into the live
reference and production replica. At 1440x900 both runtimes measure:

- heading `x=200, y=68, 45.703x32`;
- search `x=200, y=128, 320x40`;
- sort `x=528, y=128, 166x40`;
- first project card `x=200, y=192, 228.797x205.75`.

The full-page FFmpeg SSIM is `0.999989`. Titlebar, filter, and footer regions are
`1.000000`; sidebar is `0.999899`; cards are effectively identical after the
reference `Folder` fallback icon, active view ring, and `LayoutGrid` controls
were restored. Neither Projects page mounts visible global Canvas tool islands.

## Measured Matches

- Titlebar: 1440x32.
- Sidebar navigation buttons: x=8, width=152, height=36, 13px text.
- Main tool island: x=192, y=355, width=54, height=190.
- Home project card: x=414, y=358, 189x189.

## Corrections Applied

- Titlebar background corrected from `rgb(17,17,17)` to reference
  `rgb(27,27,28)`.
- Main and bottom tool-island surfaces corrected to reference
  `rgba(10,10,12,.95)`.
- Bottom toolbar corrected to 32px high, x offset 16px from the sidebar, and
  inactive icon color `zinc-400`.
- Removed the extra “聚焦全部” button and separator that made the Next bottom
  toolbar 28px wider than the reference.
- Added the missing title on the connection-visibility button.

Post-fix measurements now match the reference:

- Titlebar background: `rgb(27,27,28)`.
- Workspace selector: x=418, y=148, 123x28.
- Agent mode selector: x=549, y=148, 98x28.
- Access mode control: x=457, y=263, 100x28.
- Reasoning control: x=918.25, y=263, 74.75x28.
- Model selector: x=997, y=263, 148x28.
- First suggestion: `梳理这个项目`.
- Document tab: x=229, y=47, 78x28.
- Agent ChatPanel launcher: x=1372, y=832, 44x44.
- Main tool island: x=192, y=355, 54x190, `rgba(10,10,12,.95)`.
- Bottom toolbar: x=184, y=852, 152.90625x32,
  `rgba(10,10,12,.95)`.
- Bottom toolbar first map button: x=191, y=856, 24x24.

Additional home corrections:

- Removed canvas-only `剪辑` and `Asset ID / 资产管理` actions from the empty
  home state.
- Moved reasoning strength beside the model selector so the bottom control row
  matches the reference left/right grouping.
- Expanded the workspace, mode, access, model, and document-tab controls to the
  measured reference widths.
- Moved the Agent ChatPanel launcher from bottom 16px to bottom 24px.

## Projects Page Audit

Reference measurements at 1440x900:

- `项目` heading: x=200, y=68, 45.7x32.
- Top actions: `打开文件夹` x=1180.84, y=64, 117.47x40;
  `新建项目` x=1306.31, y=64, 101.69x40.
- Search: x=200, y=128, 320x40.
- Sort select: x=528, y=128, 170x40.
- Grid/list buttons: 40x40 at x=1324 and x=1368, y=128.
- Empty heading `还没有最近项目`: x=750.31, y=340, 107.38x24.

Corrections applied:

- Removed the extra project-page description that is absent from the reference.
- Reordered top actions to `打开文件夹` then `新建项目`.
- Matched title/action vertical offsets, content padding, search/sort widths, and
  right-aligned 40px view controls.
- Removed centering from the page container so content begins at the measured
  x=200 position.
- Adjusted empty-state vertical placement and heading tracking.

## Skills Page Audit

Reference and reconstructed top-level measurements at 1440x900:

- Content origin: x=208.
- `技能` heading: x=208, y=64.
- Refresh: x=1206, y=74, 76x40.
- Install skill: x=1290, y=74, 110x40.
- Category row: x=208.
- Search/source/status row: x=208, positioned below the category row.

Corrections applied:

- Removed the centered `max-w-4xl` container that shifted the page to x=356.
- Matched horizontal padding and right edge at x=1400.
- Restored measured refresh/install widths and title/action vertical offsets.
- Replaced custom source/status popovers with the reference native selects.
  The populated-state measurements are `1186x244, 110x40` and
  `1304x244, 96x40`; the search field is `208x244, 970x40` and built-ins use
  the `bundled` option value.

## Populated Skills Audit - 2026-11-15

The reference package ships 74 public built-in records, with one internal
`uw-canvas-operations` record hidden from the Skills page. The production replica
now extracts the same records from the compiled reference and seeds all 73
user-visible skills without adding the five `devOnly` records.

- Header: `208,64,1192x60`.
- Refresh/install: `1206.516,74,75.797x40` and
  `1290.313,74,109.688x40`.
- Installed count: `208,160,70.313x24`; restore action:
  `1309.484,164,90.516x16`.
- Categories: y=200, 28px high; search/source/status: y=244, 40px high.
- First card: `208,304,389.328x148`; three-column grid:
  `208,304,1192x3988`, 73 cards.
- `npm run audit:skills` records SSIM `0.996653` with a `0.985` threshold.

## Plugins Page Audit

Reference and reconstructed measurements at 1440x900:

- Content origin: x=208.
- `插件` heading: x=208, y=64.
- Create plugin: x=1326, y=78, 74x32.
- Tabs: y=160, height 34; installed x=208, built-in x=303, market x=387.
- Empty heading `暂无已安装插件`: x=741.63, y=412, 124.75x28.
- Browse market: x=746.5, y=528, 115x36.

Corrections applied:

- Removed the centered container and the extra informational banner.
- Matched the x=208 content origin and x=1400 toolbar right edge.
- Converted the creator action to the reference 74x32 lightweight button.
- Matched tab widths/spacing, empty-state typography, vertical placement, and
  market action width.
- Added the reference 1192x458 dashed empty-state container at x=208, y=231 with
  the `rgba(255,255,255,.016)` surface, 76px icon, 448px description, and the
  inline `扩展工具` / `连接服务与 MCP` capability row at y=592.
- The page title now owns the reference width-defining subtitle information mark:
  `插件` container `208,64,162.922x32`, subtitle `208,104,162.922x20`.
- Create action, natural-width tabs, and market action now match
  `1326.141,78,73.859x32`, `208/303.109/386.688` tabs, and
  `746.313,528,115.359x36`.
- `npm run audit:plugins` records SSIM `0.999646` with a `0.99` threshold;
  heading, tabs, empty card, market action, and capability row geometry are
  identical. The tab border, active underline, and text colors now match the
  reference runtime's effective dark cascade.

## Automations Page Audit

Reference and reconstructed measurements at 1440x900:

- Form container: x=388, width 832.
- Section inner content: x=409, width 790.
- Title and type row: y=213, two 389x34 controls.
- Expression row: x=409, y=279, 389x34.
- Task content: x=409, y=345, 790x80.
- Add plan: x=409, y=442, 101x32.
- Immediate check: x=518, y=441, 131x34.
- Scheduled heading: x=388, y=520, width 832.

Corrections applied:

- Replaced the centered four-column-width container with the reference 832px form.
- Reordered the form into title/type, expression, then full-width task content.
- Reduced controls from 40px to measured 34px heights and matched action heights.
- Matched the scheduled-list vertical origin.
- Replaced the custom schedule-type popover with the reference native `<select>`
  carrying the five ordered options at the existing 389x34 geometry.
- Aligned form controls to the reference white-4% dark surface, `zinc-200` text,
  6px vertical padding, and 20px textarea line height without moving the measured
  field or scheduled-list origins.
- The current default-state screenshot audit records SSIM `0.999523` with a
  `0.995` threshold. Heading, description, polling label, 832x356 form,
  title/type/time/content controls, actions, empty copy, and footer geometry are
  identical to the reference.
- The previous `0.981665` route baseline predates the current form typography,
  surface, action, and footer corrections.

## Settings Panel Audit

Reference and reconstructed measurements at 1440x900:

- Panel: x=320, y=50, 800x800.
- Navigation: x=320, width 188, full panel height.
- Content: x=508, width 612, full panel height.
- Primary `通用` item: x=332, y=114, 164x40.
- Close: x=1078, y=70, 28x28.
- General sub-tabs: y=109, height 28, contiguous from x=537 to x=849.

Corrections applied:

- Increased the panel from 780px to the reference 800px height.
- Removed the non-reference current-section title row.
- Moved close from the navigation footer to the content top-right.
- Matched 40px primary navigation items and 28px contiguous General sub-tabs.
- Kept content tabs and navigation accessible with persisted pressed state.

### Settings Interface Audit

Reference and reconstructed controls:

- Theme row: x=532, y=224, 564x28.
- Agent/Markdown/prompt switches: x=1052, 44x24 at y=320/382/444.
- Asset switches: x=1052, 44x24 at y=734/796/858.
- Coverage/Slots: x=537/585, y=556, widths 48/52.3.
- Group/aggregate: x=537/585, y=670, width 48.
- Window-size choices: x=532/722.66/913.33, y=965, widths 182.66.
- Export/import: x=532/630, y=1132, 90x32.

Corrections applied:

- Replaced generic title/right-control rows with the reference settings-card layout.
- Matched 44x24 switches and their six measured vertical positions.
- Left-aligned segmented controls and removed outer padding in full-width mode.
- Restored measured theme, window-size, and configuration-action geometry.

### Performance Settings Audit

Reference and reconstructed top card:

- Settings page starts at y=104.
- `性能模式` label: x=532, y=120, 564x20.
- Mode choices: x=532/722.66/913.33, y=148, widths 182.66, height 32.

Corrections applied:

- Replaced the small right-aligned mode selector with the reference full-width card.
- Matched the 54px Performance page top padding and uppercase label line height.
- Restored editable save-interval, reference-total, and per-image compression
  settings that existed in persisted state but were absent from the UI.

## Regression Snapshot

The final production build passes `npx tsc --noEmit`, `npm run build`, and all
54 Playwright checks through the isolated bundled Chromium runtime. UI-heavy
test may use the configured single controlled retry under local load; the final
result must still pass every business assertion.
includes the home/canvas shell measurements,
node interaction and persistence, Stage authoring, project and asset state,
asset folders, workflow assets, provider routes, model catalog discovery, settings,
chat context compaction/recovery/retry/cancellation, automations, and plugin
permission/sandbox capabilities plus browser storage and desktop bridge diagnostics.
Depth-provider routing, project-directory backup lifecycle, external asset-library
scanning, mixed bulk tagging, recycle-bin restore/purge, and interrupted
generation-job reconciliation, plus folder cover revision persistence and
configured recycle-bin retention cleanup and full-video temporal depth sequence
stabilization, plus conditional GLTF animation sequence playback and restoration,
plus IK self-collision geometry, Xbot avoidance correction, and Stage transform
snap persistence, plus real local Transformers.js depth sequence inference, are
covered. Provider-native generation recovery, including original-task polling and
result re-import without resubmission, is also covered.

## Remaining Visual Work

- Composer input is now the reference contenteditable structure with inline
  canvas/file reference atoms, token serialization across copy/paste, and the
  `@` mention picker including slot-scoped image markers.
- Canvas-specific node surfaces, action islands, minimap, and modal typography
  still need the same measurement-driven pass.
- Reference has multiple theme token layers; direct Tailwind colors should be
  replaced with semantic workspace tokens where measurements differ.

## Contenteditable Composer Audit - 2026-11-14

Reference Composer structure at 1440x900:

- Editor: `div[contenteditable=true][data-rich-editor=1]`.
- Rect: x=419, y=189, 770x72.
- Typography: 16px font, 26px line height.
- Empty `innerHTML`; placeholder text remains a separate suggestion button.

The replica now uses `RichComposerEditor` with the same DOM contract, geometry,
typography, pre-wrapped plain text, IME composition handling, plain-text paste,
and Cmd/Ctrl+Enter submission. Business state remains in the existing
`value/onChange` Composer API. Home and ChatPanel share the same editor, and the
production regression verifies refill, newline text, suggestion visibility, and
all existing chat workflows.

Inline references use the reference atomic chip contract:

- `contentEditable=false`, 22px height, 11px/600 typography.
- Canvas-node chips expose `data-<kind>-ref-id` / label attributes.
- Image and video attachments use the same image/video reference classes.
- Hover removal, Backspace removal, node-locate clicks, and persisted
  `contextRefs`/`attachments` removal share the existing Composer callbacks.
- Copy emits reference tokens such as `[[text:node-id|Label]]`; pasting a token
  for a known reference restores its atomic chip, while unknown tokens degrade
  to their visible label instead of exposing raw IDs.
- Typing `@` opens the reference `Mention 引用` menu with grouped categories,
  title filtering, a 460px width cap, Arrow Up/Down navigation, Enter/Tab
  selection, and Escape dismissal. Selecting an unreferenced canvas node inserts
  its chip and persists the matching conversation context reference.
- Large catalogs follow the reference `全部节点` pagination contract: 10 entries
  initially, another 10 on keyboard or near-end scroll, and a `(visible/total)`
  section counter. Search covers label, chip label, description, node type,
  explicit search text, and category aliases. `search-input` mode renders the
  reference `搜索标题筛选...` control with independent Arrow/Enter/Escape
  navigation.
- Node Prompt marker references are projected from connected image-slot sources.
  The target node sees only connected source markers, while an image node can
  also see markers on its own surface. The global ChatPanel continues to expose
  the full catalog.
- Image nodes expose a persistent marker mode over their real image surface.
  Dragging creates normalized marker rectangles with labels/colors; markers
  survive reload and appear in the `标记` mention group. Selection emits a
  `[[marker:nodeId:markerId|Label]]` token and persists `markerId` on the
  conversation context reference.

## Canvas Empty-State Audit

Reference canvas surface and controls measured at 1440x900:

- Canvas surface: x=168, y=32, 1272x868, background `rgb(9,9,11)`.
- HUD text: `FPS 1`, `Selected 0/0`, `Viewport 0`.
- HUD box: 113x66 at x=1311.265625, y=48, background
  `rgba(24,24,27,.75)`, padding 8px 12px, 12px font.
- Minimap: outer 200x150 at x=184, y=694; rendered area 198x148.
- Minimap rendered surface averages `rgb(6, 6, 7)` with only extremely subtle
  texture; the replica previously used `#18181b` plus a visibly stronger grid.
- Empty canvas does not show the extra split-connection/zoom toolbar.
- Document tab label is `未命名` without a node-count badge.

Corrections applied in the Next implementation:

- Canvas background changed to `#09090b`.
- Canvas dot texture now follows the reference SVG pattern contract:
  `30x30` tile, centered `r=1.35` dots, `rgba(39,39,42,.85)` dark fill. The
  smaller-zoom variant uses a `15x15` tile.
- HUD now samples FPS from animation frames and reports visible node count in
  the `Viewport N` field instead of displaying zoom percentage.
- HUD typography and surface color now match the reference.
- Minimap dimensions now match 200x150 outer / 198x148 inner.
- Minimap surface now uses the reference `#060607` semantic token with
  low-contrast texture and an `rgba(255,255,255,.08)` viewport outline.
- Dark sidebar surface now matches the reference `rgb(27,27,28)`.
- Extra canvas control strip is hidden while the canvas is empty and remains
  available when nodes exist.
- Canvas tool islands and document-tab surface use `rgba(10,10,12,.95)`.
- Active document tab no longer appends the node count.

Post-fix canvas measurements now match:

- Surface background: `rgb(9,9,11)` at x=168, y=32, 1272x868.
- HUD: x=1311, y=48, 113x66, 12px font,
  `rgba(24,24,27,.75)`.
- Minimap: outer x=184, y=694, 200x150; inner x=185, y=695, 198x148.
- Bottom toolbar: x=184, y=852, 152.922x32,
  `rgba(10,10,12,.95)`.
- Document tab: x=229, y=47, 78x28, padding 4px 8px.
- Empty canvas has no split-mode control.
- Empty-canvas screenshot SSIM improved from `0.890653` to `0.988073` after
  minimap/sidebar corrections and replacing the white 24px CSS dots with the
  reference 30px dark SVG-equivalent pattern.
- The reproducible `npm run audit:canvas` comparison now records `0.994079`
  SSIM with a `0.99` threshold. Surface, HUD, asset/chat tool rail, and zoom
  island geometry match; remaining variance is primarily the live FPS value.
- The reference empty canvas keeps its top document-tab island at
  `visibility:hidden`. The replica now applies the same domain condition:
  hidden until a project or canvas node exists.

## Canvas Populated-State Audit

Reference measurements for a text node created at screen position 818,362:

- Create menu rows: x=829, width=154, height=32.
- Node frame: 420x280.
- Top action island: first button x=982, y=328, 28x28; following buttons
  x=1014 and x=1046.
- Model selector: x=861, y=782, about 116.6x29.
- Settings: x=985.6, y=784.25, about 76x24.5.
- Run: x=1126.9, y=783, about 68.1x27.

Corrections applied:

- Create menu changed from a 246px two-column grid to a 164px single-column
  menu with 154x32 rows.
- Node action toolbar moved from the lower prompt dock to the top of the node,
  matching the reference 34px vertical offset.
- Action buttons now use 28px circular controls.
- Text node bottom dock no longer duplicates fixed-text control; it remains in
  the top action island.
- Model, settings, and Run controls now match reference widths and positions.
- Node ports now use transparent 24x24 hit areas with 20x20 circular icons,
  matching reference input x=786 and output x=1246 at y=490. The reference
  `data-node-port`, type, index, node-id, and active attributes are preserved.
- The floating multi-selection command strip is now shown only when more than
  one node is selected. Reference single-node state exposes controls above the
  node and in the bottom Prompt Dock, without an additional `已选 1` strip.
- Unselected node cards now have no visible border. Ports are hidden at opacity
  0 and slide into view on node hover, while selected nodes keep ports visible.
- Empty generation-node surfaces now use reference labels: image generation
  `NO IMAGE`, video generation `NO VIDEO`, and audio generation `音频生成节点`.
- Image and video generation nodes now use the reference 420x280 default size.
- Image generation uses a centered 600px Dock with a 576px prompt editor and
  dedicated model, resolution, ratio, camera, count, and DRAW controls. The
  control row is 44px high and uses measured widths 141.39, 57.55, 57.55, 93,
  62, and 77.72px.
- Video generation uses a centered 620px Dock with a 596px editor and model,
  duration, ratio, resolution, and GEN controls. The measured control widths are
  160.16, 67.34, 78.05, 89.11, and 65.36px.
- Audio generation uses a centered 480px Dock with a 454px editor plus the Suno,
  version, Custom, and GEN control row. The measured control widths are 97.75,
  91.47, 126.95, and 67.36px.
- 3D generation uses a centered 620px Dock with a 596px editor, model, GLB/GLTF,
  mesh density, and GEN controls. Measured widths are 126.53, 76.45, 85.7, and
  67.36px.
- Generated Prompt Docks now share one typed layout table:
  image `600x188` with 120px editor, video `620x148` with 80px editor, audio
  `480x235` with a 45px metadata header and 120px editor, and 3D `620x228` with
  a 160px editor. All four use the reference 44px footer structure.
- Reference provider, resolution, ratio, camera, duration, mesh, mode, count,
  and execute controls were restored with the measured widths and separators.
  Audio title/style metadata plus Suno version and Single/Custom mode persist
  and are forwarded with custom requests.
- Image, video, and 3D model selectors now use the reference two-column
  provider/model menu. Resolution, ratio, duration, file-format, and mesh
  controls use explicit option menus instead of cycling through values.
- Generation capabilities are model-scoped. Switching to a model with fewer
  resolutions or durations automatically replaces unsupported values with a
  supported fallback, and image resolution menus shrink to the selected model's
  catalog capability.
- Prompt editors expose the reference hover-only optimization action. Image,
  video, audio, and text prompts resolve the configured default/custom/Agent
  instruction; Ctrl/Meta adds extra requirements and Alt restores the previous
  prompt.
- Generated Dock resize hot zones now match the reference right, bottom, and
  corner hit areas. Width expands symmetrically from center, bottom resize
  changes editor height, and the final geometry persists once on pointer-up.
- Audio model selection uses the same provider-grouped two-column picker as
  other generation types. Suno-only metadata, version, and mode controls are
  hidden when a non-Suno audio model is selected.
- Non-Suno audio controls are provider-scoped: MiniMax exposes version,
  quality, emotion, and voice; Doubao exposes voice and parameters; MiMo
  exposes voice and style; separation/generic providers expose parameters.
- 3D controls are model-scoped: Seed3D exposes format and mesh density,
  Hyper3d exposes GLB plus parameters and mesh density, and Tripo exposes the
  measured 420px two-tab settings popover.
- Tripo provider execution now follows the reference official v3 protocol:
  multipart `/files`, `/generation/{text|image|multiview|image-to-splat}`,
  `/tasks/{task_id}` polling, and `output.model_url` download. The panel
  exposes mode, negative prompt, seeds, face/quality/alignment/orientation,
  export flags, editable-parts constraints, and all five post-process
  operations. Settings and task IDs persist on the canvas node.
- RunningHUB audio separation now uses the reference media upload,
  `/openapi/v2/rhart-audio/extract-{vocal|background}`, and
  `/openapi/v2/query` result flow. The node action exposes `仅保留人声` and
  `仅保留背景音`; either result becomes a connected same-width audio-input node
  with persisted parent, task, and source-site metadata.
  Empty state is `No 3D Model`.
- 3D generation and stage nodes use the reference 420x280 default size. Empty
  stage copy is `点击打开,编排 3D 场景`.

### Populated Prompt, Node, And Minimap Correction

The same text node was created at screen `818,362` on both runtimes and sampled
at 1440x900. Reference measurements after selection:

- Prompt Dock: `x=848, y=658, 360x162`, background `rgba(17,17,17,.95)`.
- Prompt editor: `x=861, y=671, 334x90`, transparent, 16px/24px.
- Dock footer: `x=849, y=773, 358x46`, background `rgba(0,0,0,.4)`.
- Model button: `116.61x29`; settings `75.14x24.5`; Run `68.08x27`.
- Selected node body: `#141414`, neutral `rgba(255,255,255,.1)` border with a
  type-colored 1px ring.
- Markdown preview: 14px/22.75px, `rgba(255,255,255,.15)`.
- Mini-map is a 200x150 bordered `<canvas>` with a 198x148 rendered area. It
  uses the reference world padding of 200, 10px inset, 0.85-alpha node colors,
  an outside-viewport mask, and a `rgba(255,255,255,.6)` viewport outline.

Corrections applied:

- Text prompt input now uses the shared `RichComposerEditor` node variant rather
  than a node-local textarea.
- The editor variant owns the reference 90px node height and 16px/24px metrics;
  Composer sizing remains unchanged.
- The Prompt Dock now owns the reference surface, footer, model, settings, and
  Run geometry. Run is disabled when no project is connected.
- Node selection now applies a neutral border plus a node-type ring. The
  non-reference visible side/bottom resize bars were removed; the reference
  bottom-right resize target remains.
- The populated mini-map was replaced by the reference canvas renderer,
  including node color mapping, world bounds, scale, viewport mask, and
  click-to-pan behavior.
- The extra visible `分离模式` label was removed. The reference exposes that
  command through its shortcut configuration instead of the bottom toolbar.
- The global Agent launcher now uses the sampled agent motion avatar instead of
  the product logo fallback.
- The prompt optimization action now uses an editor-scoped named hover group.
  Previously the node's outer `.group` activated it whenever the pointer remained
  inside the newly created node.
- Empty node editors now render the reference placeholder pseudo contract:
  `Type '/' for commands or ask AI...` at 50% `zinc-400`.

The compiled node presentation rule distinguishes bordered structure/text nodes
from borderless full-bleed image, video, audio, and 3D nodes. The latter use the
reference blue/pink/violet/amber/cyan ring and glow palette, while text, Stage,
timeline, route, and filmboard nodes retain white-10 borders.

The reproducible `npm run audit:canvas-populated` now measures `0.988875`
full-canvas, `0.999287` for the 420x280 node frame, `0.999999` for the 360x162
Prompt Dock, and `1.000000` for the 334x90 editor surface. The old `0.979874`
full-canvas value predates the current canvas chrome, hidden top tab, and
composer/node control corrections.

The final Prompt Dock discrepancy came from Run-child order: the reference
places the localized `Run` label before the active/loading/locked icon. Correcting
that shared footer took the Dock crop from `0.988834` to `0.999999`.

The reproducible `npm run audit:canvas-groups` creates two 420x280 text nodes at
`418,282` and `868,532`, multi-selects and groups them. Both runtimes measure the
same `378,202,950x650` group, `378,202` bounds, `#ec4899/14%` fill, 55% outline,
`396,177.5` title label, and `807/839,161` toolbar buttons. The whole-canvas
score is `0.992674`; the 950x650 group crop is `0.997147`.

The reproducible `npm run audit:canvas-connections` creates an image input at
`298,172` and text node at `928,532`, then commits the same image → text edge.
Both runtimes measure edge bounds `718,312,210x360`, path
`M 550 280 C 655 280, 655 640, 760 640`, `rgba(255,255,255,.5)` stroke, and
2px width. Whole-canvas SSIM is `0.994376`.
The mini-map node bounds now match the reference green-pixel bounds exactly at
`x=233..311, y=743..795`.

Generated Prompt Dock crop SSIM against the live reference at 1440x900:

| Dock | SSIM |
| --- | ---: |
| Image generation | 0.960172 |
| Video generation | 0.939663 |
| Audio generation | 0.933644 |
| 3D generation | 0.951686 |

The same-coordinate empty video-generation node was re-audited after the root
typography and editor-placeholder corrections. Its body now uses the reference
full-frame layout, lucide Video icon, gray-600 `NO VIDEO` label, and violet
selected ring/glow:

- Full Canvas `0.973905`; 420x280 node frame `0.999638`.
- 620x148 Prompt Dock `0.981160`; 596x80 editor surface `0.984622`.
- `NO VIDEO` label `x=994.22, y=514, 67.56x16`, 12px/1.2px tracking,
  `rgb(75,85,99)`.
- The empty video action island is hidden until pointer movement, then measures
  `x=961, y=316, 134x38`. Its ordered controls are HD, workflow, Dreamina, and
  Asset ID. Edit/depth/frame/grid/task-query actions appear only after a video asset
  exists, matching the reference conditional action model.
- Current full-canvas video-node SSIM is `0.978465`; node frame `0.999372`.

## Node Group And Comment Audit

Reference structure constants and measured surfaces:

- Node group padding is `40px` left/right/bottom and `80px` top.
- Default group color is `#ec4899` at `0.14` alpha. A selected group uses a
  `1px` outline at `0.55` alpha.
- The group title controls sit above the group at `translateY(-100%) - 8px`.
  The centered group run/ungroup toolbar is `102x38`, positioned above the
  group with the same transform.
- The group management toolbar is positioned at `group.top + group.height + 4`.
- Multi-selection is a floating island above the selection bounds, not a fixed
  bottom toolbar. Its top is `selection.top - 38px`; its measured height is
  `26px`, with `加入对话 / 打组 / 下载全部` for text-node selections.
- Comment boxes use `50px` margins on all sides and a `36px` title bar. A
  one-node 420x280 comment therefore measures 520x416. The title bar is placed at
  the bottom of the comment geometry.
- Default comment color is `#6366f1` at `0.08` alpha with a `0.2` outline;
  selection raises the outline to `0.6`.

Corrections applied:

- Replaced the fixed bottom multi-selection toolbar with the reference floating
  island and selection-bounds positioning.
- Added outer-edge alignment, horizontal/vertical distribution, and the
  `Alt+A` alignment menu.
- Reworked node groups into a geometry-only color field with inline rename,
  group title controls, centered group actions, group node membership actions,
  ungroup, group run, and persisted color presets.
- Added collapsed group cards with explicit expand/ungroup controls.
- Reworked comment boxes to wrap member nodes, edit the title, expose color and
  membership actions, and move all member nodes when the title bar is dragged.
- Split structure geometry into `canvas-structure-geometry.ts`, including group
  bounds, comment bounds, color normalization, and old-data-compatible color
  handling.

Regression coverage now verifies:

- Multi-selection island position, height, and labels.
- Group x/y/width/height derived from member bounds and the 40/80 padding rules.
- Group background/outline colors.
- Comment box 50px margins and 36px title-bar geometry.
- Comment title editing and comment-linked node movement.
- The mini-map renders persisted comment structures before node rectangles;
  groups remain excluded to match the compiled reference renderer.

## Stage Editor Audit

The reference `StageEditorOverlay` is a full-screen portal, not a centered
modal. At 1440x900 the reconstructed shell measures:

- Stage root: `0,0,1440x900`.
- Right sidebar: `x=1120`, `320px` wide, `722px` high.
- Bottom asset dock: `150px` high.
- Bottom status bar: `28px` high.
- Tool rail: 32px controls at the top-left of the viewport.
- Close control: top-right of the 3D viewport area, not the far-right sidebar.

Corrections applied:

- Moved the stage editor to a body portal above the workspace sidebar.
- Added the title/selection overlay, close control, select/move/rotate/scale
  rail, grid toggle, thumbnail capture, scene outliner, inspector, transform
  fields, bottom asset dock, and status bar.
- Preserved real Three.js orbit and TransformControls interaction.
- Added escape-to-close and explicit grid visibility.
- Added named camera entities to the Stage outliner. Cameras persist
  position/target/FOV/aspect, parent-camera relationship, lock state, and the
  active camera. `添加机位` captures the current orbit view; the inspector can
  edit camera fields, activate it, recapture the current view, or delete it.
- Stage scene view position, target, and FOV now persist so reopening the editor
  restores the last authored view when no active camera overrides it.
- Select mode now owns viewport picking and drag-box selection. Shift/Ctrl/Meta
  outliner clicks add to the Stage selection. Two or more selected models receive
  a shared pivot and group TransformControls, with XYZ rotation and uniform scale
  written back to every selected model.
- The bottom dock now has `导演台资产 / 相机时间线` tabs. Camera timelines persist
  duration and keyframes, support playhead scrubbing, keyframe capture and drag,
  easing selection, delete, and real-time play/pause sampling through the Three.js
  viewport camera.
- The timeline tab becomes `对象时间线` for a single selected model. Object tracks
  persist transform keyframes, support capture/scrub/drag/delete and playback,
  and are stored independently per model asset.
- Camera inspector now exposes `无约束 / 跟随模型`. Follow constraints persist the
  target model, world offset, damping, and look-at toggle. The Three.js render loop
  tracks live model transforms; timeline seeking/playback suspends follow to
  preserve authored camera shots.
- Camera inspector now has four rig modes: none, follow-model, look-at-model, and
  polyline path. Look-at uses damped target switching; path cameras persist points,
  normalized speed, loop state, and optional target tracking, with live progress
  telemetry from the render loop.
- Path cameras now expose `折线 / Catmull-Rom 平滑`, persisted tension, and optional
  model-bounds avoidance. Collision-adjusted path frames raise camera samples above
  intersected model bounds and surface that state through render telemetry.
- Path cameras also support manual cubic Bezier segments. Each path point stores
  in/out handles, the inspector exposes P1..Pn selection and six XYZ handle inputs,
  and the render loop samples segment arc length through `CubicBezierCurve3`.
- The model inspector lists embedded GLTF animation clips with duration, play/pause,
  speed, and loop controls. Each model owns its own AnimationMixer and persisted
  clip state; render telemetry exposes live mixer times.
- The animation section can add a secondary clip and blend the primary/secondary
  actions with a persisted weight slider. Live action weights are surfaced through
  render telemetry.
- Models with skeletons expose a bone selector and additive XYZ pose controls.
  Rest rotations are captured at load, pose offsets apply after Mixer updates, and
  rendered pose counts surface through telemetry.
- Selected bones can create a basic CCD IK constraint with target XYZ, chain length,
  iterations, and enabled state. IK runs after Mixer/pose application, restores the
  pre-solve quaternion each frame, and exposes active constraint and error telemetry.
- IK constraints now expose pole-target XYZ, target lock, and per-axis local joint
  angle limits. Joint limits clamp inside each CCD pass; pole correction rotates
  around the root-to-end axis.
- IK foot-plant mode stores a fixed world-space foot Y. When enabled, solver target
  Y uses this planted height and live telemetry reports active foot-plant count.
- Path avoidance exposes `射线检测 / 包围盒` modes and a stored collision radius.
  Raycast mode tests consecutive camera samples against scene meshes and retracts
  to a safe point before the hit; bounds mode remains the fallback.
- `置入导演台` merges into the sole existing Stage node and creates a separate
  Stage only when the target scene is ambiguous.

Regression coverage verifies the full-screen dimensions, right sidebar geometry,
close-control placement, shell labels, grid toggle, Escape close, and the
existing translation/rotation/scale gizmo workflow. It also verifies camera
creation, field edits, active-camera persistence, close/reopen restoration,
dual-model box selection, multi-selection UI state, and group-transform pivot
attachment. Camera timeline regression covers two keyframes, playhead seek,
sampled-view restoration, playback controls, and persistence across reopen.
Object timeline regression covers two transform keyframes, sampled transform
restoration, playback controls, and persistence across reopen.
Follow-camera regression moves a bound model and verifies the live camera target
converges to the updated model position under damping.
Constraint regression also verifies look-at target switching and continuous path
camera progress after enabling a rail.
Path regression verifies smooth curve/tension defaults, loop/avoidance settings,
and collision-adjusted camera telemetry when a path begins inside a model.
Bezier regression selects a path point and edits in/out handle offsets.
Animation-clip regression verifies clip enumeration, mixer playback, speed/loop
state, and persistence across Stage reopen.
Blend regression verifies secondary-clip selection, normalized 0.65/0.35 action
weights, and persistence across Stage reopen.
Bone regression uses the reference `Xbot.glb`, selects a loaded bone, applies three
axis offsets, verifies render telemetry, and restores the pose after Stage reopen.
IK regression creates and edits a CCD constraint and verifies active solver
telemetry plus persistence across Stage reopen.
Advanced IK regression verifies pole-target, target-lock, and joint-limit persistence.
Foot-plant regression enables a fixed height and verifies solver telemetry plus
persistence across Stage reopen.
Path regression verifies raycast collision mode, radius edits, collision-adjusted
camera telemetry, and bounds fallback.

## API Settings Audit - 2026-11-13

Reference measurements at 1440x900:

- Channel tabs begin at `y=109` with `height=28`: Standard `70.296875px`,
  RH `102.421875px`, ComfyUI `165.828125px`, ByteDance `107.75px`.
- Tag/key inputs: tag `x=563, y=199, 60.234375x22`; key input
  `x=640.234375, y=191, 451.765625x38`.
- Base URL inline input `x=571, y=303, 508x20`; preset selector
  `x=536, y=340, 220x34`.
- Cloudinary fields begin at `y=444` and are `177.328125x38` each.
- API-list restore `x=911.71875, y=504, 84x24`; Ping all
  `x=1007.71875, y=504, 88.28125x24`.

The replica now matches those coordinates. The implementation also adds persisted
multi-key labels/colors/active selection, custom Base URL presets, real Cloudinary
diagnostics, API-list grouping, per-model ping/copy/edit, and copied-model deletion.

Production verification after replacing the old `4173` process:

- API geometry, key/preset reload persistence, Stage camera creation, and canvas
  drag/undo regressions: `4/4` passing.
- `/` and `/canvas` return HTTP `200`.

### Authenticated API Settings Audit - 2026-11-15

The same non-preset key/Base URL state was injected into both runtimes at 1440x900:

- Settings panel: `320,50,800x800`, `#2c2c2e`, 28px radius, exact reference shadow.
- Backdrop: `#151517` base plus a full-screen 50% black mask, rendered as
  `#0a0a0b` outside the panel with no blur.
- Navigation title: `332,72,164x24`; active item `#43454a`, 12px radius,
  `9px 16px 9px 12px` padding.
- Single API key input: `536,190,556x38`, `8px 12px` padding, 5% white surface.
- OpenAI group: `533,537,562x29`; first row `533,566,562x58`.
- Model-list viewport: `532,536,564x836`; draggable bottom resizer:
  `532,1372,564x28`.

`npm run audit:api-settings` records whole Settings SSIM `0.991871` with a `0.99`
threshold. Region scores are `0.977707` navigation, `0.977125` API top, and
`0.980245` model list. The OpenAI group crop is `0.999951`.

## RunningHUB Settings Audit - 2026-11-13

Reference measurements at 1440x900:

- RunningHUB title `x=549, y=175, w=187, h=20`.
- CN site `x=940, y=183, 68x28`; international site
  `x=1008, y=183, 68x28`.
- Key tag input `x=578, y=246, 145x16`; API Key input
  `x=742, y=235, 337x38`.
- Missing-key warning `x=549, y=281, w=530, h=22`.
- Application-list title `x=532, y=341, 56x20`; restore
  `x=942, y=336, 74x30`; add `x=1024, y=337, 72x28`.
- First category header text `x=569, y=393, 44x22`; first application title
  `x=604, y=441, 119.734375x20`; row actions `x=946/990/1034, y=452, 40x24`.

The replica matches those values. The same pass adds independent CN/international
key sets, application/category persistence, drag reorder, app creation/editing,
parameter editing, delete/restore, and server-backed Schema synchronization.

Production verification after replacing the old `4173` process:

- RunningHUB geometry, site/application persistence, and Schema synchronization:
  `3/3` passing.

## ByteDance API Settings Audit - 2026-11-13

Reference measurements at 1440x900:

- Access Key `x=936.40625, y=178, 78.953125x28`; API Key
  `x=1015.359375, y=178, 60.640625x28`.
- Credential field labels begin at `y=237`, inputs at
  `x=549/820, y=264, 259x32`; Visual credential test
  `x=987, y=308, 92x32`.
- Private asset section `x=532, y=373, 564x250`; ProjectName/default-group
  inputs `x=549/820, y=479, 259x32`.
- Asset-group heading `x=570, y=547`; create input
  `x=549, y=574, 490x32`; create button `x=1047, y=574, 32x32`.
- Jimeng CLI section `x=532, y=639, 564x168`; detect
  `x=1029, y=656, 50x30`; copy `x=1051, y=731, 20x20`.

The replica matches these values. Credential/access modes, project/group settings,
asset refresh/create/default selection, and CLI status are functional and
regression-covered. Remote Ark authentication remains credential-dependent.

Production verification after replacing the old `4173` process:

- ByteDance geometry, credential persistence, and mocked Volcengine asset
  operations: `3/3` passing.
- `detect-jimeng` returns the actual local executable status; empty credentials
  produce an explicit non-network validation error.

## Pro ComfyUI Settings Audit - 2026-11-13

Reference measurements at 1440x900 after local Pro unlock:

- Server card `x=532, y=158, 564x156`; title
  `x=549, y=178, 103.203125x20`; test `x=1043, y=175, 36x26`.
- Server URL `x=549, y=213, 530x38`; workflow import
  `x=549, y=263, 530x34`.
- Application-list title `x=532, y=335`; restore
  `x=942, y=330, 74x30`; add `x=1024, y=331, 72x28`.
- First application title `x=604, y=435`; row sync
  `x=946, y=446, 40x24`.

The replica matches those values after activating local research Pro. The pass adds
persisted entitlement, server polling, workflow enumeration, Schema import,
application persistence, and edit/delete/reorder operations.

Production verification after replacing the old `4173` process:

- Pro activation, ComfyUI geometry, and status/import flows: `3/3` passing.
- The real local ComfyUI server answered successfully as version `0.35.0`,
  device `mps`, VRAM `17179869184`; its workflow directory currently returns
  zero JSON workflows, so live import correctly remains empty.

## Chat Tool Result Runtime Audit - 2026-11-13

The Chat/Agent oversized-result path was verified end to end rather than only at the
repository boundary:

- A real sandboxed plugin returned a payload over 30KB.
- The first tool message delivered to the mock provider stayed below 10KB and contained
  a result reference instead of the complete payload.
- The model called `uw_read_tool_result` with an offset and received enough paginated
  content to reach the tail marker.
- IndexedDB retained the complete serialized result and byte count.
- Production regression: `1/1` passing at `127.0.0.1:4173`.

## Canvas Settings Functional Audit - 2026-11-13

Reference range attributes were read from General → 画布:

- Zoom sensitivity: `min=0.1`, `max=2`, `step=0.1`.
- Focus padding: `min=0.25`, `max=1`, `step=0.05`.
- Island button count: `min=5`, `max=15`, `step=1`.
- Custom default node width: `min=225`, `max=840`, `step=5`; default `420x280`.

The replica now exposes the same ranges. Custom sizing persists into the settings
domain and is applied at node creation instead of remaining a visual-only control.
Production regression created a `600x400` text node from the persisted preference.

## Generation Settings Functional Audit - 2026-11-13

The three ChatPanel Agent default model controls were previously static buttons.
They now:

- Read the merged built-in, discovered, and copied model catalogs.
- Filter by Chat/Text, Image, and Video type.
- Group options by resolved vendor and support search.
- Persist the selected display model and apply image/video defaults to new Canvas
  nodes; Agent text nodes use the configured subagent model.

The six prompt optimization targets now persist independently. Production regression
changed all three defaults, set image mode to Agent and video mode to Custom, created
both node types, and verified the selected models and persisted modes.

### Deep Generation Template Audit

The follow-up pass added the model/template depth behind the controls:

- Reference-image auto description selects a concrete Chat model ID.
- Reverse-prompt configuration has model, default/custom/Agent mode, editable custom
  template, and lighting augmentation.
- Prompt optimization has a shared model and six independent
  `mode/customPrompt/agentId` records.
- Prompt Agent presets can be created, edited, and deleted in the Prompt tab.

Production regression created an Agent preset, selected model IDs for description,
optimization, and reverse prompt, edited custom templates, assigned an Agent to video
optimization, and verified all persisted state.

## MCP Settings Surface Audit - 2026-11-13

The compiled reference confirms that MCP is a Pro-gated block inside General → 生成 and
uses the same surface for enablement, Token creation, connection status, revoke, and
configuration export.

The replica now preserves that information hierarchy while reporting the actual Next
server port instead of the reference's disconnected `9466` placeholder. Focused
production regression passes `3/3`; the full suite passes `120/120`, including a remote
JSON-RPC call that creates and summarizes a real Canvas node.

## Skill Settings And Runtime Audit - 2026-11-13

General → 技能 now follows the reference collection layout: title/description, refresh
and install actions, search, select-all count, reset/export controls, and per-skill
checkbox, metadata, enabled switch, edit, and delete actions.

The install dialog supports directory, Markdown/ZIP, and wizard flows with global/project
scope. Skill Markdown now round-trips invocation controls and resource references.
Production verification passes `3/3`; the runtime test confirms explicit and implicit
skills reach the real provider request and resource placeholders are expanded before
the request is sent, while the ZIP regression confirms nested text resources persist.

## Plugin Creator And Preview Audit - 2026-11-13

The reference plugin creator compiles source, validates manifest identity and
capabilities, executes `describe()`, and only then allows preview or installation.
Preview is ephemeral for the active conversation.

The replica now matches that interaction with visible validation results, compiled
tool names, byte size and program hash, a real temporary execution panel, and
capability grant controls. The editor no longer reports unconditional success.

Installed and built-in cards now open the reference detail hierarchy: list back action,
ID/version/name header, plugin components, usage steps/examples, host status, permission
controls, and tool inventory. Lifecycle controls enforce stop-before-uninstall and a
confirmation dialog. Reinstall operations expose verifying/applying/completed/failed/
cancelled states, cancellation, recent history, and interrupted-operation recovery.

Production verification:

- Plugin/creator focused suite: `21/21` passing.
- Missing handler, TypeScript syntax, invalid JSON, missing-conversation preview, and
  successful uppercase preview execution are covered.
- Full Playwright suite: `120/120` passing without retry.
- Detail lifecycle, operation cancellation, and interrupted-operation reconciliation
  are covered by production regressions.
- Built-in dependency cards and detail now consume real FFmpeg/FFprobe probe results,
  including resolved path/version and explicit missing-command states.
- Plugin detail now renders manifest-declared settings and component switches. Settings
  feed the Worker snapshot, and disabling a tool component removes the run action and
  Agent tool exposure.
- Built-in video processing now exposes real probe/frame tools and uses the same runtime
  panel as source plugins; a real WebM fixture verifies FFprobe metadata and PNG output.
- Dependency detail opens an installation-plan surface with package-manager command
  copy, an explicit safety-gated auto-install action, and a ready-state shortcut that
  avoids running an installer twice.
- 网页搜索 now has a working result panel and uses plugin `maxResults` settings in the
  actual built-in request.
- 语音输入 now exposes transcribe settings and a working tool result surface through the
  same plugin detail/runtime layout.
- 终端 now uses the same detail/runtime layout with explicit capability granting and
  settings-backed execution limits.
- Agent 循环 now uses its settings slot to change the actual model/tool round budget.
- 子智能体 now exposes real model/prompt settings and a working one-shot runtime result.
- Successful subagent runs now create the reference child-session record and expose the
  `子智能体` ChatPanel catalog. Opening a record shows its stored prompt/result/model and
  replaces the composer with the one-shot read-only notice.
- ChatPanel now exposes the reference background-job action. Live jobs show duration and
  two-step stop; settled jobs expose status, duration, error details, and a clear action.
- ChatPanel now matches the reference `对话 / 轨迹` view switch. Trajectory keeps a bounded,
  persisted timeline for messages, model turns, runs, tools, failures, and interruptions.
- ChatPanel context usage now follows the reference compact meter/popover with prompt and
  window totals, segmented context composition, cache hit, output tokens, and truthful
  provider-versus-estimated provenance.
- Composer Agent selection now lists custom Prompt Agents alongside built-in modes and
  stores the choice on new/empty conversations. ChatPanel renders the fixed Agent preset
  label, and custom Agent instructions reach the real provider System Prompt.
- `查看配置` opens the reference Agent preset guide with mode explanation, usage examples,
  expected outcomes, custom System Prompt inspection, and copy actions.
- General → 提示词 uses the reference grouped Agent preset cards. Built-in and custom
  presets share persistent default selection, per-card configuration, and safe deletion.
- The Agent preset section now includes the reference Agent-assisted creator with a real
  model request, strict JSON parsing, and immediate persisted custom-Agent output.
- Auto review now adds the reference model-reviewed tool approval state with a distinct
  Canvas Copilot control.
- 智能体团队 now exposes the shared task board directly in plugin detail, using the same
  state as Agent tools. Dependency selectors/chips, readiness-gated status transitions,
  cycle/rollback/delete guards, and linked automation creation share the same domain
  validation in the board and tool runtime.
- Canvas and global ChatPanel headers now include the reference `智能体团队` action. The
  compiled 500px panel is reproduced with roster cards, current/running member state,
  shared-task cards, owner/dependency/write-scope metadata, and member-session entry.
