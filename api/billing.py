"""Payment webhooks. No user session: the request is authenticated by the Kiwify HMAC signature only."""
from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from datatrust import billing
from datatrust.db import get_session

router = APIRouter(prefix="/api/billing", tags=["Billing"])
log = logging.getLogger("datatrust.billing")
MAX_BODY = 256 * 1024


@router.post("/kiwify/webhook")
async def kiwify_webhook(request: Request, signature: str = Query(""), db: Session = Depends(get_session)):
    if not billing.tokens():
        return JSONResponse(status_code=503, content={"error_code": "BILLING_NOT_CONFIGURED"})
    raw = await request.body()
    if len(raw) > MAX_BODY:
        return JSONResponse(status_code=413, content={"error_code": "TOO_LARGE"})
    if not billing.verify_signature(raw, signature):
        log.warning("kiwify webhook with invalid signature rejected")
        return JSONResponse(status_code=401, content={"error_code": "INVALID_SIGNATURE"})
    try:
        payload = billing.parse_body(raw)
    except ValueError:
        return JSONResponse(status_code=400, content={"error_code": "INVALID_BODY"})
    result = billing.handle_event(db, payload)
    log.info("kiwify webhook %s applied=%s reason=%s", result.get("event"), result.get("applied"), result.get("reason"))
    return {"received": True, "applied": result["applied"]}
