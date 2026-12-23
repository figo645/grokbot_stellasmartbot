'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const dataDir = path.join(__dirname, 'data');
const masterPath = path.resolve(process.env.MASTER_SQLITE_PATH || path.join(dataDir, 'master.sqlite'));
const runtimePath = path.resolve(process.env.RUNTIME_SQLITE_PATH || path.join(dataDir, 'runtime.sqlite'));
const legacySetting = process.env.LEGACY_SQLITE_PATH;
const legacyPath = legacySetting === 'disabled' ? null : path.resolve(legacySetting || process.env.SQLITE_PATH || path.join(dataDir, 'grokbot.sqlite'));
if (masterPath === runtimePath) throw new Error('MASTER_SQLITE_PATH and RUNTIME_SQLITE_PATH must be different files');
const pendingChatRoutineIds = new Set();
fs.mkdirSync(path.dirname(masterPath), { recursive: true });
fs.mkdirSync(path.dirname(runtimePath), { recursive: true });

const master = new Database(masterPath);
const runtime = new Database(runtimePath);
for (const db of [master, runtime]) {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)');
}

master.exec(`
  CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS bots (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, color TEXT NOT NULL, position INTEGER NOT NULL,
    gender_presentation TEXT NOT NULL DEFAULT 'female', conversation_style TEXT NOT NULL DEFAULT 'playful',
    avatar_shape TEXT NOT NULL DEFAULT 'blob', is_director INTEGER NOT NULL DEFAULT 0,
    office_name TEXT NOT NULL DEFAULT '', office_description TEXT NOT NULL DEFAULT '',
    personality_traits TEXT NOT NULL DEFAULT '[]', interaction_notes TEXT NOT NULL DEFAULT '', growth_summary TEXT NOT NULL DEFAULT '',
    version INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, archived_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS routine_definitions (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, freq TEXT NOT NULL, bot_id TEXT NOT NULL, task TEXT NOT NULL,
    run_time TEXT NOT NULL, timezone TEXT NOT NULL, weekday INTEGER NOT NULL, anchor_date TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS bot_teams (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, archived_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS bot_team_members (
    team_id TEXT NOT NULL, bot_id TEXT NOT NULL, position INTEGER NOT NULL,
    PRIMARY KEY (team_id,bot_id), FOREIGN KEY(team_id) REFERENCES bot_teams(id)
  );
  CREATE INDEX IF NOT EXISTS bot_team_members_team_idx ON bot_team_members(team_id,position);
  CREATE TABLE IF NOT EXISTS master_revisions (
    revision_id INTEGER PRIMARY KEY AUTOINCREMENT, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
    version INTEGER NOT NULL, action TEXT NOT NULL, snapshot_json TEXT NOT NULL,
    changed_at INTEGER NOT NULL, changed_by TEXT NOT NULL DEFAULT 'local-user'
  );
  CREATE INDEX IF NOT EXISTS master_revisions_entity_idx ON master_revisions(entity_type,entity_id,revision_id DESC);
  CREATE INDEX IF NOT EXISTS routine_definitions_bot_idx ON routine_definitions(bot_id,deleted_at,enabled);
`);

// Upgrade existing master databases without disturbing user-defined Bots.
const botColumns = new Set(master.prepare('PRAGMA table_info(bots)').all().map(column => column.name));
if (!botColumns.has('avatar_shape')) master.exec("ALTER TABLE bots ADD COLUMN avatar_shape TEXT NOT NULL DEFAULT 'blob'");
if (!botColumns.has('is_director')) master.exec('ALTER TABLE bots ADD COLUMN is_director INTEGER NOT NULL DEFAULT 0');
if (!botColumns.has('office_name')) master.exec("ALTER TABLE bots ADD COLUMN office_name TEXT NOT NULL DEFAULT ''");
if (!botColumns.has('office_description')) master.exec("ALTER TABLE bots ADD COLUMN office_description TEXT NOT NULL DEFAULT ''");
if (!botColumns.has('personality_traits')) master.exec("ALTER TABLE bots ADD COLUMN personality_traits TEXT NOT NULL DEFAULT '[]'");
if (!botColumns.has('interaction_notes')) master.exec("ALTER TABLE bots ADD COLUMN interaction_notes TEXT NOT NULL DEFAULT ''");
if (!botColumns.has('growth_summary')) master.exec("ALTER TABLE bots ADD COLUMN growth_summary TEXT NOT NULL DEFAULT ''");

runtime.exec(`
  CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS messages (
    bot_id TEXT NOT NULL, position INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (bot_id, position)
  );
  CREATE TABLE IF NOT EXISTS conversation_summaries (
    bot_id TEXT PRIMARY KEY, covered_count INTEGER NOT NULL, source_hash TEXT NOT NULL,
    summary TEXT NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS routine_runtime (
    routine_id TEXT PRIMARY KEY, definition_version INTEGER NOT NULL, next_run_at INTEGER, last_run_at INTEGER,
    last_status TEXT, last_error TEXT, last_result TEXT
  );
  CREATE TABLE IF NOT EXISTS routine_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, routine_id TEXT NOT NULL, definition_version INTEGER NOT NULL,
    scheduled_at INTEGER NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER,
    status TEXT NOT NULL, result TEXT, error TEXT, task TEXT NOT NULL, routine_name TEXT NOT NULL, bot_id TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS routine_runs_history_idx ON routine_runs(routine_id,id DESC);
  CREATE INDEX IF NOT EXISTS routine_runs_finished_idx ON routine_runs(status,finished_at);
  CREATE TABLE IF NOT EXISTS memories (
    id TEXT PRIMARY KEY, content TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS memories_updated_idx ON memories(updated_at DESC);
  CREATE TABLE IF NOT EXISTS bot_memories (
    id TEXT PRIMARY KEY, bot_id TEXT NOT NULL, category TEXT NOT NULL, content TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'automatic', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bot_memories_bot_updated_idx ON bot_memories(bot_id,updated_at DESC);
  CREATE TABLE IF NOT EXISTS bot_presence (
    bot_id TEXT PRIMARY KEY, mood TEXT NOT NULL DEFAULT 'calm', affinity INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bot_tasks (
    id TEXT PRIMARY KEY, assigned_bot_id TEXT NOT NULL, assigned_by_bot_id TEXT NOT NULL,
    title TEXT NOT NULL, instructions TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
    result TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, completed_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS bot_tasks_assignee_idx ON bot_tasks(assigned_bot_id,status,updated_at DESC);
  CREATE TABLE IF NOT EXISTS annual_reports (
    id TEXT PRIMARY KEY, year INTEGER NOT NULL, director_id TEXT NOT NULL,
    status TEXT NOT NULL, progress TEXT NOT NULL, data TEXT, error TEXT, workers TEXT NOT NULL DEFAULT '[]', discussion TEXT NOT NULL DEFAULT '[]', checkpoint TEXT NOT NULL DEFAULT '{}', source_data TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS annual_report_triggers (
    report_year INTEGER PRIMARY KEY, due_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
    report_id TEXT, error TEXT, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ontology_sync_runs (
    id TEXT PRIMARY KEY, status TEXT NOT NULL, phase TEXT NOT NULL,
    progress INTEGER NOT NULL DEFAULT 0, detail TEXT NOT NULL DEFAULT '',
    events TEXT NOT NULL DEFAULT '[]', result TEXT, error TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ontology_sync_runs_updated_idx ON ontology_sync_runs(updated_at DESC);
  CREATE TABLE IF NOT EXISTS ontology_memories (
    id TEXT PRIMARY KEY, scope TEXT NOT NULL, bot_id TEXT, sync_run_id TEXT,
    kind TEXT NOT NULL, label TEXT NOT NULL, content TEXT NOT NULL,
    confidence REAL, source_summary TEXT NOT NULL DEFAULT '', relations TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ontology_memories_scope_idx ON ontology_memories(scope,bot_id,updated_at DESC);
  CREATE INDEX IF NOT EXISTS ontology_memories_run_idx ON ontology_memories(sync_run_id,updated_at DESC);
  CREATE TABLE IF NOT EXISTS skills (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, instructions TEXT NOT NULL,
    checklist TEXT NOT NULL DEFAULT '[]', tags TEXT NOT NULL DEFAULT '[]', scope TEXT NOT NULL DEFAULT 'all',
    bot_ids TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'draft', source_type TEXT NOT NULL DEFAULT 'manual',
    source_ref TEXT NOT NULL DEFAULT '', source_summary TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1,
    usage_count INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
    is_system INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS skills_status_idx ON skills(status,deleted_at,updated_at DESC);
  CREATE TABLE IF NOT EXISTS skill_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, skill_id TEXT NOT NULL, version INTEGER NOT NULL,
    snapshot_json TEXT NOT NULL, change_type TEXT NOT NULL, changed_at INTEGER NOT NULL,
    UNIQUE(skill_id,version)
  );
  CREATE INDEX IF NOT EXISTS skill_versions_skill_idx ON skill_versions(skill_id,version DESC);
  CREATE TABLE IF NOT EXISTS task_workflows (
    id TEXT PRIMARY KEY, bot_id TEXT NOT NULL, bot_name TEXT NOT NULL, task TEXT NOT NULL,
    status TEXT NOT NULL, steps TEXT NOT NULL DEFAULT '[]', matched_skill_ids TEXT NOT NULL DEFAULT '[]',
    result_summary TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', started_at INTEGER NOT NULL, finished_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS task_workflows_bot_idx ON task_workflows(bot_id,finished_at DESC);
`);
const skillColumns = new Set(runtime.prepare('PRAGMA table_info(skills)').all().map(column => column.name));
if (!skillColumns.has('is_system')) runtime.exec('ALTER TABLE skills ADD COLUMN is_system INTEGER NOT NULL DEFAULT 0');
const annualReportColumns = new Set(runtime.prepare('PRAGMA table_info(annual_reports)').all().map(column => column.name));
if (!annualReportColumns.has('workers')) runtime.exec("ALTER TABLE annual_reports ADD COLUMN workers TEXT NOT NULL DEFAULT '[]'");
if (!annualReportColumns.has('discussion')) runtime.exec("ALTER TABLE annual_reports ADD COLUMN discussion TEXT NOT NULL DEFAULT '[]'");
if (!annualReportColumns.has('checkpoint')) runtime.exec("ALTER TABLE annual_reports ADD COLUMN checkpoint TEXT NOT NULL DEFAULT '{}'");
if (!annualReportColumns.has('source_data')) runtime.exec('ALTER TABLE annual_reports ADD COLUMN source_data TEXT');

function recordSchemaVersion(db, version, name) {
  return db.prepare('INSERT OR IGNORE INTO schema_migrations(version,name,applied_at) VALUES(?,?,?)').run(version, name, Date.now()).changes > 0;
}
recordSchemaVersion(master, 1, 'master-data-and-revisions');
recordSchemaVersion(master, 2, 'bot-avatar-shape');
recordSchemaVersion(master, 3, 'bot-director-pin');
recordSchemaVersion(master, 4, 'saved-bot-teams');
recordSchemaVersion(master, 5, 'bot-office-environment');
recordSchemaVersion(master, 6, 'bot-growth-profile');

function normalizeTraits(value) {
  const source = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[,，、\n]/) : [];
  return [...new Set(source.filter(item => typeof item === 'string').map(item => item.trim().slice(0, 40)).filter(Boolean))].slice(0, 12);
}
recordSchemaVersion(runtime, 1, 'runtime-history-and-scheduler');
recordSchemaVersion(runtime, 2, 'per-bot-long-term-memory');
recordSchemaVersion(runtime, 6, 'annual-team-reports');
recordSchemaVersion(runtime, 7, 'annual-report-live-discussion');
recordSchemaVersion(runtime, 8, 'conversation-context-summaries');
recordSchemaVersion(runtime, 9, 'knowledge-space-ontology-sync');
recordSchemaVersion(runtime, 10, 'reviewable-versioned-skills');
recordSchemaVersion(runtime, 11, 'task-workflow-recordings-and-system-skills');
recordSchemaVersion(runtime, 12, 'persistent-year-end-annual-report-trigger');
runtime.prepare("UPDATE annual_reports SET status='paused',progress='服务重启后已暂停，可继续共创。',error=NULL,workers='[]',updated_at=? WHERE status='generating'").run(Date.now());
runtime.prepare("UPDATE annual_report_triggers SET status='pending',updated_at=? WHERE status='running'").run(Date.now());
recordSchemaVersion(runtime, 3, 'bot-presence-and-rapport-state');
recordSchemaVersion(runtime, 4, 'bot-to-bot-work-items');
if (recordSchemaVersion(runtime, 5, 'bot-heart-count-starts-at-zero')) {
  runtime.prepare('UPDATE bot_presence SET affinity=0').run();
}

const botSnapshot = bot => ({
  id: bot.id, name: bot.name, role: bot.role, color: bot.color, position: bot.position,
  genderPresentation: bot.genderPresentation, conversationStyle: bot.conversationStyle,
  avatarShape: bot.avatarShape, isDirector: !!bot.isDirector,
  officeName: bot.officeName || '', officeDescription: bot.officeDescription || '',
  personalityTraits: normalizeTraits(bot.personalityTraits), interactionNotes: bot.interactionNotes || '', growthSummary: bot.growthSummary || ''
});
const routineSnapshot = routine => ({
  id: routine.id, name: routine.name, freq: routine.freq, botId: routine.botId, task: routine.task,
  time: routine.time, timezone: routine.timezone, weekday: routine.weekday,
  anchorDate: routine.anchorDate, enabled: !!routine.enabled
});

const addRevision = master.prepare(`INSERT INTO master_revisions(entity_type,entity_id,version,action,snapshot_json,changed_at,changed_by)
  VALUES(@entityType,@entityId,@version,@action,@snapshot,@changedAt,@changedBy)`);

function saveRevision(entityType, entityId, version, action, snapshot, changedAt, changedBy) {
  addRevision.run({ entityType, entityId, version, action, snapshot: JSON.stringify(snapshot), changedAt, changedBy });
}

function teamSnapshot(team) { return { id: team.id, name: team.name, botIds: team.botIds || [] }; }
function activeBotIds() { return new Set(master.prepare('SELECT id FROM bots WHERE archived_at IS NULL').all().map(row => row.id)); }
function normalizeTeam(input, { requireId = false } = {}) {
  if (!input || (requireId && (typeof input.id !== 'string' || !input.id))) throw new Error('Invalid Bot team');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 80) throw new Error('Team name must be 1–80 characters');
  if (!Array.isArray(input.botIds) || input.botIds.length < 1 || input.botIds.length > 30) throw new Error('A team must contain 1–30 Bots');
  const known = activeBotIds();
  const botIds = [];
  for (const id of input.botIds) {
    if (typeof id !== 'string' || !known.has(id)) throw new Error('A team member is not an active Bot');
    if (!botIds.includes(id)) botIds.push(id);
  }
  return { id: input.id, name, botIds };
}
function listTeams() {
  const teams = master.prepare('SELECT id,name,version,created_at AS createdAt,updated_at AS updatedAt FROM bot_teams WHERE archived_at IS NULL ORDER BY updated_at DESC,name').all();
  const membersStmt = master.prepare(`SELECT m.team_id AS teamId,m.bot_id AS botId,b.name AS botName,m.position
    FROM bot_team_members m JOIN bots b ON b.id=m.bot_id AND b.archived_at IS NULL WHERE m.team_id=? ORDER BY m.position`);
  return teams.map(team => {
    const members = membersStmt.all(team.id);
    return { ...team, members, botIds: members.map(member => member.botId) };
  });
}
const writeTeam = master.transaction((input, options = {}) => {
  const normalized = normalizeTeam(input, { requireId: !!input.id });
  const now = Date.now();
  const changedBy = String(options.changedBy || 'local-user').slice(0, 100);
  const id = normalized.id || 'team_' + now.toString(36) + Math.random().toString(36).slice(2, 8);
  const old = master.prepare('SELECT * FROM bot_teams WHERE id=?').get(id);
  if (normalized.id && (!old || old.archived_at !== null)) throw new Error('Bot team not found');
  const oldBotIds = old ? master.prepare('SELECT bot_id FROM bot_team_members WHERE team_id=? ORDER BY position').all(id).map(row => row.bot_id) : [];
  const changed = !old || old.name !== normalized.name || JSON.stringify(oldBotIds) !== JSON.stringify(normalized.botIds);
  const version = old ? old.version + (changed ? 1 : 0) : 1;
  if (!old) master.prepare('INSERT INTO bot_teams(id,name,version,created_at,updated_at,archived_at) VALUES(?,?,?,?,?,NULL)').run(id, normalized.name, version, now, now);
  else if (changed) master.prepare('UPDATE bot_teams SET name=?,version=?,updated_at=? WHERE id=?').run(normalized.name, version, now, id);
  if (changed) {
    master.prepare('DELETE FROM bot_team_members WHERE team_id=?').run(id);
    const addMember = master.prepare('INSERT INTO bot_team_members(team_id,bot_id,position) VALUES(?,?,?)');
    normalized.botIds.forEach((botId, position) => addMember.run(id, botId, position));
    saveRevision('team', id, version, old ? 'updated' : 'created', teamSnapshot({ id, name: normalized.name, botIds: normalized.botIds }), now, changedBy);
  }
  return { id, name: normalized.name, botIds: normalized.botIds, version, createdAt: old ? old.created_at : now, updatedAt: changed ? now : old.updated_at };
});
function saveTeam(input, options) {
  const saved = writeTeam(input, options);
  // Return the database's authoritative, joined representation—not merely
  // the submitted payload. This makes a failed/partial member write visible
  // immediately instead of leaving a named but empty team in the UI.
  const persisted = listTeams().find(team => team.id === saved.id);
  if (!persisted || persisted.botIds.length !== saved.botIds.length || persisted.botIds.some((id, index) => id !== saved.botIds[index])) {
    throw new Error('Team members were not saved. Please try again.');
  }
  return persisted;
}
const archiveTeam = master.transaction((id, options = {}) => {
  const team = master.prepare('SELECT * FROM bot_teams WHERE id=? AND archived_at IS NULL').get(id);
  if (!team) return false;
  const now = Date.now(); const version = team.version + 1;
  const botIds = master.prepare('SELECT bot_id FROM bot_team_members WHERE team_id=? ORDER BY position').all(id).map(row => row.bot_id);
  master.prepare('UPDATE bot_teams SET archived_at=?,updated_at=?,version=? WHERE id=?').run(now, now, version, id);
  if (JSON.parse(master.prepare("SELECT value FROM app_meta WHERE key='active_team'").get()?.value || 'null') === id) master.prepare("DELETE FROM app_meta WHERE key='active_team'").run();
  saveRevision('team', id, version, 'archived', teamSnapshot({ id, name: team.name, botIds }), now, String(options.changedBy || 'local-user').slice(0, 100));
  return true;
});
function selectTeam(id) {
  if (id !== null && id !== undefined && !master.prepare('SELECT 1 FROM bot_teams WHERE id=? AND archived_at IS NULL').get(id)) throw new Error('Bot team not found');
  master.prepare("INSERT INTO app_meta(key,value) VALUES('active_team',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(id || null));
  return id || null;
}

const persistMasterState = master.transaction((state, options = {}) => {
  const now = Date.now();
  const changedBy = String(options.changedBy || 'local-user').slice(0, 100);
  const botIds = new Set(state.bots.map(bot => bot.id));
  const routineIds = new Set();
  const savedRoutines = [];

  const upsertBot = master.prepare(`INSERT INTO bots(id,name,role,color,position,gender_presentation,conversation_style,avatar_shape,is_director,office_name,office_description,personality_traits,interaction_notes,growth_summary,version,created_at,updated_at,archived_at)
    VALUES(@id,@name,@role,@color,@position,@gender,@style,@shape,@isDirector,@officeName,@officeDescription,@personalityTraits,@interactionNotes,@growthSummary,1,@now,@now,NULL)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name,role=excluded.role,color=excluded.color,position=excluded.position,
      gender_presentation=excluded.gender_presentation,conversation_style=excluded.conversation_style,avatar_shape=excluded.avatar_shape,is_director=excluded.is_director,office_name=excluded.office_name,office_description=excluded.office_description,personality_traits=excluded.personality_traits,interaction_notes=excluded.interaction_notes,growth_summary=excluded.growth_summary,
      version=CASE WHEN bots.name!=excluded.name OR bots.role!=excluded.role OR bots.color!=excluded.color OR bots.position!=excluded.position
        OR bots.gender_presentation!=excluded.gender_presentation OR bots.conversation_style!=excluded.conversation_style OR bots.avatar_shape!=excluded.avatar_shape OR bots.is_director!=excluded.is_director OR bots.office_name!=excluded.office_name OR bots.office_description!=excluded.office_description OR bots.personality_traits!=excluded.personality_traits OR bots.interaction_notes!=excluded.interaction_notes OR bots.growth_summary!=excluded.growth_summary OR bots.archived_at IS NOT NULL
        THEN bots.version+1 ELSE bots.version END,
      updated_at=CASE WHEN bots.name!=excluded.name OR bots.role!=excluded.role OR bots.color!=excluded.color OR bots.position!=excluded.position
        OR bots.gender_presentation!=excluded.gender_presentation OR bots.conversation_style!=excluded.conversation_style OR bots.avatar_shape!=excluded.avatar_shape OR bots.is_director!=excluded.is_director OR bots.office_name!=excluded.office_name OR bots.office_description!=excluded.office_description OR bots.personality_traits!=excluded.personality_traits OR bots.interaction_notes!=excluded.interaction_notes OR bots.growth_summary!=excluded.growth_summary OR bots.archived_at IS NOT NULL
        THEN excluded.updated_at ELSE bots.updated_at END,
      archived_at=NULL`);
  const getBot = master.prepare('SELECT * FROM bots WHERE id=?');
  state.bots.forEach((bot, position) => {
    const previous = getBot.get(bot.id);
    const normalized = {
      id: bot.id, name: bot.name, role: String(bot.role || ''), color: String(bot.color || ''), position,
      genderPresentation: ['female', 'neutral', 'male'].includes(bot.genderPresentation) ? bot.genderPresentation : 'female',
      conversationStyle: ['playful', 'warm', 'professional'].includes(bot.conversationStyle) ? bot.conversationStyle : 'playful',
      avatarShape: ['blob', 'circle', 'squircle', 'square', 'diamond', 'triangle', 'capsule', 'flower', 'clover', 'hexagon', 'star', 'cross'].includes(bot.avatarShape) ? bot.avatarShape : 'blob',
      isDirector: bot.isDirector === true,
      officeName: String(bot.officeName || '').trim().slice(0, 80),
      officeDescription: String(bot.officeDescription || '').trim().slice(0, 500),
      personalityTraits: normalizeTraits(bot.personalityTraits),
      interactionNotes: String(bot.interactionNotes || '').trim().slice(0, 800),
      growthSummary: String(bot.growthSummary || '').trim().slice(0, 1200)
    };
    const wasArchived = previous && previous.archived_at !== null;
    const oldSnapshot = previous && botSnapshot({ ...previous, genderPresentation: previous.gender_presentation, conversationStyle: previous.conversation_style, avatarShape: previous.avatar_shape, isDirector: !!previous.is_director, officeName: previous.office_name, officeDescription: previous.office_description, personalityTraits: JSON.parse(previous.personality_traits || '[]'), interactionNotes: previous.interaction_notes, growthSummary: previous.growth_summary });
    upsertBot.run({ ...normalized, personalityTraits: JSON.stringify(normalized.personalityTraits), role: normalized.role, gender: normalized.genderPresentation, style: normalized.conversationStyle, shape: normalized.avatarShape, isDirector: normalized.isDirector ? 1 : 0, now });
    const current = getBot.get(bot.id);
    const snapshot = botSnapshot(normalized);
    if (!previous || wasArchived || JSON.stringify(oldSnapshot) !== JSON.stringify(snapshot)) {
      saveRevision('bot', bot.id, current.version, !previous ? 'created' : wasArchived ? 'restored' : 'updated', snapshot, now, changedBy);
    }
  });

  const activeBots = master.prepare('SELECT * FROM bots WHERE archived_at IS NULL').all();
  for (const previous of activeBots) {
    if (botIds.has(previous.id)) continue;
    const version = previous.version + 1;
    const snapshot = botSnapshot({ ...previous, genderPresentation: previous.gender_presentation, conversationStyle: previous.conversation_style, avatarShape: previous.avatar_shape, isDirector: !!previous.is_director, officeName: previous.office_name, officeDescription: previous.office_description, personalityTraits: JSON.parse(previous.personality_traits || '[]'), interactionNotes: previous.interaction_notes, growthSummary: previous.growth_summary });
    master.prepare('UPDATE bots SET archived_at=?,updated_at=?,version=? WHERE id=?').run(now, now, version, previous.id);
    saveRevision('bot', previous.id, version, 'archived', snapshot, now, changedBy);
  }

  const upsertRoutine = master.prepare(`INSERT INTO routine_definitions(id,name,freq,bot_id,task,run_time,timezone,weekday,anchor_date,enabled,version,created_at,updated_at,deleted_at)
    VALUES(@id,@name,@freq,@botId,@task,@time,@timezone,@weekday,@anchorDate,@enabled,1,@now,@now,NULL)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name,freq=excluded.freq,bot_id=excluded.bot_id,task=excluded.task,
      run_time=excluded.run_time,timezone=excluded.timezone,weekday=excluded.weekday,anchor_date=excluded.anchor_date,
      enabled=excluded.enabled,
      version=CASE WHEN routine_definitions.name!=excluded.name OR routine_definitions.freq!=excluded.freq OR routine_definitions.bot_id!=excluded.bot_id
        OR routine_definitions.task!=excluded.task OR routine_definitions.run_time!=excluded.run_time OR routine_definitions.timezone!=excluded.timezone
        OR routine_definitions.weekday!=excluded.weekday OR routine_definitions.anchor_date!=excluded.anchor_date
        OR routine_definitions.enabled!=excluded.enabled OR routine_definitions.deleted_at IS NOT NULL
        THEN routine_definitions.version+1 ELSE routine_definitions.version END,
      updated_at=CASE WHEN routine_definitions.name!=excluded.name OR routine_definitions.freq!=excluded.freq OR routine_definitions.bot_id!=excluded.bot_id
        OR routine_definitions.task!=excluded.task OR routine_definitions.run_time!=excluded.run_time OR routine_definitions.timezone!=excluded.timezone
        OR routine_definitions.weekday!=excluded.weekday OR routine_definitions.anchor_date!=excluded.anchor_date
        OR routine_definitions.enabled!=excluded.enabled OR routine_definitions.deleted_at IS NOT NULL
        THEN excluded.updated_at ELSE routine_definitions.updated_at END,deleted_at=NULL`);
  const getRoutine = master.prepare('SELECT * FROM routine_definitions WHERE id=?');
  for (const r of (Array.isArray(state.routines) ? state.routines : [])) {
    if (!r || typeof r.id !== 'string' || typeof r.name !== 'string') continue;
    if (r.botId && !botIds.has(r.botId)) throw new Error('Routine ' + r.id + ' is assigned to an unknown Bot');
    if (r.freq && !['Once', 'Daily', 'Every week', 'Every 2 weeks'].includes(r.freq)) throw new Error('Routine ' + r.id + ' has an unsupported schedule');
    const normalized = {
      id: r.id, name: r.name.slice(0, 200), freq: String(r.freq || 'Daily'), botId: r.botId || null,
      task: String(r.task || r.name).slice(0, 4000), time: /^\d{2}:\d{2}$/.test(r.time) ? r.time : '09:00',
      timezone: String(r.timezone || 'Asia/Shanghai').slice(0, 100), weekday: Number.isInteger(r.weekday) ? r.weekday : 1,
      anchorDate: String(r.anchorDate || new Date().toISOString().slice(0, 10)), enabled: r.enabled === true
    };
    const previous = getRoutine.get(normalized.id);
    const oldSnapshot = previous && routineSnapshot({ ...previous, botId: previous.bot_id, time: previous.run_time, anchorDate: previous.anchor_date });
    const snapshot = routineSnapshot(normalized);
    upsertRoutine.run({ ...normalized, botId: normalized.botId, time: normalized.time, anchorDate: normalized.anchorDate, enabled: normalized.enabled ? 1 : 0, now });
    const current = getRoutine.get(normalized.id);
    const changed = !previous || previous.deleted_at !== null || JSON.stringify(oldSnapshot) !== JSON.stringify(snapshot);
    if (changed) saveRevision('routine', normalized.id, current.version, !previous ? 'created' : previous.deleted_at !== null ? 'restored' : 'updated', snapshot, now, changedBy);
    routineIds.add(normalized.id);
    savedRoutines.push({ ...normalized, version: current.version, changed, nextRunAt: r.nextRunAt, lastRunAt: r.lastRunAt });
  }

  for (const previous of master.prepare('SELECT * FROM routine_definitions WHERE deleted_at IS NULL').all()) {
    if (routineIds.has(previous.id)) continue;
    const version = previous.version + 1;
    const snapshot = routineSnapshot({ ...previous, botId: previous.bot_id, time: previous.run_time, anchorDate: previous.anchor_date });
    master.prepare('UPDATE routine_definitions SET deleted_at=?,updated_at=?,version=? WHERE id=?').run(now, now, version, previous.id);
    saveRevision('routine', previous.id, version, 'deleted', snapshot, now, changedBy);
  }

  const settings = { ...(state.settings || {}) };
  delete settings.apiKey;
  const putMeta = master.prepare('INSERT INTO app_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  for (const [key, value] of Object.entries({ initialized: true, active: state.active || null, settings, onboarded: !!state.onboarded })) {
    putMeta.run(key, JSON.stringify(value));
  }
  return savedRoutines;
});

const persistRuntimeMessages = runtime.transaction(bots => {
  const clear = runtime.prepare('DELETE FROM messages WHERE bot_id=?');
  const add = runtime.prepare('INSERT INTO messages(bot_id,position,data) VALUES(?,?,?)');
  for (const bot of bots) {
    clear.run(bot.id);
    bot.messages.forEach((message, position) => add.run(bot.id, position, JSON.stringify(message)));
  }
});

const syncRoutineRuntime = runtime.transaction(routines => {
  const getRuntime = runtime.prepare('SELECT * FROM routine_runtime WHERE routine_id=?');
  const putRuntime = runtime.prepare(`INSERT INTO routine_runtime(routine_id,definition_version,next_run_at,last_run_at,last_status,last_error,last_result)
    VALUES(@id,@version,@nextRunAt,@lastRunAt,NULL,NULL,NULL)
    ON CONFLICT(routine_id) DO UPDATE SET definition_version=excluded.definition_version,
      next_run_at=CASE WHEN routine_runtime.definition_version!=excluded.definition_version THEN NULL ELSE routine_runtime.next_run_at END,
      last_run_at=CASE WHEN routine_runtime.definition_version!=excluded.definition_version THEN NULL ELSE routine_runtime.last_run_at END,
      last_status=CASE WHEN routine_runtime.definition_version!=excluded.definition_version THEN NULL ELSE routine_runtime.last_status END,
      last_error=CASE WHEN routine_runtime.definition_version!=excluded.definition_version THEN NULL ELSE routine_runtime.last_error END,
      last_result=CASE WHEN routine_runtime.definition_version!=excluded.definition_version THEN NULL ELSE routine_runtime.last_result END`);
  for (const routine of routines) {
    const current = getRuntime.get(routine.id);
    putRuntime.run({ id: routine.id, version: routine.version, nextRunAt: current ? current.next_run_at : (routine.nextRunAt || null), lastRunAt: current ? current.last_run_at : (routine.lastRunAt || null) });
  }
});

function readState() {
  const initialized = master.prepare("SELECT value FROM app_meta WHERE key='initialized'").get();
  if (!initialized) return { initialized: false, state: null };
  const presenceByBot = new Map(runtime.prepare('SELECT bot_id AS botId,mood,affinity,note,updated_at AS updatedAt FROM bot_presence').all().map(row => [row.botId, row]));
  const bots = master.prepare('SELECT id,name,role,color,gender_presentation AS genderPresentation,conversation_style AS conversationStyle,avatar_shape AS avatarShape,is_director AS isDirector,office_name AS officeName,office_description AS officeDescription,personality_traits AS personalityTraitsJson,interaction_notes AS interactionNotes,growth_summary AS growthSummary,version FROM bots WHERE archived_at IS NULL ORDER BY position').all().map(bot => ({
    ...bot, personalityTraits: normalizeTraits(JSON.parse(bot.personalityTraitsJson || '[]')), presence: presenceByBot.get(bot.id) || { mood: 'calm', affinity: 0, note: '', updatedAt: null },
    isDirector: !!bot.isDirector,
    messages: runtime.prepare('SELECT data FROM messages WHERE bot_id=? ORDER BY position').all(bot.id).map(row => JSON.parse(row.data))
  }));
  const routines = runtime.prepare(`SELECT d.id,d.name,d.freq,d.bot_id AS botId,d.task,d.run_time AS time,d.timezone,d.weekday,d.anchor_date AS anchorDate,d.enabled,d.version,
      r.next_run_at AS nextRunAt,r.last_run_at AS lastRunAt,r.last_status AS lastStatus,r.last_error AS lastError
    FROM masterdb.routine_definitions d LEFT JOIN routine_runtime r ON r.routine_id=d.id WHERE d.deleted_at IS NULL ORDER BY d.rowid`).all()
    .map(routine => ({ ...routine, enabled: !!routine.enabled }));
  const config = Object.fromEntries(master.prepare('SELECT key,value FROM app_meta WHERE key!=?').all('initialized').map(row => [row.key, JSON.parse(row.value)]));
  return { initialized: true, state: { bots, routines, teams: listTeams(), activeTeam: config.active_team || null, active: config.active || null, settings: config.settings || {}, onboarded: !!config.onboarded } };
}

function replaceState(state, options = {}) {
  if (!state || !Array.isArray(state.bots) || state.bots.length > 100) throw new Error('Invalid state payload');
  const botIds = new Set();
  for (const bot of state.bots) {
    if (!bot || typeof bot.id !== 'string' || bot.id.length > 100 || botIds.has(bot.id) || typeof bot.name !== 'string' || bot.name.length > 100 || !Array.isArray(bot.messages) || bot.messages.length > 20000) throw new Error('Invalid Bot data');
    botIds.add(bot.id);
  }
  let nextState = state;
  if (pendingChatRoutineIds.size) {
    const current = readState().state;
    const routines = Array.isArray(state.routines) ? state.routines.slice() : [];
    let merged = false;
    for (const id of pendingChatRoutineIds) {
      if (routines.some(routine => routine.id === id)) {
        pendingChatRoutineIds.delete(id); // the client has observed the server-created task
        continue;
      }
      const routine = current && current.routines.find(item => item.id === id);
      if (!routine || !state.bots.some(bot => bot.id === routine.botId)) {
        pendingChatRoutineIds.delete(id);
        continue;
      }
      routines.push(routine);
      merged = true;
    }
    if (merged) nextState = { ...state, routines };
  }
  const totalBytes = Buffer.byteLength(JSON.stringify(nextState));
  if (totalBytes > 10 * 1024 * 1024) throw new Error('State exceeds 10 MB limit');
  const savedRoutines = persistMasterState(nextState, options);
  persistRuntimeMessages(nextState.bots);
  syncRoutineRuntime(savedRoutines);
}

function createScheduledRoutine(routine, options = {}) {
  const current = readState();
  if (!current.initialized || !current.state) throw new Error('Bot state has not been initialized');
  if (!routine || typeof routine.id !== 'string' || typeof routine.botId !== 'string') throw new Error('Invalid scheduled task');
  if (!current.state.bots.some(bot => bot.id === routine.botId)) throw new Error('Assigned Bot no longer exists');
  if (current.state.routines.some(item => item.id === routine.id)) throw new Error('Scheduled task already exists');
  const savedRoutines = persistMasterState({ ...current.state, routines: [...current.state.routines, routine] }, options);
  syncRoutineRuntime(savedRoutines);
  pendingChatRoutineIds.add(routine.id);
  return readState().state.routines.find(item => item.id === routine.id);
}

const memoryUpsert = runtime.prepare(`INSERT INTO memories(id,content,tags,created_at,updated_at) VALUES(@id,@content,@tags,@now,@now)
  ON CONFLICT(id) DO UPDATE SET content=excluded.content,tags=excluded.tags,updated_at=excluded.updated_at`);
const listMemories = runtime.prepare('SELECT id,content,tags,created_at AS createdAt,updated_at AS updatedAt FROM memories ORDER BY updated_at DESC');
const deleteMemoryStmt = runtime.prepare('DELETE FROM memories WHERE id=?');
// Cross-file reads use SQLite ATTACH; all writes remain transactions local to one file.
runtime.exec(`ATTACH DATABASE '${masterPath.replace(/'/g, "''")}' AS masterdb`);
const botMemoryListStmt = runtime.prepare(`SELECT m.id,m.bot_id AS botId,b.name AS botName,m.category,m.content,m.source,
  m.created_at AS createdAt,m.updated_at AS updatedAt FROM bot_memories m
  LEFT JOIN masterdb.bots b ON b.id=m.bot_id WHERE (? IS NULL OR m.bot_id=?) ORDER BY m.updated_at DESC`);
const botMemoryByIdStmt = runtime.prepare('SELECT * FROM bot_memories WHERE id=?');
const botMemoryDeleteStmt = runtime.prepare('DELETE FROM bot_memories WHERE id=?');
const dueRoutinesStmt = runtime.prepare(`SELECT d.id,d.name,d.freq,d.bot_id,d.task,d.run_time AS time,d.timezone,d.weekday,d.anchor_date AS anchorDate,d.enabled,d.version,
    r.next_run_at,r.last_run_at,b.name AS bot_name,b.role AS bot_role,b.gender_presentation AS bot_gender,b.conversation_style AS bot_style
  FROM masterdb.routine_definitions d JOIN routine_runtime r ON r.routine_id=d.id
  JOIN masterdb.bots b ON b.id=d.bot_id AND b.archived_at IS NULL
  WHERE d.deleted_at IS NULL AND d.enabled=1 AND r.definition_version=d.version AND r.next_run_at IS NOT NULL AND r.next_run_at<=?
  ORDER BY r.next_run_at LIMIT 10`);
const unscheduledRoutinesStmt = runtime.prepare(`SELECT d.id,d.name,d.freq,d.bot_id,d.task,d.run_time AS time,d.timezone,d.weekday,d.anchor_date AS anchorDate,d.enabled,d.version,
    r.next_run_at,r.last_run_at FROM masterdb.routine_definitions d JOIN routine_runtime r ON r.routine_id=d.id
  WHERE d.deleted_at IS NULL AND d.enabled=1 AND r.definition_version=d.version AND r.next_run_at IS NULL
    AND (d.freq!='Once' OR r.last_run_at IS NULL) ORDER BY d.rowid`);
const routineById = runtime.prepare(`SELECT d.*,r.next_run_at,r.last_run_at,r.definition_version,b.name AS bot_name,b.role AS bot_role,
    b.gender_presentation AS bot_gender,b.conversation_style AS bot_style
  FROM masterdb.routine_definitions d LEFT JOIN routine_runtime r ON r.routine_id=d.id
  LEFT JOIN masterdb.bots b ON b.id=d.bot_id WHERE d.id=? AND d.deleted_at IS NULL`);
const setRoutineNextStmt = runtime.prepare(`INSERT INTO routine_runtime(routine_id,definition_version,next_run_at) VALUES(?,?,?)
  ON CONFLICT(routine_id) DO UPDATE SET next_run_at=excluded.next_run_at WHERE routine_runtime.definition_version=excluded.definition_version`);
const taskListStmt = runtime.prepare(`SELECT d.id,d.name,d.task,d.freq,d.run_time AS time,d.timezone,d.weekday,d.anchor_date AS anchorDate,d.enabled,d.version,
    r.next_run_at AS nextRunAt,r.last_run_at AS lastRunAt,r.last_status AS lastStatus,r.last_result AS lastResult,r.last_error AS lastError
  FROM masterdb.routine_definitions d LEFT JOIN routine_runtime r ON r.routine_id=d.id
  WHERE d.bot_id=? AND d.deleted_at IS NULL ORDER BY d.enabled DESC,r.next_run_at,d.rowid`);
const routineUpdatesStmt = runtime.prepare(`SELECT id,routine_id AS routineId,finished_at AS finishedAt,routine_name AS routineName,bot_id AS botId,
    '[Scheduled routine: ' || routine_name || ']' || char(10) || task AS task,result
  FROM routine_runs WHERE status='completed' AND finished_at>? ORDER BY finished_at LIMIT 50`);
const routineRunsStmt = runtime.prepare('SELECT id,routine_id AS routineId,scheduled_at AS scheduledAt,started_at AS startedAt,finished_at AS finishedAt,status,result,error FROM routine_runs WHERE routine_id=? ORDER BY id DESC LIMIT 20');
const listRoutinesStmt = runtime.prepare(`SELECT d.id,d.name,d.freq,d.bot_id AS botId,d.task,d.run_time AS time,d.timezone,d.weekday,d.anchor_date AS anchorDate,d.enabled,d.version,
  r.next_run_at AS nextRunAt,r.last_run_at AS lastRunAt,r.last_status AS lastStatus,r.last_error AS lastError
  FROM masterdb.routine_definitions d LEFT JOIN routine_runtime r ON r.routine_id=d.id WHERE d.deleted_at IS NULL ORDER BY d.rowid`);

const claimRoutineRunTxn = runtime.transaction((routine, now, nextAt) => {
  const current = routineById.get(routine.id);
  if (!current || !current.enabled || current.version !== routine.version || !current.next_run_at || current.next_run_at > now) return null;
  const changed = runtime.prepare(`UPDATE routine_runtime SET next_run_at=?,last_run_at=? WHERE routine_id=? AND definition_version=? AND next_run_at<=?`)
    .run(nextAt, now, routine.id, routine.version, now).changes;
  if (!changed) return null;
  return runtime.prepare(`INSERT INTO routine_runs(routine_id,definition_version,scheduled_at,started_at,status,result,error,task,routine_name,bot_id)
    VALUES(?,?,?,?,?,?,NULL,?,?,?)`).run(routine.id, routine.version, current.next_run_at, now, 'running', null, routine.task, routine.name, routine.bot_id).lastInsertRowid;
});
const finishRoutineRunTxn = runtime.transaction((id, status, result, error) => {
  const run = runtime.prepare('SELECT routine_id FROM routine_runs WHERE id=?').get(id);
  if (!run) return;
  const finishedAt = Date.now();
  runtime.prepare('UPDATE routine_runs SET finished_at=?,status=?,result=?,error=? WHERE id=?').run(finishedAt, status, result || null, error || null, id);
  runtime.prepare('UPDATE routine_runtime SET last_status=?,last_result=?,last_error=? WHERE routine_id=?')
    .run(status, result || null, error || null, run.routine_id);
});
const recoverInterruptedRunsTxn = runtime.transaction(now => {
  const interrupted = runtime.prepare("SELECT DISTINCT routine_id FROM routine_runs WHERE status='running'").all();
  runtime.prepare("UPDATE routine_runs SET status='failed',finished_at=?,error='Server restarted while this run was in progress.' WHERE status='running'").run(now);
  for (const item of interrupted) {
    const routine = routineById.get(item.routine_id);
    if (routine) {
      runtime.prepare("UPDATE routine_runtime SET last_status='failed',last_error='Server restarted while this run was in progress.',next_run_at=CASE WHEN ? THEN ? ELSE next_run_at END WHERE routine_id=? AND definition_version=?")
        .run(routine.enabled, now, item.routine_id, routine.version);
    }
  }
  return interrupted.length;
});
const appendScheduledMessagesTxn = runtime.transaction((botId, task, result, now, runId) => {
  const position = runtime.prepare('SELECT COALESCE(MAX(position),-1)+1 AS n FROM messages WHERE bot_id=?').get(botId).n;
  const insert = runtime.prepare('INSERT INTO messages(bot_id,position,data) VALUES(?,?,?)');
  insert.run(botId, position, JSON.stringify({ role: 'user', content: task, time: now, routineRunId: runId }));
  insert.run(botId, position + 1, JSON.stringify({ role: 'assistant', content: result, time: now + 1, routineRunId: runId }));
});

// A browser tab may disappear while a model request is still running. Keep the
// completed turn in the runtime database so the next page can recover it.
const appendDetachedChatTxn = runtime.transaction((botId, userContent, assistantContent, now) => {
  if (!master.prepare('SELECT 1 FROM bots WHERE id=? AND archived_at IS NULL').get(botId)) return false;
  const rows = runtime.prepare('SELECT position,data FROM messages WHERE bot_id=? ORDER BY position DESC LIMIT 2').all(botId);
  const parsed = rows.map(row => ({ position: row.position, data: JSON.parse(row.data) })).reverse();
  const same = (message, role, content) => message && message.role === role && String(message.content || '') === String(content || '');
  let next = runtime.prepare('SELECT COALESCE(MAX(position),-1)+1 AS n FROM messages WHERE bot_id=?').get(botId).n;
  const insert = runtime.prepare('INSERT INTO messages(bot_id,position,data) VALUES(?,?,?)');
  const placeholder = parsed[parsed.length - 1]?.data;
  if (assistantContent && placeholder?.role === 'assistant' && !String(placeholder.content || '').trim()) {
    runtime.prepare('UPDATE messages SET data=? WHERE bot_id=? AND position=?').run(JSON.stringify({ role: 'assistant', content: assistantContent, time: now + 1, detached: true }), botId, parsed[parsed.length - 1].position);
    return true;
  }
  if (!same(parsed[parsed.length - 2]?.data, 'user', userContent) && !same(parsed[parsed.length - 1]?.data, 'user', userContent)) {
    insert.run(botId, next++, JSON.stringify({ role: 'user', content: userContent, time: now }));
  }
  if (assistantContent && !same(parsed[parsed.length - 1]?.data, 'assistant', assistantContent)) {
    insert.run(botId, next, JSON.stringify({ role: 'assistant', content: assistantContent, time: now + 1, detached: true }));
  }
  return true;
});

function tokenize(text) {
  const normalized = String(text || '').toLowerCase();
  const tokens = normalized.match(/[a-z0-9_]{2,}/g) || [];
  const cjk = normalized.match(/[\u3400-\u9fff]+/g) || [];
  cjk.forEach(run => { for (let i = 0; i < run.length; i++) { tokens.push(run[i]); if (i + 1 < run.length) tokens.push(run.slice(i, i + 2)); } });
  return tokens;
}
function searchMemories(query, limit = 6) {
  const queryTokens = new Set(tokenize(query));
  if (!queryTokens.size) return [];
  return listMemories.all().map(row => {
    const tags = JSON.parse(row.tags || '[]');
    const tokens = new Set([...tokenize(row.content), ...tags.flatMap(tokenize)]);
    let score = 0; queryTokens.forEach(token => { if (tokens.has(token)) score++; });
    return { ...row, tags, score };
  }).filter(row => row.score > 0).sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt).slice(0, limit);
}
function normalizeMemory(memory) {
  if (!memory || typeof memory.content !== 'string' || !memory.content.trim() || memory.content.length > 2000) throw new Error('Memory must be 1–2,000 characters');
  if (/(password|passcode|api.?key|secret|token|credit.?card|\bssn\b|密码|口令|密钥|信用卡|身份证号)/i.test(memory.content)) throw new Error('Secrets and highly sensitive details cannot be saved to long-term memory');
  const tags = Array.isArray(memory.tags) ? memory.tags.filter(t => typeof t === 'string').map(t => t.trim().slice(0, 40)).filter(Boolean).slice(0, 10) : [];
  const now = Date.now();
  const id = typeof memory.id === 'string' && memory.id.length < 100 ? memory.id : 'mem_' + now.toString(36) + Math.random().toString(36).slice(2, 8);
  memoryUpsert.run({ id, content: memory.content.trim(), tags: JSON.stringify(tags), now });
  return { id, content: memory.content.trim(), tags, createdAt: now, updatedAt: now };
}

const BOT_MEMORY_CATEGORIES = ['work-history', 'voice', 'rapport', 'context'];
const BOT_MEMORY_SENSITIVE = /(password|passcode|api.?key|secret|token|credit.?card|\bssn\b|密码|口令|密钥|信用卡|身份证号)/i;
const MEMORY_RECALL_REQUEST = /(?:还记得|记得我|之前.*(?:说|聊|讲|提)|我们.*(?:之前|聊过)|回忆|remember|recall|what did (?:i|we) say)/i;
const botMemoryDuplicateStmt = runtime.prepare('SELECT id,created_at FROM bot_memories WHERE bot_id=? AND lower(trim(content))=lower(trim(?)) LIMIT 1');
const botMemoryInsertStmt = runtime.prepare(`INSERT INTO bot_memories(id,bot_id,category,content,source,created_at,updated_at)
  VALUES(@id,@botId,@category,@content,@source,@now,@now)`);
const botMemoryUpdateStmt = runtime.prepare('UPDATE bot_memories SET category=?,content=?,source=?,updated_at=? WHERE id=?');
function normalizeBotMemory(memory, { source = 'manual' } = {}) {
  if (!memory || typeof memory.botId !== 'string' || !master.prepare('SELECT 1 FROM bots WHERE id=? AND archived_at IS NULL').get(memory.botId)) throw new Error('Choose an active Bot for this memory');
  if (typeof memory.content !== 'string' || !memory.content.trim() || memory.content.length > 1200) throw new Error('Bot memory must be 1–1,200 characters');
  if (BOT_MEMORY_SENSITIVE.test(memory.content)) throw new Error('Secrets and highly sensitive details cannot be saved to Bot memory');
  const category = BOT_MEMORY_CATEGORIES.includes(memory.category) ? memory.category : 'context';
  const now = Date.now();
  const content = memory.content.trim();
  const duplicate = botMemoryDuplicateStmt.get(memory.botId, content);
  if (duplicate) {
    botMemoryUpdateStmt.run(category, content, source, now, duplicate.id);
    return { id: duplicate.id, botId: memory.botId, category, content, source, createdAt: duplicate.created_at, updatedAt: now };
  }
  const id = typeof memory.id === 'string' && memory.id.length < 100 ? memory.id : 'botmem_' + now.toString(36) + Math.random().toString(36).slice(2, 8);
  botMemoryInsertStmt.run({ id, botId: memory.botId, category, content, source, now });
  return { id, botId: memory.botId, category, content, source, createdAt: now, updatedAt: now };
}
function updateBotMemory(id, changes) {
  const old = botMemoryByIdStmt.get(id);
  if (!old) return null;
  if (!changes || typeof changes.content !== 'string' || !changes.content.trim() || changes.content.length > 1200) throw new Error('Bot memory must be 1–1,200 characters');
  if (BOT_MEMORY_SENSITIVE.test(changes.content)) throw new Error('Secrets and highly sensitive details cannot be saved to Bot memory');
  const category = BOT_MEMORY_CATEGORIES.includes(changes.category) ? changes.category : old.category;
  const content = changes.content.trim();
  const duplicate = botMemoryDuplicateStmt.get(old.bot_id, content);
  if (duplicate && duplicate.id !== id) throw new Error('This Bot already has the same memory');
  const now = Date.now();
  botMemoryUpdateStmt.run(category, content, 'manual', now, id);
  return { id, botId: old.bot_id, category, content, source: 'manual', createdAt: old.created_at, updatedAt: now };
}
function searchBotMemories(botId, query, limit = 8) {
  const queryTokens = new Set(tokenize(query));
  const maximum = Math.max(1, Math.min(Number(limit) || 8, 30));
  const memories = botMemoryListStmt.all(botId, botId);
  const ranked = memories.map(row => {
    const tokens = new Set([...tokenize(row.content), ...tokenize(row.category.replace(/-/g, ' '))]);
    let score = 0;
    queryTokens.forEach(token => { if (tokens.has(token)) score++; });
    return { ...row, score };
  });
  // Rapport and voice are the Bot's durable relationship continuity.  They are
  // deliberately recalled even for a new topic, but remain strictly scoped to
  // this botId and never displace directly relevant work/context memories.
  const relevant = ranked.filter(row => row.score > 0)
    .sort((a, b) => b.score - a.score || b.updated_at - a.updated_at);
  const continuity = ranked.filter(row => row.category === 'rapport' || row.category === 'voice')
    .sort((a, b) => b.updated_at - a.updated_at);
  const recentContext = MEMORY_RECALL_REQUEST.test(String(query || ''))
    ? ranked.filter(row => row.category === 'work-history' || row.category === 'context').sort((a, b) => b.updated_at - a.updated_at)
    : [];
  const selected = [];
  for (const row of relevant) {
    if (selected.length >= maximum) break;
    selected.push(row);
  }
  // Preserve room for two relationship/style memories whenever possible.
  for (const row of continuity) {
    if (selected.length >= maximum || selected.some(item => item.id === row.id)) continue;
    selected.push(row);
    if (selected.filter(item => item.category === 'rapport' || item.category === 'voice').length >= Math.min(2, maximum)) break;
  }
  for (const row of recentContext) {
    if (selected.length >= maximum || selected.some(item => item.id === row.id)) continue;
    selected.push(row);
  }
  return selected.slice(0, maximum);
}

function tableExists(db, table) { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table); }
function importLegacyDatabase() {
  if (!legacyPath || !fs.existsSync(legacyPath) || master.prepare("SELECT 1 FROM app_meta WHERE key='initialized'").get()) return false;
  const legacy = new Database(legacyPath, { readonly: true, fileMustExist: true });
  try {
    if (!tableExists(legacy, 'bots') || !tableExists(legacy, 'app_meta')) return false;
    const meta = Object.fromEntries(legacy.prepare('SELECT key,value FROM app_meta').all().map(row => [row.key, row.value]));
    const oldBots = legacy.prepare('SELECT * FROM bots ORDER BY position').all();
    const messagesByBot = new Map();
    if (tableExists(legacy, 'messages')) {
      for (const row of legacy.prepare('SELECT bot_id,data FROM messages ORDER BY bot_id,position').all()) {
        if (!messagesByBot.has(row.bot_id)) messagesByBot.set(row.bot_id, []);
        messagesByBot.get(row.bot_id).push(JSON.parse(row.data));
      }
    }
    const routines = tableExists(legacy, 'routines') ? legacy.prepare('SELECT * FROM routines').all().map(r => ({
      id: r.id, name: r.name, freq: r.freq, botId: r.bot_id, task: r.task || r.name,
      time: r.run_time || '09:00', timezone: r.timezone || 'Asia/Shanghai', weekday: r.weekday ?? 1,
      anchorDate: r.anchor_date || new Date().toISOString().slice(0, 10), enabled: !!r.enabled,
      nextRunAt: r.next_run_at, lastRunAt: r.last_run_at
    })) : [];
    const oldSettings = meta.settings ? JSON.parse(meta.settings) : {};
    const state = {
      bots: oldBots.map(bot => ({ id: bot.id, name: bot.name, role: bot.role, color: bot.color,
        genderPresentation: bot.gender_presentation || 'female', conversationStyle: bot.conversation_style || 'playful',
        messages: messagesByBot.get(bot.id) || [] })),
      routines, active: meta.active ? JSON.parse(meta.active) : null,
      settings: Object.fromEntries(Object.entries(oldSettings).filter(([key]) => key !== 'apiKey')),
      onboarded: meta.onboarded ? JSON.parse(meta.onboarded) : false
    };
    replaceState(state, { changedBy: 'legacy-import' });

    if (tableExists(legacy, 'memories')) {
      const addMemory = runtime.prepare('INSERT OR IGNORE INTO memories(id,content,tags,created_at,updated_at) VALUES(?,?,?,?,?)');
      for (const item of legacy.prepare('SELECT id,content,tags,created_at,updated_at FROM memories').all()) addMemory.run(item.id, item.content, item.tags || '[]', item.created_at, item.updated_at);
    }
    if (tableExists(legacy, 'routine_runs')) {
      const columns = new Set(legacy.prepare('PRAGMA table_info(routine_runs)').all().map(column => column.name));
      const rows = legacy.prepare('SELECT * FROM routine_runs ORDER BY id').all();
      const addRun = runtime.prepare(`INSERT OR IGNORE INTO routine_runs(id,routine_id,definition_version,scheduled_at,started_at,finished_at,status,result,error,task,routine_name,bot_id)
        VALUES(@id,@routineId,1,@scheduledAt,@startedAt,@finishedAt,@status,@result,@error,@task,@routineName,@botId)`);
      for (const run of rows) addRun.run({ id: run.id, routineId: run.routine_id, scheduledAt: run.scheduled_at, startedAt: run.started_at,
        finishedAt: run.finished_at, status: run.status, result: run.result, error: run.error,
        task: columns.has('task') ? run.task || '' : '', routineName: columns.has('routine_name') ? run.routine_name || '' : '', botId: columns.has('bot_id') ? run.bot_id || '' : '' });
    }
    return true;
  } finally { legacy.close(); }
}

importLegacyDatabase();

const PRESENCE_MOODS = new Set(['calm', 'focused', 'happy', 'joyful', 'reluctant', 'sad', 'tired', 'excited']);
function updateBotPresence(botId, changes = {}) {
  const exists = master.prepare('SELECT 1 FROM bots WHERE id=? AND archived_at IS NULL').get(botId);
  if (!exists) throw new Error('Bot not found');
  const old = runtime.prepare('SELECT mood,affinity,note,updated_at AS updatedAt FROM bot_presence WHERE bot_id=?').get(botId) || { mood: 'calm', affinity: 0, note: '', updatedAt: null };
  const mood = PRESENCE_MOODS.has(changes.mood) ? changes.mood : old.mood;
  const affinity = Number.isInteger(changes.affinity) ? Math.max(0, Math.min(100, changes.affinity)) : old.affinity;
  const note = typeof changes.note === 'string' ? changes.note.trim().slice(0, 240) : old.note;
  const updatedAt = Date.now();
  runtime.prepare(`INSERT INTO bot_presence(bot_id,mood,affinity,note,updated_at) VALUES(?,?,?,?,?)
    ON CONFLICT(bot_id) DO UPDATE SET mood=excluded.mood,affinity=excluded.affinity,note=excluded.note,updated_at=excluded.updated_at`)
    .run(botId, mood, affinity, note, updatedAt);
  return { botId, mood, affinity, note, updatedAt };
}

// A Bot may update only its own virtual workspace profile through the chat
// tool.  This is master data, so it is versioned independently of runtime
// mood/presence and survives both Web and desktop clients.
function updateBotWorkspaceProfile(botId, changes = {}, { changedBy = 'bot-self-service' } = {}) {
  const old = master.prepare('SELECT * FROM bots WHERE id=? AND archived_at IS NULL').get(botId);
  if (!old) throw new Error('Bot not found');
  const role = typeof changes.role === 'string' ? changes.role.trim().slice(0, 2000) : old.role;
  const officeName = typeof changes.officeName === 'string' ? changes.officeName.trim().slice(0, 80) : old.office_name;
  const officeDescription = typeof changes.officeDescription === 'string' ? changes.officeDescription.trim().slice(0, 500) : old.office_description;
  const personalityTraits = changes.personalityTraits !== undefined ? normalizeTraits(changes.personalityTraits) : normalizeTraits(JSON.parse(old.personality_traits || '[]'));
  const interactionNotes = typeof changes.interactionNotes === 'string' ? changes.interactionNotes.trim().slice(0, 800) : old.interaction_notes;
  const growthSummary = typeof changes.growthSummary === 'string' ? changes.growthSummary.trim().slice(0, 1200) : old.growth_summary;
  const before = botSnapshot({ ...old, genderPresentation: old.gender_presentation, conversationStyle: old.conversation_style, avatarShape: old.avatar_shape, isDirector: !!old.is_director, officeName: old.office_name, officeDescription: old.office_description, personalityTraits: JSON.parse(old.personality_traits || '[]'), interactionNotes: old.interaction_notes, growthSummary: old.growth_summary });
  const after = { ...before, role, officeName, officeDescription, personalityTraits, interactionNotes, growthSummary };
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    const now = Date.now();
    const version = old.version + 1;
    master.prepare('UPDATE bots SET role=?,office_name=?,office_description=?,personality_traits=?,interaction_notes=?,growth_summary=?,version=?,updated_at=? WHERE id=?').run(role, officeName, officeDescription, JSON.stringify(personalityTraits), interactionNotes, growthSummary, version, now, botId);
    saveRevision('bot', botId, version, 'workspace-profile-updated', after, now, String(changedBy).slice(0, 100));
    return { botId, role, officeName, officeDescription, personalityTraits, interactionNotes, growthSummary, version, updatedAt: now };
  }
  return { botId, role, officeName, officeDescription, personalityTraits, interactionNotes, growthSummary, version: old.version, updatedAt: old.updated_at };
}

function listBotTasks(botId) {
  return runtime.prepare(`SELECT id,assigned_bot_id AS assignedBotId,assigned_by_bot_id AS assignedByBotId,title,instructions,status,result,
    created_at AS createdAt,updated_at AS updatedAt,completed_at AS completedAt FROM bot_tasks WHERE assigned_bot_id=? ORDER BY status='pending' DESC,updated_at DESC`).all(botId);
}
function createBotTask(input) {
  const assignedBotId = String(input?.assignedBotId || '');
  const assignedByBotId = String(input?.assignedByBotId || '');
  if (!master.prepare('SELECT 1 FROM bots WHERE id=? AND archived_at IS NULL').get(assignedBotId) || !master.prepare('SELECT 1 FROM bots WHERE id=? AND archived_at IS NULL').get(assignedByBotId)) throw new Error('Task Bot not found');
  if (assignedBotId === assignedByBotId) throw new Error('A Bot cannot assign a task to itself');
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 160) : '';
  const instructions = typeof input.instructions === 'string' ? input.instructions.trim().slice(0, 4000) : '';
  if (!title || !instructions) throw new Error('Task title and instructions are required');
  const now = Date.now(); const id = 'task_' + now.toString(36) + Math.random().toString(36).slice(2, 8);
  runtime.prepare("INSERT INTO bot_tasks(id,assigned_bot_id,assigned_by_bot_id,title,instructions,status,result,created_at,updated_at,completed_at) VALUES(?,?,?,?,?,'pending',NULL,?,?,NULL)")
    .run(id, assignedBotId, assignedByBotId, title, instructions, now, now);
  return listBotTasks(assignedBotId).find(task => task.id === id);
}
function updateBotTask(taskId, botId, changes = {}) {
  const task = runtime.prepare('SELECT * FROM bot_tasks WHERE id=? AND assigned_bot_id=?').get(taskId, botId);
  if (!task) throw new Error('Assigned task not found');
  const status = ['pending', 'in_progress', 'completed'].includes(changes.status) ? changes.status : task.status;
  const result = typeof changes.result === 'string' ? changes.result.trim().slice(0, 4000) : task.result;
  const now = Date.now();
  runtime.prepare('UPDATE bot_tasks SET status=?,result=?,updated_at=?,completed_at=? WHERE id=?').run(status, result || null, now, status === 'completed' ? now : null, taskId);
  return listBotTasks(botId).find(item => item.id === taskId);
}

const listRevisionsStmt = master.prepare(`SELECT revision_id AS revisionId,entity_type AS entityType,entity_id AS entityId,
  version,action,snapshot_json AS snapshot,changed_at AS changedAt,changed_by AS changedBy
  FROM master_revisions WHERE (? IS NULL OR entity_type=?) AND (? IS NULL OR entity_id=?) ORDER BY revision_id DESC LIMIT ?`);

function parseJson(value, fallback) { try { return JSON.parse(value); } catch { return fallback; } }
function ontologyRun(row) {
  if (!row) return null;
  return { id: row.id, status: row.status, phase: row.phase, progress: row.progress, detail: row.detail,
    events: parseJson(row.events, []), result: row.result ? parseJson(row.result, null) : null, error: row.error || null,
    createdAt: row.created_at, updatedAt: row.updated_at };
}
function createOntologyRun(id) {
  const now = Date.now();
  runtime.prepare("INSERT INTO ontology_sync_runs(id,status,phase,progress,detail,events,created_at,updated_at) VALUES(?,'queued','prepare',0,'等待开始','[]',?,?)").run(id, now, now);
  return getOntologyRun(id);
}
function getOntologyRun(id) { return ontologyRun(runtime.prepare('SELECT * FROM ontology_sync_runs WHERE id=?').get(id)); }
function listOntologyRuns(limit = 12) { return runtime.prepare('SELECT * FROM ontology_sync_runs ORDER BY updated_at DESC LIMIT ?').all(Math.max(1, Math.min(100, Number(limit) || 12))).map(ontologyRun); }
// 同步任务本身运行在 Node 进程内存中。服务重启后无法恢复该执行上下文，
// 因此必须把遗留的进行中状态终结，不能让界面永久显示“正在准备同步”。
function recoverInterruptedOntologyRuns() {
  const now = Date.now();
  return runtime.prepare("UPDATE ontology_sync_runs SET status='cancelled',phase='interrupted',detail='服务重启导致本次同步中断；原始记忆和此前已生成的本体内容均已保留，可重新发起同步。',error=NULL,updated_at=? WHERE status IN ('queued','running')")
    .run(now).changes;
}
function updateOntologyRun(id, changes = {}) {
  const old = getOntologyRun(id); if (!old) return null;
  const status = ['queued', 'running', 'completed', 'failed', 'cancelled'].includes(changes.status) ? changes.status : old.status;
  const phase = typeof changes.phase === 'string' ? changes.phase.slice(0, 40) : old.phase;
  const progress = Number.isFinite(changes.progress) ? Math.max(0, Math.min(100, Math.round(changes.progress))) : old.progress;
  const detail = typeof changes.detail === 'string' ? changes.detail.slice(0, 1000) : old.detail;
  const result = changes.result !== undefined ? JSON.stringify(changes.result) : (old.result ? JSON.stringify(old.result) : null);
  const error = changes.error !== undefined ? (changes.error ? String(changes.error).slice(0, 2000) : null) : old.error;
  runtime.prepare('UPDATE ontology_sync_runs SET status=?,phase=?,progress=?,detail=?,result=?,error=?,updated_at=? WHERE id=?')
    .run(status, phase, progress, detail, result, error, Date.now(), id);
  return getOntologyRun(id);
}
function appendOntologyEvent(id, event) {
  const old = getOntologyRun(id); if (!old) return null;
  const entry = { at: Date.now(), type: String(event?.type || 'status').slice(0, 40), botId: event?.botId ? String(event.botId).slice(0, 120) : null,
    title: String(event?.title || '').slice(0, 200), detail: String(event?.detail || '').slice(0, 1000), nodes: Array.isArray(event?.nodes) ? event.nodes.slice(0, 12) : [] };
  const events = [...old.events, entry].slice(-240);
  runtime.prepare('UPDATE ontology_sync_runs SET events=?,updated_at=? WHERE id=?').run(JSON.stringify(events), Date.now(), id);
  return entry;
}
function normalizeOntologyNodes(scope, botId, syncRunId, nodes) {
  const now = Date.now();
  const accepted = Array.isArray(nodes) ? nodes.slice(0, 60).map((node, index) => {
    const label = String(node?.label || '').trim().slice(0, 160);
    const content = String(node?.content || '').trim().slice(0, 2000);
    if (!label || !content) return null;
    const kind = String(node?.kind || 'knowledge').trim().slice(0, 60) || 'knowledge';
    const confidence = Number(node?.confidence);
    const relations = Array.isArray(node?.relations) ? node.relations.slice(0, 15).map(item => ({ label: String(item?.label || item || '').slice(0, 120), type: String(item?.type || 'related').slice(0, 60) })).filter(item => item.label) : [];
    return { id: 'onto_' + now.toString(36) + '_' + index + '_' + Math.random().toString(36).slice(2, 7), scope, botId: botId || null, syncRunId,
      kind, label, content, confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : null,
      sourceSummary: String(node?.source_summary || node?.sourceSummary || '').slice(0, 700), relations: JSON.stringify(relations), now };
  }).filter(Boolean) : [];
  const replace = runtime.transaction(() => {
    if (scope === 'collective') runtime.prepare("DELETE FROM ontology_memories WHERE scope='collective'").run();
    else runtime.prepare("DELETE FROM ontology_memories WHERE scope='bot' AND bot_id=?").run(botId);
    const insert = runtime.prepare('INSERT INTO ontology_memories(id,scope,bot_id,sync_run_id,kind,label,content,confidence,source_summary,relations,created_at,updated_at) VALUES(@id,@scope,@botId,@syncRunId,@kind,@label,@content,@confidence,@sourceSummary,@relations,@now,@now)');
    accepted.forEach(item => insert.run(item));
  });
  replace();
  return accepted.length;
}
function listOntologyMemories({ scope = null, botId = null } = {}) {
  return runtime.prepare(`SELECT id,scope,bot_id AS botId,sync_run_id AS syncRunId,kind,label,content,confidence,source_summary AS sourceSummary,relations,created_at AS createdAt,updated_at AS updatedAt
    FROM ontology_memories WHERE (? IS NULL OR scope=?) AND (? IS NULL OR bot_id=?) ORDER BY updated_at DESC,label`).all(scope, scope, botId, botId)
    .map(row => ({ ...row, relations: parseJson(row.relations, []) }));
}

const skillSelect = `SELECT id,name,description,instructions,checklist,tags,scope,bot_ids AS botIds,status,source_type AS sourceType,
  source_ref AS sourceRef,source_summary AS sourceSummary,version,usage_count AS usageCount,created_at AS createdAt,updated_at AS updatedAt,is_system AS isSystem
  FROM skills WHERE deleted_at IS NULL`;
function skillObject(row) {
  if (!row) return null;
  return { ...row, checklist: parseJson(row.checklist, []), tags: parseJson(row.tags, []), botIds: parseJson(row.botIds, []) };
}
function validateSkill(input) {
  if (!input || typeof input !== 'object') throw new Error('Skill 内容无效。');
  const name = String(input.name || '').trim().slice(0, 100);
  const description = String(input.description || '').trim().slice(0, 1000);
  const instructions = String(input.instructions || '').trim().slice(0, 30000);
  if (!name || !description || !instructions) throw new Error('Skill 名称、用途和执行方法不能为空。');
  const scope = ['all', 'team', 'bot'].includes(input.scope) ? input.scope : 'all';
  const botIds = Array.isArray(input.botIds) ? [...new Set(input.botIds.filter(id => typeof id === 'string' && id.length <= 100))].slice(0, 100) : [];
  if (scope !== 'all' && !botIds.length) throw new Error('指定 Bot 或小队范围时，至少选择一个 Bot。');
  const validBots = new Set(master.prepare('SELECT id FROM bots WHERE archived_at IS NULL').all().map(row => row.id));
  if (botIds.some(id => !validBots.has(id))) throw new Error('Skill 作用范围中包含不存在的 Bot。');
  const list = value => Array.isArray(value) ? value.filter(item => typeof item === 'string').map(item => item.trim().slice(0, 300)).filter(Boolean).slice(0, 30) : [];
  return { name, description, instructions, checklist: list(input.checklist), tags: list(input.tags).slice(0, 20), scope, botIds,
    sourceType: ['chat', 'file', 'url', 'manual'].includes(input.sourceType) ? input.sourceType : 'manual',
    sourceRef: String(input.sourceRef || '').trim().slice(0, 500), sourceSummary: String(input.sourceSummary || '').trim().slice(0, 3000) };
}
function skillSnapshot(skill) { return JSON.stringify({ name: skill.name, description: skill.description, instructions: skill.instructions, checklist: skill.checklist, tags: skill.tags, scope: skill.scope, botIds: skill.botIds, status: skill.status, sourceType: skill.sourceType, sourceRef: skill.sourceRef, sourceSummary: skill.sourceSummary }); }
function createSkill(input, { changeType = 'created' } = {}) {
  const skill = validateSkill(input), now = Date.now(), id = typeof input.id === 'string' && /^skill_[a-zA-Z0-9_-]{1,100}$/.test(input.id) ? input.id : 'skill_' + require('crypto').randomUUID();
  const status = input.status === 'published' ? 'published' : 'draft';
  const isSystem = !!input.isSystem;
  const record = { ...skill, id, status, isSystem, version: 1, usageCount: 0, createdAt: now, updatedAt: now };
  const txn = runtime.transaction(() => {
    runtime.prepare(`INSERT INTO skills(id,name,description,instructions,checklist,tags,scope,bot_ids,status,source_type,source_ref,source_summary,version,usage_count,created_at,updated_at,is_system)
      VALUES(@id,@name,@description,@instructions,@checklist,@tags,@scope,@botIds,@status,@sourceType,@sourceRef,@sourceSummary,1,0,@createdAt,@updatedAt,@isSystem)`)
      .run({ ...record, isSystem: isSystem ? 1 : 0, checklist: JSON.stringify(record.checklist), tags: JSON.stringify(record.tags), botIds: JSON.stringify(record.botIds) });
    runtime.prepare('INSERT INTO skill_versions(skill_id,version,snapshot_json,change_type,changed_at) VALUES(?,?,?,?,?)').run(id, 1, skillSnapshot(record), changeType, now);
  });
  txn();
  return record;
}
function updateSkill(id, input, changeType = 'updated') {
  const previous = skillObject(runtime.prepare(skillSelect + ' AND id=?').get(id));
  if (!previous) return null;
  if (input.isSystem !== undefined && !!input.isSystem !== !!previous.isSystem) throw new Error('系统 Skill 类型不可更改。');
  const next = validateSkill({ ...previous, ...input, id });
  const status = input.status === 'published' ? 'published' : input.status === 'draft' ? 'draft' : input.status === 'disabled' ? 'disabled' : previous.status;
  const now = Date.now(), version = previous.version + 1, record = { ...previous, ...next, status, isSystem: !!previous.isSystem, version, updatedAt: now };
  const txn = runtime.transaction(() => {
    runtime.prepare(`UPDATE skills SET name=?,description=?,instructions=?,checklist=?,tags=?,scope=?,bot_ids=?,status=?,source_type=?,source_ref=?,source_summary=?,version=?,updated_at=? WHERE id=? AND deleted_at IS NULL`)
      .run(record.name, record.description, record.instructions, JSON.stringify(record.checklist), JSON.stringify(record.tags), record.scope, JSON.stringify(record.botIds), record.status, record.sourceType, record.sourceRef, record.sourceSummary, version, now, id);
    runtime.prepare('INSERT INTO skill_versions(skill_id,version,snapshot_json,change_type,changed_at) VALUES(?,?,?,?,?)').run(id, version, skillSnapshot(record), changeType, now);
  });
  txn();
  return record;
}
function listSkills({ status = null } = {}) {
  const rows = runtime.prepare(skillSelect + (status && ['draft', 'published', 'disabled'].includes(status) ? ' AND status=?' : '') + ' ORDER BY updated_at DESC').all(...(status && ['draft', 'published', 'disabled'].includes(status) ? [status] : []));
  return rows.map(skillObject);
}
function matchSkills(query, botId, limit = 4) {
  const tokens = new Set(tokenize(query));
  if (!tokens.size) return [];
  const candidates = listSkills({ status: 'published' }).filter(skill => skill.scope === 'all' || skill.botIds.includes(botId));
  return candidates.map(skill => {
    const searchable = tokenize([skill.name, skill.description, skill.instructions, ...skill.tags].join(' '));
    let score = 0; tokens.forEach(token => { if (searchable.includes(token)) score += token.length > 2 ? 2 : 1; });
    return { skill, score };
  }).filter(item => item.score >= 2).sort((a, b) => b.score - a.score || b.skill.updatedAt - a.skill.updatedAt).slice(0, limit).map(item => item.skill);
}
function incrementSkillUsage(ids) {
  const update = runtime.prepare("UPDATE skills SET usage_count=usage_count+1 WHERE id=? AND status='published' AND deleted_at IS NULL");
  ids.forEach(id => update.run(id));
}
function rollbackSkill(id, version) {
  const row = runtime.prepare('SELECT snapshot_json FROM skill_versions WHERE skill_id=? AND version=?').get(id, version);
  if (!row) return null;
  const snapshot = parseJson(row.snapshot_json, null);
  return snapshot ? updateSkill(id, snapshot, 'rollback-from-v' + version) : null;
}

function recordTaskWorkflow({ id, botId, botName, task, status, steps, matchedSkillIds, resultSummary, model, startedAt, finishedAt }) {
  const record = { id: String(id), botId: String(botId || ''), botName: String(botName || '').slice(0, 100), task: String(task || '').slice(0, 12000), status: status === 'completed' ? 'completed' : 'failed', steps: JSON.stringify(Array.isArray(steps) ? steps.slice(0, 30) : []), matchedSkillIds: JSON.stringify(Array.isArray(matchedSkillIds) ? matchedSkillIds.slice(0, 20) : []), resultSummary: String(resultSummary || '').slice(0, 4000), model: String(model || '').slice(0, 200), startedAt: Number(startedAt) || Date.now(), finishedAt: Number(finishedAt) || Date.now() };
  runtime.prepare(`INSERT INTO task_workflows(id,bot_id,bot_name,task,status,steps,matched_skill_ids,result_summary,model,started_at,finished_at)
    VALUES(@id,@botId,@botName,@task,@status,@steps,@matchedSkillIds,@resultSummary,@model,@startedAt,@finishedAt)
    ON CONFLICT(id) DO UPDATE SET status=excluded.status,steps=excluded.steps,matched_skill_ids=excluded.matched_skill_ids,result_summary=excluded.result_summary,model=excluded.model,finished_at=excluded.finished_at`).run(record);
  return getTaskWorkflow(record.id);
}
function getTaskWorkflow(id) {
  const row = runtime.prepare('SELECT id,bot_id AS botId,bot_name AS botName,task,status,steps,matched_skill_ids AS matchedSkillIds,result_summary AS resultSummary,model,started_at AS startedAt,finished_at AS finishedAt FROM task_workflows WHERE id=?').get(id);
  return row ? { ...row, steps: parseJson(row.steps, []), matchedSkillIds: parseJson(row.matchedSkillIds, []) } : null;
}
function getLatestTaskWorkflow(botId) {
  const row = runtime.prepare('SELECT id FROM task_workflows WHERE bot_id=? AND status=? ORDER BY finished_at DESC LIMIT 1').get(String(botId || ''), 'completed');
  return row ? getTaskWorkflow(row.id) : null;
}

const systemSkills = [
  { id: 'skill_system_research', name: '证据优先的研究与核验', description: '适用于需要搜索、比较或归纳事实的问题；要求区分证据、推断与未知项。', instructions: '先明确问题与时间范围；优先寻找一手或权威来源；交叉核验关键事实并标注来源和日期；区分已证实事实、合理推断、冲突信息和未知项；形成直接结论与可追溯依据。不得编造引用、链接或数据。', checklist: ['关键结论有可追溯依据', '事实与推断明确区分', '冲突或不确定性已说明'], tags: ['研究', '搜索', '核验'], sourceSummary: 'StellaSmartBot 系统默认研究规范；可编辑，不可删除。' },
  { id: 'skill_system_files', name: '长文档分段阅读与综合', description: '适用于 PDF、Word、演示文稿、表格等长材料的分批阅读和跨段综合。', instructions: '先识别材料类型、结构和用户问题；按章节、页或表格范围分批读取，保留页码/章节等定位信息；分别提取与任务相关的事实、数据和图表线索；跨段核对后再归纳，避免只依据局部段落；回答中尽可能提供原文位置，并说明材料缺失或无法验证的部分。', checklist: ['覆盖相关章节/工作表而非只读开头', '关键判断可定位到页码、章节或表格', '没有把材料未提供的内容当成事实'], tags: ['文档', 'PDF', '分析'], sourceSummary: 'StellaSmartBot 系统默认文档处理规范；可编辑，不可删除。' },
  { id: 'skill_system_deliverables', name: '结构化交付物质量检查', description: '适用于报告、方案、表格、演示文稿和其他正式交付物。', instructions: '先确认受众、用途、约束和交付格式；设计清晰的信息层级与可执行结构；每个结论匹配证据或标注假设；检查完整性、一致性、可读性与格式要求；交付前自检并说明关键假设、边界和可改进项。', checklist: ['结构服务于受众和决策目的', '结论、证据、假设彼此一致', '已按指定格式检查完整性'], tags: ['报告', 'Office', '交付'], sourceSummary: 'StellaSmartBot 系统默认交付质量规范；可编辑，不可删除。' }
];
for (const skill of systemSkills) {
  if (!runtime.prepare('SELECT 1 FROM skills WHERE id=?').get(skill.id)) createSkill({ ...skill, scope: 'all', botIds: [], sourceType: 'manual', status: 'published', isSystem: true }, { changeType: 'system-default' });
}

module.exports = {
  createAnnualReport: (id, year, directorId, source = {}) => runtime.prepare("INSERT INTO annual_reports(id,year,director_id,status,progress,created_at,updated_at,source_data) VALUES(?,?,?,'generating','正在召集机器人小队',?,?,?)").run(id, year, directorId, Date.now(), Date.now(), JSON.stringify(source)),
  updateAnnualReport: (id, status, progress, data = null, error = null, activity = {}) => runtime.prepare('UPDATE annual_reports SET status=?,progress=?,data=?,error=?,workers=?,discussion=?,checkpoint=?,updated_at=? WHERE id=?').run(status, progress, data ? JSON.stringify(data) : null, error, JSON.stringify(activity.workers || []), JSON.stringify(activity.discussion || []), JSON.stringify(activity.checkpoint || {}), Date.now(), id),
  getAnnualReport: (id, includeSource = false) => {
    const row = runtime.prepare('SELECT * FROM annual_reports WHERE id=?').get(id);
    if (!row) return null;
    const result = { id: row.id, year: row.year, director_id: row.director_id, status: row.status, progress: row.progress, data: row.data ? JSON.parse(row.data) : null, error: row.error, workers: JSON.parse(row.workers || '[]'), discussion: JSON.parse(row.discussion || '[]'), created_at: row.created_at, updated_at: row.updated_at };
    if (includeSource) { result.checkpoint = JSON.parse(row.checkpoint || '{}'); result.source = row.source_data ? JSON.parse(row.source_data) : null; }
    return result;
  },
  listAnnualReports: () => runtime.prepare("SELECT id,year,director_id,status,progress,error,created_at,workers,discussion FROM annual_reports ORDER BY created_at DESC LIMIT 100").all().map(row => ({ ...row, workers: JSON.parse(row.workers || '[]'), discussion: JSON.parse(row.discussion || '[]') })),
  ensureAnnualReportTrigger: (year, dueAt) => {
    runtime.prepare("INSERT OR IGNORE INTO annual_report_triggers(report_year,due_at,status,updated_at) VALUES(?,?,'pending',?)").run(year, dueAt, Date.now());
    return runtime.prepare('SELECT report_year AS year,due_at AS dueAt,status,report_id AS reportId,error,updated_at AS updatedAt FROM annual_report_triggers WHERE report_year=?').get(year);
  },
  claimAnnualReportTrigger: year => runtime.prepare("UPDATE annual_report_triggers SET status='running',error=NULL,updated_at=? WHERE report_year=? AND status='pending'").run(Date.now(), year).changes > 0,
  finishAnnualReportTrigger: (year, status, reportId, error) => runtime.prepare('UPDATE annual_report_triggers SET status=?,report_id=COALESCE(?,report_id),error=?,updated_at=? WHERE report_year=?').run(status, reportId || null, error || null, Date.now(), year).changes > 0,
  annualReportTrigger: year => runtime.prepare('SELECT report_year AS year,due_at AS dueAt,status,report_id AS reportId,error,updated_at AS updatedAt FROM annual_report_triggers WHERE report_year=?').get(year) || null,
  listAnnualReportTriggers: () => runtime.prepare('SELECT report_year AS year,due_at AS dueAt,status,report_id AS reportId,error,updated_at AS updatedAt FROM annual_report_triggers ORDER BY report_year DESC').all(),
  createOntologyRun,
  getOntologyRun,
  listOntologyRuns,
  recoverInterruptedOntologyRuns,
  updateOntologyRun,
  appendOntologyEvent,
  replaceOntologyMemories: normalizeOntologyNodes,
  listOntologyMemories,
  createSkill,
  updateSkill,
  listSkills,
  getSkill: id => skillObject(runtime.prepare(skillSelect + ' AND id=?').get(id)),
  deleteSkill: id => runtime.prepare('UPDATE skills SET deleted_at=?,updated_at=? WHERE id=? AND deleted_at IS NULL AND is_system=0').run(Date.now(), Date.now(), id).changes > 0,
  skillVersions: id => runtime.prepare('SELECT version,snapshot_json AS snapshotJson,change_type AS changeType,changed_at AS changedAt FROM skill_versions WHERE skill_id=? ORDER BY version DESC').all(id).map(row => ({ ...row, snapshot: parseJson(row.snapshotJson, {}) })),
  rollbackSkill,
  recordTaskWorkflow,
  getTaskWorkflow,
  getLatestTaskWorkflow,
  matchSkills,
  incrementSkillUsage,
  readState,
  replaceState,
  getConversationSummary: botId => {
    const row = runtime.prepare('SELECT bot_id AS botId,covered_count AS coveredCount,source_hash AS sourceHash,summary,updated_at AS updatedAt FROM conversation_summaries WHERE bot_id=?').get(botId);
    return row || null;
  },
  getBotConversation: botId => {
    if (typeof botId !== 'string' || !master.prepare('SELECT 1 FROM bots WHERE id=? AND archived_at IS NULL').get(botId)) return null;
    return {
      botId,
      messages: runtime.prepare('SELECT data FROM messages WHERE bot_id=? ORDER BY position').all(botId).map(row => JSON.parse(row.data)),
      summary: runtime.prepare('SELECT bot_id AS botId,covered_count AS coveredCount,source_hash AS sourceHash,summary,updated_at AS updatedAt FROM conversation_summaries WHERE bot_id=?').get(botId) || null
    };
  },
  saveConversationSummary: ({ botId, coveredCount, sourceHash, summary }) => {
    if (typeof botId !== 'string' || !botId || !Number.isInteger(coveredCount) || coveredCount < 0 || typeof sourceHash !== 'string' || !/^[a-f0-9]{64}$/.test(sourceHash) || typeof summary !== 'string' || !summary.trim() || summary.length > 30000) throw new Error('Invalid conversation summary');
    const now = Date.now();
    runtime.prepare(`INSERT INTO conversation_summaries(bot_id,covered_count,source_hash,summary,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(bot_id) DO UPDATE SET covered_count=excluded.covered_count,source_hash=excluded.source_hash,summary=excluded.summary,updated_at=excluded.updated_at`)
      .run(botId, coveredCount, sourceHash, summary.trim(), now);
    return { botId, coveredCount, sourceHash, summary: summary.trim(), updatedAt: now };
  },
  listTeams,
  saveTeam,
  archiveTeam,
  selectTeam,
  createScheduledRoutine,
  paths: { master: masterPath, runtime: runtimePath, legacy: legacyPath },
  schemaVersions: {
    master: master.prepare('SELECT version,name,applied_at AS appliedAt FROM schema_migrations ORDER BY version').all(),
    runtime: runtime.prepare('SELECT version,name,applied_at AS appliedAt FROM schema_migrations ORDER BY version').all()
  },
  masterRevisions: ({ entityType = null, entityId = null, limit = 100 } = {}) => listRevisionsStmt.all(entityType, entityType, entityId, entityId, Math.min(500, Math.max(1, limit))).map(row => ({ ...row, snapshot: JSON.parse(row.snapshot) })),
  listMemories: () => listMemories.all().map(row => ({ ...row, tags: JSON.parse(row.tags || '[]') })),
  searchMemories,
  saveMemory: normalizeMemory,
  deleteMemory: id => deleteMemoryStmt.run(id).changes > 0,
  listBotMemories: botId => botMemoryListStmt.all(botId || null, botId || null),
  searchBotMemories,
  saveBotMemory: memory => normalizeBotMemory(memory, { source: 'automatic' }),
  createBotMemory: memory => normalizeBotMemory(memory, { source: 'manual' }),
  updateBotMemory,
  deleteBotMemory: id => botMemoryDeleteStmt.run(id).changes > 0,
  clearBotMemories: botId => runtime.prepare('DELETE FROM bot_memories WHERE bot_id=?').run(botId).changes,
  updateBotPresence,
  updateBotWorkspaceProfile,
  listBotTasks,
  createBotTask,
  updateBotTask,
  workItemsForBot: id => [...taskListStmt.all(id).map(task => ({ ...task, enabled: !!task.enabled, kind: 'scheduled' })), ...listBotTasks(id).map(task => ({ ...task, kind: 'delegated' }))],
  dueRoutines: now => dueRoutinesStmt.all(now),
  unscheduledRoutines: () => unscheduledRoutinesStmt.all(),
  routineById: id => routineById.get(id),
  setRoutineNext: (routineOrId, time) => {
    const routine = typeof routineOrId === 'string'
      ? master.prepare('SELECT id,version FROM routine_definitions WHERE id=? AND deleted_at IS NULL').get(routineOrId)
      : routineOrId;
    if (!routine || !Number.isInteger(routine.version)) return false;
    return setRoutineNextStmt.run(routine.id, routine.version, time).changes > 0;
  },
  claimRoutineRun: (routine, now, nextAt) => claimRoutineRunTxn(routine, now, nextAt),
  finishRoutineRun: (id, status, result, error) => finishRoutineRunTxn(id, status, result, error),
  appendScheduledMessages: (botId, task, result, now, runId) => appendScheduledMessagesTxn(botId, task, result, now, runId),
  appendDetachedChat: (botId, userContent, assistantContent) => appendDetachedChatTxn(botId, userContent, assistantContent, Date.now()),
  recentRoutineRuns: id => routineRunsStmt.all(id),
  listRoutines: () => listRoutinesStmt.all().map(routine => ({ ...routine, enabled: !!routine.enabled })),
  tasksForBot: id => taskListStmt.all(id).map(task => ({ ...task, enabled: !!task.enabled })),
  routineUpdatesSince: time => routineUpdatesStmt.all(time),
  recoverInterruptedRuns: now => recoverInterruptedRunsTxn(now)
};
