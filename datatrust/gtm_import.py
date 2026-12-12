"""Analysis of a Google Tag Manager container export (JSON from GTM > Admin > Export container).

Stateless: the file is parsed in memory, never stored. Returns language-neutral codes and the names/IDs they
refer to; the UI translates the codes. Nothing here claims a tag fired: only the audit observes that.
"""
from __future__ import annotations

import re
from collections import defaultdict
from typing import Any, Dict, Iterable, List, Optional

MAX_TAGS = 5000

# tag type -> (family, parameter keys that hold the destination id)
TAG_TYPES = {
    "googtag": ("google_tag", ("tagId",)),
    "gaawc": ("ga4_config", ("measurementId",)),
    "gaawe": ("ga4_event", ("measurementIdOverride", "measurementId")),
    "ua": ("universal_analytics", ("trackingId",)),
    "awct": ("ads_conversion", ("conversionId",)),
    "sp": ("ads_remarketing", ("conversionId",)),
    "flc": ("floodlight", ("advertiserId",)),
    "fls": ("floodlight", ("advertiserId",)),
    "html": ("custom_html", ()),
    "img": ("custom_image", ()),
}
# tags that collect data for measurement or advertising (consent matters for them)
TRACKING_FAMILIES = {"google_tag", "ga4_config", "ga4_event", "universal_analytics", "ads_conversion",
                     "ads_remarketing", "floodlight", "custom_html", "custom_image", "template"}
HARDCODED_PIXELS = {
    "meta_pixel": re.compile(r"\bfbq\s*\(|connect\.facebook\.net", re.I),
    "gtag": re.compile(r"\bgtag\s*\(\s*['\"](config|event)|googletagmanager\.com/gtag/js", re.I),
    "tiktok": re.compile(r"\bttq\.(load|track|page)|analytics\.tiktok\.com", re.I),
    "linkedin": re.compile(r"_linkedin_partner_id|snap\.licdn\.com", re.I),
    "hotjar": re.compile(r"static\.hotjar\.com|\bhj\s*\(", re.I),
    "clarity": re.compile(r"clarity\.ms", re.I),
}
PII_NAME = re.compile(r"(e-?mail|\bcpf\b|cnpj|telefone|phone|celular|whats|\brg\b|endere[cç]o|address|nascimento|birth)", re.I)
ID_RE = re.compile(r"^(G-[A-Z0-9]{4,}|GT-[A-Z0-9]{4,}|AW-\d{6,}|UA-\d+-\d+|DC-\d+|GTM-[A-Z0-9]{4,}|\d{6,})$")


class GtmImportError(ValueError):
    pass


def _params(tag: Dict[str, Any]) -> Dict[str, Any]:
    out = {}
    for p in tag.get("parameter") or []:
        if isinstance(p, dict) and "key" in p:
            out[p["key"]] = p.get("value") if "value" in p else p.get("list") or p.get("map")
    return out


def _family(tag_type: str) -> str:
    if tag_type in TAG_TYPES:
        return TAG_TYPES[tag_type][0]
    if tag_type.startswith("cvt_"):
        return "template"
    return "other"


def _dest_id(tag_type: str, params: Dict[str, Any]) -> Optional[str]:
    for key in TAG_TYPES.get(tag_type, ("", ()))[1]:
        v = params.get(key)
        if isinstance(v, str) and v.strip():
            v = v.strip()
            if tag_type in ("awct", "sp") and v.isdigit():
                v = f"AW-{v}"
            return v
    return None


def _consent_status(tag: Dict[str, Any]) -> str:
    cs = tag.get("consentSettings") or {}
    return str(cs.get("consentStatus") or "notSet")


def _check(code: str, severity: str, items: Iterable[str]) -> Dict[str, Any]:
    items = sorted(set(i for i in items if i))
    return {"code": code, "severity": severity, "count": len(items), "items": items[:50]}


def analyze(data: Any, observed: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    """`data`: parsed GTM export. `observed`: the audit's (plan-visible) tags, to cross-check IDs."""
    if not isinstance(data, dict):
        raise GtmImportError("not_a_container")
    cv = data.get("containerVersion") if isinstance(data.get("containerVersion"), dict) else data
    if not isinstance(cv, dict) or not any(k in cv for k in ("tag", "trigger", "variable", "container")):
        raise GtmImportError("not_a_container")
    container = cv.get("container") or {}
    tags = [t for t in (cv.get("tag") or []) if isinstance(t, dict)]
    triggers = [t for t in (cv.get("trigger") or []) if isinstance(t, dict)]
    variables = [v for v in (cv.get("variable") or []) if isinstance(v, dict)]
    if len(tags) > MAX_TAGS:
        raise GtmImportError("too_large")

    trig_names = {str(t.get("triggerId")): t.get("name") or str(t.get("triggerId")) for t in triggers}
    used_triggers = set()
    paused, no_trigger, ua, consent_unset, html_pixels = [], [], [], [], defaultdict(list)
    by_signature: Dict[tuple, List[str]] = defaultdict(list)
    config_by_id: Dict[str, List[str]] = defaultdict(list)
    configured_ids = set()

    for t in tags:
        name = str(t.get("name") or t.get("tagId") or "?")
        ttype = str(t.get("type") or "")
        fam = _family(ttype)
        params = _params(t)
        fire = sorted(str(x) for x in (t.get("firingTriggerId") or []))
        used_triggers.update(fire)
        used_triggers.update(str(x) for x in (t.get("blockingTriggerId") or []))
        is_paused = bool(t.get("paused"))
        if is_paused:
            paused.append(name)
            continue
        if not fire:
            no_trigger.append(name)
        if fam == "universal_analytics":
            ua.append(name)
        dest = _dest_id(ttype, params)
        if dest:
            configured_ids.add(dest)
        if fam in ("google_tag", "ga4_config") and dest:
            config_by_id[dest].append(name)
        event = params.get("eventName") if isinstance(params.get("eventName"), str) else None
        if fam in ("ga4_event", "ads_conversion", "ads_remarketing", "universal_analytics", "floodlight") and fire:
            by_signature[(ttype, dest or "", event or "", params.get("conversionLabel") or "", tuple(fire))].append(name)
        if fam in TRACKING_FAMILIES and _consent_status(t) == "notSet":
            consent_unset.append(name)
        if fam == "custom_html":
            html = str(params.get("html") or "")
            for vendor, rx in HARDCODED_PIXELS.items():
                if rx.search(html):
                    html_pixels[vendor].append(name)
            for m in re.findall(r"\b(?:G|AW|GT)-[A-Z0-9]{4,}\b", html):
                configured_ids.add(m)

    duplicates = [" + ".join(sorted(names)) for names in by_signature.values() if len(names) > 1]
    dup_config = [f"{i}: " + " + ".join(sorted(n)) for i, n in config_by_id.items() if len(n) > 1]
    unused = [trig_names[k] for k in trig_names if k not in used_triggers]
    pii_vars = [str(v.get("name")) for v in variables
                if PII_NAME.search(str(v.get("name") or "")) or
                any(PII_NAME.search(str(p.get("value") or "")) for p in (v.get("parameter") or []) if isinstance(p, dict) and p.get("key") == "name")]

    checks = [
        _check("duplicate_sends", "problem", duplicates),
        _check("duplicate_google_tag", "problem", dup_config),
        _check("universal_analytics", "problem", ua),
        _check("no_trigger", "problem", no_trigger),
        _check("consent_not_set", "confirm", consent_unset),
        _check("pii_variables", "confirm", pii_vars),
        *[_check(f"hardcoded_{v}", "confirm", n) for v, n in sorted(html_pixels.items())],
        _check("paused_tags", "info", paused),
        _check("unused_triggers", "info", unused),
    ]
    checks = [c for c in checks if c["count"]]

    cross = None
    if observed is not None:
        seen = {}
        for tg in observed:
            for i in tg.get("ids") or []:
                if i.startswith("GTM-") or ID_RE.match(i):
                    seen[i] = seen.get(i) or bool(tg.get("observed_firing"))
        public_id = str(container.get("publicId") or "")
        cfg = {i for i in configured_ids if ID_RE.match(i)}
        cross = {
            "container_observed": (public_id in seen) if public_id else None,
            "configured_not_observed": sorted(cfg - set(seen)),
            "observed_not_in_container": sorted(i for i in seen if i not in cfg and i != public_id),
            "other_containers": sorted(i for i in seen if i.startswith("GTM-") and i != public_id),
        }

    return {
        "container": {"public_id": container.get("publicId"), "name": container.get("name"),
                      "export_time": data.get("exportTime"),
                      "counts": {"tags": len(tags), "triggers": len(triggers), "variables": len(variables),
                                 "paused": len(paused)}},
        "configured_ids": sorted(i for i in configured_ids if ID_RE.match(i)),
        "checks": checks,
        "cross_check": cross,
    }
