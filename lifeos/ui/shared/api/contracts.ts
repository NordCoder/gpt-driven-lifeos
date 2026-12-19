/** Browser transport types. Runtime validation remains owned by lifeos/schema.mjs. */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };
export type RecordData = Record<string, JsonValue>;
export type RecordId = string;
export type MutationKey = string;

export type RecurrenceRule = {
  version: 1;
  unit: 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';
  interval: number;
  basis: 'scheduled' | 'completion';
  anchor: string;
  zone: string;
  time: string | null;
  start?: string;
  until?: string;
  weekdays?: number[];
  monthDays?: number[];
  annualDates?: string[];
  annualWeekdayOrdinals?: { month: number; weekday: number; ordinal: number }[];
  lastMonthDay?: true;
  weekdayOrdinal?: { weekday: number; ordinal: number };
  businessOrdinal?: number;
  businessOrdinals?: number[];
  businessInterval?: true;
  weekdayOrdinals?: { weekday: number; ordinal: number }[];
  anchorInstant?: string;
};

export type TaskData = RecordData & {
  status?: string | null;
  due_date?: string | null;
  scheduled_at?: string | null;
  scheduled_has_time?: boolean | null;
  completed_at?: string | null;
  parent_id?: RecordId | null;
  subject_id?: RecordId | null;
  section_id?: RecordId | null;
  repeat?: string | null;
  recurrence?: RecurrenceRule | null;
  labels?: string | null;
};

export interface LifeOSRecord<Kind extends string = string, Data extends RecordData = RecordData> {
  id: RecordId;
  kind: Kind;
  title: string;
  data: Data;
  body_omitted?: boolean;
  body_bytes?: number;
  body_sha256?: string;
  area_id: RecordId | null;
  project_id: RecordId | null;
  collection_id: RecordId | null;
  revision: number;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

interface NoteChunk {
  id: RecordId;
  revision: number;
  body_bytes: number;
  body_sha256: string;
  text: string;
  offset_bytes: number;
  next_cursor: string | null;
  eof: boolean;
}

export type Task = LifeOSRecord<'Task', TaskData>;

export interface ListSource {
  kind: string;
  area_id?: RecordId;
  project_id?: RecordId;
  collection_id?: RecordId;
  section_id?: RecordId;
  task_context_id?: RecordId;
  exact_task_scope?: true;
  subject_id?: RecordId;
  note_scope?: 'journal' | 'task' | 'subject' | 'project' | 'area';
  note_owner_id?: RecordId;
  note_index?: true;
  include_archived?: boolean;
  archived_only?: boolean;
  query?: string;
  plan_id?: RecordId;
  plan_date?: string;
  [filter: string]: JsonValue | undefined;
}

interface FolderLock {
  archived?: boolean;
  path: string;
  salt: string;
  locked: boolean;
}
export interface Page<T> {
  folder_locks?: FolderLock[];
  items: T[];
  next_cursor: string | null;
}

export interface BoundedList<T> {
  next_cursor?: string;
  folder_locks?: FolderLock[];
  items: T[];
  partial: boolean;
}

export interface MutationIdentity {
  mutation_key: MutationKey;
}

export interface RevisionMutation extends MutationIdentity {
  id: RecordId;
  expected_revision: number;
}

export interface CreateArgs extends MutationIdentity {
  kind: string;
  title: string;
  data: RecordData;
  area_id?: RecordId | null;
  project_id?: RecordId | null;
  collection_id?: RecordId | null;
}

export interface UpdateArgs extends RevisionMutation {
  title?: string;
  data?: RecordData;
  area_id?: RecordId | null;
  project_id?: RecordId | null;
  collection_id?: RecordId | null;
}

export interface MutationReceipt {
  mutation_request_id: string;
  replayed: boolean;
}

export interface RecordSummary {
  id: RecordId;
  kind: string;
  title: string;
  archived_at: string | null;
  data: { status: JsonValue };
}

export interface ActivityGroup {
  channel?: 'web' | 'mcp' | null;
  request_id: string;
  created_at: string;
  changes: {
    record_id: RecordId;
    revision: number;
    before: RecordSummary | null;
    after: RecordSummary;
  }[];
}

export interface FieldDefinition {
  type: string;
  required?: boolean;
  max?: number;
  min?: number;
  options?: string[];
  target?: string;
}

export interface SchemaInfo {
  bank_history?: boolean;
  version: string;
  system: Record<string, Record<string, FieldDefinition>>;
  custom_types: string[];
  limits: {
    data_bytes: number;
    note_data_bytes?: number;
    collection_fields: number;
    query_limit: number;
  };
}

export interface ApiOperations {
  bank_history: {
    args: { from: string; to: string };
    result: {
      items: { reference: string; kind: 'Income' | 'Expense'; title: string; data: RecordData }[];
      skipped: number;
    };
  };
  folder_lock: {
    args: {
      action: 'set' | 'unlock' | 'lock' | 'remove' | 'change';
      note_scope: NonNullable<ListSource['note_scope']>;
      note_owner_id?: string;
      path: string;
      salt?: string;
      proof?: string;
    };
    result: { changed: true };
  };
  reminder_status: {
    args: { endpoint?: string };
    result: {
      publicKey: string | null;
      registered?: boolean;
      now: number;
      due?: number | null;
      upcoming?: number | null;
    };
  };
  reminder_subscribe: { args: { endpoint: string }; result: { registered: boolean } };
  reminder_unsubscribe: { args: { endpoint: string }; result: { registered: boolean } };
  schema: { args: Record<string, never>; result: SchemaInfo };
  get: {
    args: { id: RecordId; note_window?: true };
    result: { record: LifeOSRecord; note_chunk?: NoteChunk };
  };
  note_stat: {
    args: { id: RecordId };
    result: Pick<
      LifeOSRecord<'JournalEntry'>,
      'id' | 'kind' | 'title' | 'revision' | 'archived_at'
    >;
  };
  note_read: {
    args: { id: RecordId; revision: number; cursor: string; current: true };
    result: NoteChunk;
  };
  list: {
    args: ListSource & { full: true; limit: number; cursor: string | null };
    result: Page<LifeOSRecord>;
  };
  create: { args: CreateArgs; result: MutationReceipt & { record: LifeOSRecord } };
  note_replace: { args: UpdateArgs; result: MutationReceipt & { record: LifeOSRecord } };
  update: { args: UpdateArgs; result: MutationReceipt & { record: LifeOSRecord } };
  archive: { args: RevisionMutation; result: MutationReceipt & { record: LifeOSRecord } };
  restore: { args: RevisionMutation; result: MutationReceipt & { record: LifeOSRecord } };
  complete_tree: {
    args: RevisionMutation & { legacy_zone?: string };
    result: MutationReceipt & { records: Task[] };
  };
  restore_tree: {
    args: RevisionMutation & { legacy_reopen?: true };
    result: MutationReceipt & { records: Task[] };
  };
  move_tree: {
    args: UpdateArgs & {
      sibling_positions?: Array<{ id: string; expected_revision: number; position: number }>;
    };
    result: MutationReceipt & { records: Task[] };
  };
  archive_note_folder: {
    args: Omit<ApiOperations['move_note_folder']['args'], 'destination'>;
    result: ApiOperations['move_note_folder']['result'];
  };
  move_note_folder: {
    args: MutationIdentity & {
      note_scope: NonNullable<ListSource['note_scope']>;
      note_owner_id?: RecordId;
      source: string;
      destination: string;
      members: Array<{
        id: RecordId;
        expected_revision: number;
        kind: 'JournalEntry' | 'NoteFolder';
        folder: string;
      }>;
    };
    result: MutationReceipt & { records: LifeOSRecord[] };
  };
  history: {
    args: { id: RecordId; limit: number; cursor?: number };
    result: {
      items: {
        request_id: string;
        revision: number;
        before: LifeOSRecord | null;
        after: LifeOSRecord;
        created_at: string;
      }[];
      next_cursor: number | null;
    };
  };
  activity: { args: { limit: number; cursor?: string | null }; result: Page<ActivityGroup> };
}

export type ApiOperation = keyof ApiOperations;
export type ApiArgs<Op extends ApiOperation> = ApiOperations[Op]['args'];
export type ApiResult<Op extends ApiOperation> = {
  status: 'ok';
  request_id: string;
} & ApiOperations[Op]['result'];
