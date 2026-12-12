-- 0003: owner and status of action-plan tasks, per audit. Additive only.
-- A task is identified by the advisor's stable key for the audit (the same key the UI renders).
-- Marking a task as done never changes the audit's findings: only a new audit proves the fix.

CREATE TABLE action_tasks (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL,
    audit_id    TEXT NOT NULL,
    task_key    TEXT NOT NULL,
    owner       TEXT,
    status      TEXT NOT NULL DEFAULT 'todo',
    note        TEXT,
    created_at  TIMESTAMPTZ NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_action_task UNIQUE (audit_id, task_key)
);
CREATE INDEX ix_action_tasks_user ON action_tasks (user_id);
