# Journal and linked notes

## Format and access

Use the existing JournalEntry record for dated standalone and contextual notes. D1 stores portable Markdown in body (existing 12,000-character limit). Its title, date, optional area_id, project_id, subject_id, task_id, folder and tags travel through the existing validated record API, revisions, history and owner-only MCP operations. Retrieve schema before edits. Keep the mutation key and original request on a lost response. No new AI tools or privileges are needed.

Folders are virtual slash-delimited paths, up to 12 segments. Selecting a parent includes descendants. Tags are comma-separated, case-insensitive and normalized to NFC for matching. A note can belong to one folder and have multiple tags. These logical labels grant no access and never form filesystem paths. Workspace search includes body and metadata. The journal filters loaded entries and reports partial results. The Core list query still searches titles. For a larger corpus, index normalized text and tags on writes and verify hosted indexing support before depending on it.

## Primary document spaces (Notes Foundation)

Retain JournalEntry, record IDs, existing revisions, references and audit history. Do not copy or migrate existing notes merely to classify them. Primary ownership is derived deterministically from the first non-null link: task_id, subject_id, project_id, area_id, otherwise journal. Broader links remain useful context, not additional memberships. Archived or temporarily unavailable owners do not cause a document to become a journal entry.

The additive list filters `kind: JournalEntry, note_scope: journal` or `note_scope: task|subject|project|area, note_owner_id: <id>` apply before pagination. Scope type and owner kind are validated. Existing area_id, project_id and subject_id filters retain broad legacy semantics and can still be combined. Omitting note_scope keeps the existing MCP/HTTP behavior. No schema or migration changes are required.

The workspace uses `#notes:<area|project|subject|task>:<id>` routes. Contextual Notes actions are available from the project, area, subject and task menus; expanded study subjects link directly to their own workspace rather than listing documents beneath tasks. The Journal reads only unlinked diary entries. The contextual workspace uses a compact folder/document list and safe Markdown reading pane on desktop, with one pane at a time on mobile. Creation/editing still uses the existing record composer until the document editor is integrated. Search and archive continue to find all notes. Folder paths and tags are local to the selected scope; identical paths in different scopes do not merge. A note moved between scopes preserves its ID, body, history and attachments.

Keep the current 12,000-character / 16 KiB record bounds until a separately tested document-body storage design replaces them. Do not globally increase limits or invent a second copy of the text.

## Editor candidate gate (not yet a production dependency)

Candidate: Atomic Editor 0.6.2, MIT, built on CodeMirror 6. Upstream declares React 18/19 peers and exposes individual preview extensions. See https://github.com/kenforthewin/atomic-editor and https://codemirror.net/docs/ref/#view.EditorView^cspNonce. Milkdown Crepe is the fallback to investigate if the candidate cannot meet security and interaction requirements.

LifeOS currently serves a static `style-src 'self'` CSP. CodeMirror creates style elements at runtime. The isolated candidate harness tests an unpredictable per-response style nonce passed via EditorView.cspNonce, retaining all other directives. Do not add unsafe-inline, loosen network policy, or modify the production CSP before this gate passes and the nonce plumbing is tested on the actual authorized UI.

The upstream React wrapper always mounts imageBlocks. Its separate tables extension also creates images directly from user Markdown, including same-origin URLs, without an image policy option. Therefore the proposed safe configuration uses exported inlinePreview and the upstream parser/theme, not the wrapper or imageBlocks. Table editing is evaluated separately with a harmless local image. Do not enable the upstream table widget for private notes until a safe resource policy exists; keep the existing sanitized Marked renderer for reading in the interim. Do not rewrite the Markdown parser.

The dedicated Notes editor candidate probe workflow installs pinned dependencies in a temporary directory, builds with esbuild targeting ES2020 and React 19.1.1, and exercises Chromium/WebKit at desktop and mobile widths. Its generated package lock and dependency tree are diagnostic artifacts, not the application lock. Passing the isolated probe is necessary, but not sufficient: subsequent integration must update package.json and package-lock.json together and pass the actual LifeOS runtime, CSP and browser suite. No package or CSP changes to the production application have been made by this probe.

The first candidate run (49095315295) installed dependencies and bundled successfully: 791,151 JS bytes and 14,699 CSS bytes for the standalone probe, including React. Browser acceptance failed on the initial Chromium check requiring no img/script elements under the editor. This is a failed safety gate, not evidence that script executed. CodeMirror intentionally creates src-less `img.cm-widgetBuffer` elements for caret handling (https://discuss.codemirror.net/t/widget-placement/8833). The revised probe logs any other resource-bearing nodes, checks attributes of caret buffers, and requires that both external and same-origin images in Markdown generate no resource requests. The upstream table widget remains separately blocked. Do not mount Atomic in the application until this stricter resource-aware gate passes.

## Renderer decision

- Marked provides GFM tables, fenced code and extensible renderers. It emits HTML and requires a separate sanitizer.
- react-markdown offers native React nodes and plugins for GFM and math. It adds a unified pipeline and a larger dependency surface for this small preview.
- markdown-it offers token transforms and plugin support. It also needs explicit controls for unsafe links and embedded resources.

Marked and DOMPurify together measured 91,208 bytes minified and 30,267 bytes gzipped in a standalone browser esbuild probe targeting ES2022. This is a package probe, not the delta for the whole UI. Two direct dependencies and one transitive optional types package are locked. Rendering runs when preview is open. Raw HTML and images are disabled, output elements and attributes are allowlisted and only HTTP(S) links survive. Code is plain text. Math stays portable source pending a measured safe extension. No remote assets or external rendering services are required.

## Export and follow-up

A future export should page through the full authorized record set, preserve body verbatim as notes/<id>.md, and write a separate manifest containing title, folder, tags, revision, timestamps and target IDs. Include the verified private file tree described in attachments.md. Use record IDs to avoid title collisions, path traversal and platform-reserved names. Verify hashes and links before importing. No exporter, dedicated note-to-note links or hosted backup job ships in this slice.

The second probe (49097816171) passed the inert DOM and source editing checks in Chromium but failed the CSP gate on `img-src: data`. Upstream inline-preview.css uses a data-URI SVG mask for external link icons. A scoped CSS override replaces that mask with a text glyph; the probe retains `img-src 'self'` and the same resource checks. The table widget's automatic resource loading remains a separate blocker.

## Document save controller

The editor-independent note save controller debounces body updates by 800 ms, allows only one in-flight request per note, and retains the exact frozen request and mutation key on unknown outcomes. New typing during a save remains queued. Revision conflicts preserve the local draft; metadata-only revisions can be adopted because the update patches only body. A newer remote body or archive blocks writes rather than overwriting silently. The controller is covered by deterministic unit tests with injected timers and transport. This is an integration foundation, not a shipped autosave UI. The owner of the future editor must retain controllers across view changes and explicitly manage recovery and disposal. No private document text is written to browser storage by this slice.

## Inline document editor

The candidate workflow 49098040185 passed the safe inline configuration in Chromium and WebKit at 1280, 390 and 320 px. The diagnostic table case confirms upstream tables can fetch images; it is not permission to enable them.

The application locks the 28 additional dependency entries from candidate artifact 16669378140 without updating unrelated packages. Atomic 0.6.2 + CodeMirror 6 are mounted directly inside contextual note pages. Live Preview is the default; Source and sanitized Marked Reading are available without converting the document into a rich-text data model. Source remains available for image markup and tables. No imageBlocks or table widget is mounted. A scoped CSS rule replaces the embedded link-icon mask. The authenticated HTML response gets a fresh cryptographically random style nonce; CodeMirror receives it via its supported cspNonce facet. Script, image and connection restrictions remain unchanged.

The body uses the serialized save controller. The app-lifetime draft registry retains unsent Markdown and unresolved requests across route changes, flushes ordinary dirty drafts on leaving a document and exposes detached drafts for copying/retry/discard. The browser receives a beforeunload warning for unsaved drafts. Private note bodies are not persisted to browser storage; full page reload recovery is not implemented. Property and attachment edits remain in the existing modal and are blocked while an unresolved body mutation exists. Journal list and creation still use the existing composer. Full inline title/creation, durable body storage, wiki links, math, attachment integration and the safe table editor remain follow-up work. An actual production CSP/Worker and browser CI pass is required before accepting this slice.

The inline editor acceptance now drives actual CodeMirror input in Chromium and WebKit, exercises a deliberately lost mutation receipt, additional typing and detachment/reopening, verifies the identical replay payload and the subsequent revision, and checks a remote edit after refresh without an extra mutation. Registry unit tests cover navigation flush, unknown-outcome retention and explicit discard. Conflict resolution propagates the fetched canonical record back to workspace caches.

## Reload recovery

Unconfirmed user-authored Markdown and the exact body-only mutation request are checkpointed in sessionStorage, scoped to the current tab. This deliberately changes the earlier memory-only design to support reload recovery. Confirmed and explicitly discarded drafts are removed. A restored in-flight request is treated as unknown, never automatically replayed on startup. Reopening the note reconciles with the fetched revision; explicit retry retains the original mutation key. Storage can be disabled or exhausted, and closing the tab may lose the draft. No credentials, Telegram data, attachment bytes or unrelated record fields are stored. Browser storage is not encrypted by the app; do not treat it as a long-term private vault.

## Inline note creation

Contextual workspaces now create a named empty Markdown document directly, then open the full editor. The JournalEntry body must still be present and non-null, but may be empty; required text on other record kinds remains unchanged. One app-owned creation queue preserves the exact request on unknown outcomes, including same-tab reloads, and never starts another create while the result is uncertain. Creation in Journal and property editing still use their existing composer. No D1 migration or new resource is needed.

Browser acceptance now reloads the actual page after a lost response and second edit, then verifies that no mutation was automatically replayed and the restored request is identical. A storage quota or availability failure is displayed while unsaved content remains in memory. Confirmed recovery checkpoints must be removed.

## Bounded document capacity

Migration 0008 raises the encoded JSON data budget for JournalEntry alone from 16 to 48 KiB, retaining the existing 64 KiB HTTP request limit and 112 KiB page budget for full before/after history. The size is measured in encoded UTF-8 bytes including metadata and JSON escaping; the character limit is 49152. This is intentionally a bounded intermediate step, not unlimited document storage. The existing atomic mutation/receipt contract, IDs, links and attachment metadata remain intact. Migration rebuilds the records table and both dependent tables in one transaction, preserves all indexes and does not change Telegram tables. A future separate body store will need version references and a bounded history contract; it is not implemented here.

The production browser gate found a highlighting plugin crash with duplicate Lezer/CodeMirror versions. The lockfile now uses the already resolved 1.5.7 common, 6.7.6 state and 6.44.3 view at the root and removes nested duplicate instances. The owner-only HTML test validates the per-response nonce instead of expecting literal template HTML. Full acceptance is required again.

## Knowledge extensions

KaTeX and marked-katex-extension are pinned to 0.18.10 and 5.1.13. MathML-only output avoids external fonts and dynamic HTML styles, with trust disabled, bounded macro expansion and a DOMPurify allowlist. Reading renders inline and display math through the existing Marked pipeline. Live Preview uses Marked token spans to place CodeMirror widgets only on exact source ranges outside the selection; nested/non-contiguous contexts stay editable as source. No math parser is implemented locally.

The existing Atomic table widget is enabled after a fail-closed esbuild adapter disables its image-preview extraction at the exact pinned upstream call site. Cell editing remains upstream functionality. No remote or same-origin images are loaded from Markdown, and the original source is unchanged. The adapter must be reviewed on package upgrade.

Atomic wikiLinks provides Live Preview and autocomplete; suggestions serialize stable record IDs and labels. Reading uses a narrow Marked link adapter. Both modes resolve only active documents within the currently loaded space; an ambiguous title or missing target is reported, not guessed. Cross-space links, backlinks, Mermaid and embedded attachments remain separate work. Full browser and CSP acceptance is required before accepting this change.

Knowledge acceptance uses real CodeMirror cells, MathML output and stable-ID navigation after a target rename in both browser engines. The fixture deliberately includes local and external image URLs and asserts that no corresponding network request occurs. The original fixture body is restored and the test target archived.

## Cross-space navigation and export

A stable `#note:<record-id>` route fetches one active JournalEntry through existing owner-only get, without mixing it into a different space. The document's parent link returns to its canonical primary space. ID links resolve by exact get; title/path links and autocomplete use an on-demand bounded 250-note index (15-second in-memory cache). Ambiguous or truncated title indexes do not guess. Backlinks explicitly refresh the bounded index and traverse actual Marked wiki tokens, excluding code and archived records. Partial results are labelled. Markdown export downloads the current source, including unsaved edits, as a UTF-8 .md file; no markup conversion, metadata bundle or attachment bytes are included.

## Private attachment links

The standalone document exposes the existing authorized Attachments component when the server advertises the storage binding. Insert link appends standard Markdown `[filename](attachment:los_<id>)` to the current draft. Reading renders an explicit download link (including private image syntax); Live Preview delegates to the same owner-checked download operation. The original verified response filename is used. No public object URL, automatic image request, binary data in Markdown, or CSP exception is added. Only files owned by the current note are served; stale/deleted or foreign file IDs fail on the server. Hosted R2 is still disabled. Embedded image previews are intentionally deferred; the link requires explicit activation.

## Isolated Mermaid rendering

Mermaid 12.4.1 is pinned with the dependency closure from an existing resolved lockfile. The renderer is a separate generated IIFE asset, not executed in the authenticated application. Only an explicit Render diagram action loads the owner-authorized /lifeos/diagram-renderer document. The parent CSP permits that exact frame route and retains its previous script/style/network restrictions. The frame has an opaque sandbox origin (allow-scripts, never allow-same-origin), a nonce for its trusted bundle, no network/worker/frame/font/image access, and inline styles only within the sandbox. Strict Mermaid configuration, no frontmatter/config directives, bounded source and edge count, SVG sanitization, and no bindFunctions call restrict the diagram. Only source and a random request ID are sent into the frame; no server records, session or attachments. Responses must originate from that frame's WindowProxy and opaque origin. The document source is unchanged. Up to eight fenced Mermaid blocks are shown as explicit preview panels in Reading and Live Preview, not automatically rendered on every keystroke. This is a new security boundary and must pass actual browser acceptance and size checks before production deployment.

Browser gates cover an actual opaque-origin Mermaid frame, no parent document access, inert SVG, byte-exact .md export, cross-space deep-link reload and backlinks. The local R2 suite now uploads through the document itself, inserts a private link, reloads, downloads the verified bytes and tests the deleted-file failure. A source-free probe/ready handshake precedes diagram transmission so an auth error or unrelated frame never receives the note text.

## Diary document workflow

The Journal retains its dated list and folder/tag filters. Opening an entry uses the existing stable document route, not a separate Markdown composer. The local New journal entry action uses the same app-owned idempotent creation queue as contextual notes, with an explicit editable diary date defaulting to the current local day. The confirmed new entry opens in Live Preview; returning from the editor returns to the Journal. No new storage or schema changes are involved. Global record creation and metadata editing retain the existing composer. Chromium and WebKit acceptance exercise diary creation, date, independent scope, body editing and reload.

Workspace search and recent note results open the same stable document route as the diary and wiki links. The search result retains its record identity for recent history. Metadata editing is still explicit; archived records remain excluded from search.

Global creation keeps the existing adaptive metadata composer and independent area/project/subject/task links. It creates an empty Markdown body (or preserves a supplied initial body), then opens the stable document route only when the receipt belongs to the current editor origin. Existing note metadata is edited explicitly from the document toolbar, without a second body editor. Active notes opened through generic record actions use the document route; archived notes keep their restore flow. The global composer retains its exact-request retry and revision contract.

## Obsidian-style notes workspace — stage 1

Journal, contextual notes and direct document links share NotesWorkspace. The existing AppShell keeps its main and overlay roots, but suppresses ordinary task chrome on notes routes. The vault owns a desktop explorer and a mobile overlay; toggling the explorer does not unmount the document. Mobile rotation uses independent desktop/mobile visibility preferences. Back to notes closes the document; Exit notes returns to the owning area, project or subject, or restores the task inspector on its originating task route when available. Journal exits to its origin or Browse.

Direct document queries first resolve the document, then fetch its primary scope and owner, including a selected note beyond the bounded index when necessary. Confirmed record merges use the resolved scope, not the document ID alone. No database or Markdown storage format changes. Folder paths are still derived from existing notes; permanent empty folders, folder operations, inline title editing and keyboard accessory commands belong to later stages.

## Obsidian-style notes workspace — stage 2

The note document has a compact sticky command strip with Live Preview, Source and Reading icons, the existing system action menu for metadata and Markdown export, and a centered reading-width canvas. The title is edited in place. The existing note save controller serializes title and body against one revision, only patches changed fields, preserves the exact unknown request, and merges disjoint remote title/body edits while rejecting conflicting edits to the same field. Existing body-only tab checkpoints remain readable; new checkpoints retain title and body drafts and the exact submitted patch. Empty titles are retained locally until corrected, never written to the server. Metadata editing remains disabled while the document has an unresolved change. No new schema or dependency.

## Obsidian-style notes workspace — stage 3

The explorer uses a nested path tree, with explicit persistent NoteFolder records alongside implicit legacy paths. The record's primary vault scope follows the existing note owner rules, but folder records have only one explicit owner link. Existing D1 record storage, revisions, audit and idempotent receipts support the new kind without a table migration. SQL guards prevent duplicate active marker paths and prevent rename/archive of a nonempty marker, including descendants created concurrently. A folder path is logical, not an R2 or filesystem path.

Notes can be moved within their vault without changing their ID or Markdown. The explorer supports collapsible nested branches, name/date/updated sorting, scope-preserving creation, tag/search filters and system menus. The folder mutation controller preserves exact unknown requests across routes. Requests involving protected paths stay in memory only. Other requests can survive a reload. Archived markers can be restored using the standard record API. Existing implicit folders need no migration; to preserve an implicit folder after its final note leaves, use Keep folder when empty in its context menu. The bounded index is explicitly marked partial, and rename/archive is disabled in that state.

### Stage 3 — atomic subtree moves

The web-only move_note_folder operation accepts the exact active subtree member IDs, revisions, kinds and paths, scoped to one vault, with an explicit destination. Both explicit markers and implicit legacy folders are supported. A single D1 batch writes all members, reserves the mutation key, records the complete before/after group and finishes the audit request. A NOT NULL receipt gate verifies the source is empty, the destination contains exactly the committed members, and the owner revision is unchanged. Concurrent source/destination changes roll back the batch. No merge into existing paths or movement into a descendant is allowed. The client validates the full receipt before applying the group to the cache and persists the exact intent across reloads. Unresolved local document drafts block submission; partial indexes block recursive moves. Limits: 50 active members and the existing 112 KiB group audit payload budget. Archived records retain their historical paths; recursive deletion and cross-vault moves are intentionally not offered.

### Access changes during editing

A folder password applies to the web interface. The owner can still read and edit the notes through MCP. Each browser tab unlocks a folder independently. Reloading the tab clears its unlock session.

When another tab changes folder access, LifeOS hides affected drafts while it checks permissions. Unconfirmed folder changes and pending note creations with a folder path stay in memory during recovery. If the destination is locked, unlock it in the explorer and retry before reloading or closing the tab. A retry uses the original mutation key, including when a previous response arrived after the access change.

### Deleting a folder

Delete folder uses the web-only `archive_note_folder` operation. It checks every active note and marker in the subtree, including filtered or collapsed descendants. Unlock all overlapping protected paths first. The same D1 batch checks the current session, owner, revisions and membership, archives the records and writes the grouped receipt. The existing group limits of 50 records and 112 KiB for the combined before/after snapshots apply. The UI never splits a deletion into independent writes.

Archive restores notes and folder markers individually at their original paths. For a protected path with no active items, open **Explorer filters** in the original Notes workspace. Use **Archive options** in the footer to unlock the path, then choose **Open Archive** in that menu. Reloading the tab requires the password again. Removing a password also removes protection from archived records under that path.

## Obsidian-style notes workspace — stage 4

The mobile/coarse-pointer Markdown accessory lives outside the scrollable reader, in a workspace-owned footer. It appears when the text editor or its accessory has focus, and is hidden in Reading, during title editing, or under the mobile explorer. Commands use the existing CodeMirror state, selection and history, not DOM text replacement. Each formatting action is an isolated history transaction. Normalized CodeMirror offsets and Text insertions preserve the editor's original CRLF/LF serialization. IME composition blocks document-changing commands. The text tag command inserts Markdown hashtag syntax; metadata tags still use note properties. Wiki completion remains the existing Atomic extension. Attachments use the existing private file panel; a cursor insertion is accepted only while the original editor document and draft remain unchanged. Other file-panel insertions retain the append behavior.

VisualViewport resize/scroll events constrain the workspace only at normal zoom when the visible viewport is substantially occluded; the reader shrinks without overlaying the caret. Safe-area padding and horizontal command scrolling remain available with a hardware keyboard. The isolated command/viewport tests and browser acceptance cover text selection, Undo/Redo, visibility and persistence; actual iOS system keyboard behavior still requires device acceptance.

## Obsidian-style notes workspace — stage 5 stabilization

Note title/body saves, note creation and folder changes share the same conservative outcome classifier. Incomplete receipts or missing error codes retain the original mutation intent. Preflight denials during a replay cannot prove that the earlier request did not commit. Valid receipts must have the expected next revision; note saves also check that the other field was preserved, and creation checks the actual title and submitted fields. The inline note-creation and folder-operation queues mutually block new structural changes during unresolved operations, but recovery remains available. The global composer checks these pending operations before opening a new note form. A cursor attachment insertion never silently falls back to append: the user can explicitly cancel it or select the insertion point again.

### Stage 5 — acceptance contracts

Folder command fields have stable accessible labels independent of dynamic options. The explorer exposes a note row identity by record ID and a distinct open-document control. Browser acceptance uses those identities for opening documents and operating menus; it covers two identical titles, independently moving the target, preserving the other note byte-for-byte, and opening each canonical document. Composer replay acceptance checks the complete original and replay receipts, then verifies one document row rather than counting all related menu buttons.

## Obsidian-style design refinement — stage 1

The note canvas has a single workspace header, with document mode and save controls mounted in it; the separate document toolbar and mobile Markdown accessory have been removed. CodeMirror and its history, native editing, wiki completion, IME handling and viewport resize logic remain. Filename and document text share the same horizontal edge in Source, Live Preview and Reading; folder and tags are accessible in Edit note instead of occupying the reading canvas. Backlinks and Attachments are requested only from Document options and shown in an accessible modal panel. The separate Insert attachment at cursor command retains the validated editor selection while the panel is open. Attachment retry state belongs to the existing tab-wide registry and survives closing/reopening a panel; an unresolved change remains visible even when the panel is dismissed. No change to D1, R2 or the existing record contracts. The system iOS input assistant and explorer redesign remain subsequent work; Safari PWA does not expose a supported switch to disable the native accessory bar.

### Design refinement — stage 2: file explorer

The explorer now uses the shared Browse row contract, with a compact monochrome tree, left-aligned folder disclosure and document labels, and restrained context commands. File creation, folder creation, search/filter/sort and expand/collapse-all controls live in a fixed footer outside the independently scrollable tree. The footer contains only those four controls. Search, tag and sort fields mount on request. The tree highlights matches in titles and shows short excerpts for matching note text. Folder and tag metadata are reused until the record snapshot changes. Existing exact ID row selectors, folder mutation receipts and scoped storage are unchanged. The document geometry regression is addressed by making the outer document canvas the sole owner of horizontal width and insets, including overriding Atomic's internal column layout, and by testing actual text after the editor applies its mode. Browser acceptance covers collapsed and expanded folders, on-demand filters, and existing persistence and move scenarios.

### Design refinement — stage 3: iOS input assistant and viewport

The arrows and Done above the iOS keyboard belong to WebKit's native input accessory view, not a LifeOS toolbar. Apple documents this as Form Assistant; the W3C Editing discussion (https://github.com/w3c/editing/issues/545, September 2026) confirms web content cannot currently suppress it. CodeMirror already uses a contenteditable surface, so converting task textareas or setting inputmode=none would sacrifice native editing without a supported solution. No browser-private API, keyboard emulation, focus suppression or global tabindex rewrite is introduced. Native WKWebView hosting would be a separate application architecture if complete suppression is required.

Notes and mobile task composers now share a measured VisualViewport geometry model: normal zoom, finite/clamped geometry, substantial occlusion rather than an assumed keyboard height. The task sheet can use the full remaining viewport and no longer reserves the keyboard-covered bottom safe area; the note reader removes duplicate bottom spacing under occlusion. CSSOM properties are restored on zoom, resize, unmount and keyboard dismissal. Note filter fields unmount when entering a document, while filter values remain applied; inline filename editing uses the native Done key hint. Native text inputs, undo, focus and composition remain intact. Added pure geometry and browser simulation regressions; headless WebKit cannot render the actual UIKit keyboard or confirm removal of native Form Assistant. Physical iPhone acceptance remains necessary.

### Design refinement — stage 4: floating controls and document polish

The original iPhone reference has a single circular explorer control and a capsule containing the reading toggle and overflow menu. The note canvas now follows that hierarchy. Reading toggles back to the previous editing mode; explicit Live Preview / Source / Reading choices and Back to notes remain available through the existing system menu, along with attachments and backlinks. The clean save state does not consume visual space; saving and uncertain states retain their existing status and recovery actions.

On narrow screens the drawer occupies 84% (capped at 360 CSS px and reserving the full 56 px for the close control) of the workspace and shifts the entire document at its existing width, instead of dimming an unchanged document underneath. The exposed strip remains a dismiss target; the editor is inert while the drawer is open, but stays mounted. Controls float over the reader, and reduced-motion preferences disable slide transitions. File and folder rows retain their immutable record identity, native context commands, and exact mutation contracts. Typography and body ink are scoped to notes; no global theme or database changes. Browser acceptance now verifies applied editing modes, the compact control group, actual drawer geometry, retained editor instance and previous-mode restoration. The reference's system status bar and keyboard are not imitated; the custom Markdown accessory stays removed as requested.

The reference also contains a multi-tab navigation capsule. LifeOS deliberately does not render fictitious history or tab controls: those are separate product features. The document remains free of a bottom toolbar.
