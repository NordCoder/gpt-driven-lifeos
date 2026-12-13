# Journal and linked notes

## Format and access

Use the existing JournalEntry record for dated standalone and contextual notes. D1 stores portable Markdown in body (existing 12,000-character limit). Its title, date, optional area_id, project_id, subject_id, task_id, folder and tags travel through the existing validated record API, revisions, history and owner-only MCP operations. Retrieve schema before edits. Keep the mutation key and original request on a lost response. No new AI tools or privileges are needed.

Folders are virtual slash-delimited paths, up to 12 segments. Selecting a parent includes descendants. Tags are comma-separated, case-insensitive and normalized to NFC for matching. A note can belong to one folder and have multiple tags. These logical labels grant no access and never form filesystem paths. Workspace search includes body and metadata. The journal filters loaded entries and reports partial results. The Core list query still searches titles. For a larger corpus, index normalized text and tags on writes and verify hosted indexing support before depending on it.

## Primary document spaces (Notes Foundation)

Retain JournalEntry, record IDs, existing revisions, references and audit history. Do not copy or migrate existing notes merely to classify them. Primary ownership is derived deterministically from the first non-null link: task_id, subject_id, project_id, area_id, otherwise journal. Broader links remain useful context, not additional memberships. Archived or temporarily unavailable owners do not cause a document to become a journal entry.

The additive list filters `kind: JournalEntry, note_scope: journal` or `note_scope: task|subject|project|area, note_owner_id: <id>` apply before pagination. Scope type and owner kind are validated. Existing area_id, project_id and subject_id filters retain broad legacy semantics and can still be combined. Omitting note_scope keeps the existing MCP/HTTP behavior. No schema or migration changes are required.

The upcoming workspace will switch navigation and list rendering together, so no task/subject document becomes inaccessible while the new routes are being built. Until that UI slice is integrated, the previous editor and journal screen remain usable. Use scoped sources for every new workspace, and keep search/archive capable of finding all notes. Folder paths and tags are local to the selected scope; identical paths in different scopes do not merge. A note moved between scopes preserves its ID, body, history and attachments.

Keep the current 12,000-character / 16 KiB record bounds until a separately tested document-body storage design replaces them. Do not globally increase limits or invent a second copy of the text.

## Renderer decision

- Marked provides GFM tables, fenced code and extensible renderers. It emits HTML and requires a separate sanitizer.
- react-markdown offers native React nodes and plugins for GFM and math. It adds a unified pipeline and a larger dependency surface for this small preview.
- markdown-it offers token transforms and plugin support. It also needs explicit controls for unsafe links and embedded resources.

Marked and DOMPurify together measured 91,208 bytes minified and 30,267 bytes gzipped in a standalone browser esbuild probe targeting ES2022. This is a package probe, not the delta for the whole UI. Two direct dependencies and one transitive optional types package are locked. Rendering runs when preview is open. Raw HTML and images are disabled, output elements and attributes are allowlisted and only HTTP(S) links survive. Code is plain text. Math stays portable source pending a measured safe extension. No remote assets or external rendering services are required.

## Export and follow-up

A future export should page through the full authorized record set, preserve body verbatim as notes/<id>.md, and write a separate manifest containing title, folder, tags, revision, timestamps and target IDs. Include the verified private file tree described in attachments.md. Use record IDs to avoid title collisions, path traversal and platform-reserved names. Verify hashes and links before importing. No exporter, dedicated note-to-note links or hosted backup job ships in this slice.
