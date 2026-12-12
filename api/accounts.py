"""Account endpoints: /api/me, /api/plans, /api/audits (history; ownership enforced on every route)."""
from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from datatrust import accounts, repository
from datatrust.auth import Principal, require_user
from datatrust.db import get_session
from datatrust.models import ActionTask, Audit, utcnow
from datatrust.plans import entitlements, plan_matrix
from api.audit import present

router = APIRouter(prefix="/api", tags=["Account"])


@router.get("/plans")
async def plans(db: Session = Depends(get_session)):
    from datatrust import plan_config
    plan_config.refresh(db)
    return plan_matrix()


@router.get("/me")
async def me(p: Principal = Depends(require_user), db: Session = Depends(get_session)):
    return accounts.me_payload(db, p.profile, p.ctx)


def _own_or_404(db: Session, audit_id: str, p: Principal) -> Audit:
    a = db.get(Audit, audit_id)
    # 404 (not 403) for other users' audits: do not reveal that the id exists
    if a is None or a.user_id != p.user_id:
        raise HTTPException(status_code=404, detail={"error_code": "NOT_FOUND", "message": "Audit not found."})
    return a


@router.get("/audits")
async def list_audits(p: Principal = Depends(require_user), db: Session = Depends(get_session)):
    limit = entitlements(p.plan)["history_limit"]
    return repository.list_audits(db, p.user_id, limit)


@router.get("/audits/{audit_id}")
async def get_audit(audit_id: str, language: str = Query("pt-BR"), p: Principal = Depends(require_user),
                    db: Session = Depends(get_session)):
    a = _own_or_404(db, audit_id, p)
    if audit_id not in repository.visible_ids(db, p.user_id, entitlements(p.plan)["history_limit"]):
        raise HTTPException(status_code=403, detail={"error_code": "HISTORY_LIMIT",
                                                      "message": "This audit is outside your plan's visible history."})
    if not a.report_gz_b64:
        return {"success": False, "audit": repository.summary_row(a),
                "message": "This audit has no stored report (it did not finish with a result)."}
    report = repository.unpack(a.report_gz_b64)
    # same visibility rule as the original response, for the viewer's CURRENT plan/test context:
    # reopening never consumes an analysis and never reveals more than the plan allows
    out = present(report, language, p.plan)
    out["audit_id"] = a.id
    out["plan"] = p.plan
    out["simulated_plan"] = p.simulated
    out["test_context"] = p.test
    return out


@router.delete("/audits/{audit_id}")
async def delete_audit(audit_id: str, p: Principal = Depends(require_user), db: Session = Depends(get_session)):
    a = _own_or_404(db, audit_id, p)
    db.execute(delete(ActionTask).where(ActionTask.audit_id == a.id, ActionTask.user_id == p.user_id))
    db.delete(a)
    db.commit()
    return {"deleted": audit_id}


# ---- action-plan tasks: owner + status, saved per audit (ownership enforced like the audit itself) ----
TASK_STATUSES = ("todo", "doing", "done")


class TaskUpdate(BaseModel):
    owner: Optional[str] = Field(None, max_length=120)
    status: str = Field("todo", pattern="^(todo|doing|done)$")
    note: Optional[str] = Field(None, max_length=2000)


def _task_out(t: ActionTask) -> dict:
    return {"key": t.task_key, "owner": t.owner, "status": t.status, "note": t.note,
            "updated_at": t.updated_at.isoformat() if t.updated_at else None}


@router.get("/audits/{audit_id}/tasks")
async def list_tasks(audit_id: str, p: Principal = Depends(require_user), db: Session = Depends(get_session)):
    a = _own_or_404(db, audit_id, p)
    rows = db.execute(select(ActionTask).where(ActionTask.audit_id == a.id, ActionTask.user_id == p.user_id)).scalars()
    return {"audit_id": a.id, "tasks": [_task_out(t) for t in rows]}


@router.put("/audits/{audit_id}/tasks/{task_key}")
async def save_task(audit_id: str, task_key: str, body: TaskUpdate, p: Principal = Depends(require_user),
                    db: Session = Depends(get_session)):
    a = _own_or_404(db, audit_id, p)
    if not task_key or len(task_key) > 300:
        raise HTTPException(status_code=422, detail={"error_code": "INVALID_TASK", "message": "Invalid task key."})
    t = db.execute(select(ActionTask).where(ActionTask.audit_id == a.id, ActionTask.task_key == task_key)).scalar_one_or_none()
    now = utcnow()
    if t is None:
        t = ActionTask(id=str(uuid.uuid4()), user_id=p.user_id, audit_id=a.id, task_key=task_key, created_at=now)
        db.add(t)
    t.owner = (body.owner or "").strip() or None
    t.status = body.status
    t.note = (body.note or "").strip() or None
    t.updated_at = now
    db.commit()
    return _task_out(t)
