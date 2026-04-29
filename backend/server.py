from fastapi import FastAPI, APIRouter, HTTPException, Header
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import asyncio
import secrets
import io
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone, timedelta

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI(title="Procurement Suite API")
api_router = APIRouter(prefix="/api")

# Resend
import resend
resend.api_key = os.environ.get("RESEND_API_KEY", "")
SENDER_EMAIL = os.environ.get("SENDER_EMAIL", "onboarding@resend.dev")
APP_BASE_URL = os.environ.get("APP_BASE_URL", "")

# ============= UTIL =============
def now_iso():
    return datetime.now(timezone.utc).isoformat()

def new_id():
    return str(uuid.uuid4())

async def next_seq(prefix: str) -> str:
    counter = await db.counters.find_one_and_update(
        {"_id": prefix}, {"$inc": {"seq": 1}}, upsert=True, return_document=True
    )
    return f"{prefix}-{(counter['seq'] if counter else 1):04d}"


async def send_email_safe(to: str, subject: str, html: str) -> Dict[str, Any]:
    if not resend.api_key:
        logging.warning("RESEND_API_KEY not set — simulated send")
        return {"simulated": True, "to": to}
    try:
        params = {"from": SENDER_EMAIL, "to": [to], "subject": subject, "html": html}
        result = await asyncio.to_thread(resend.Emails.send, params)
        return {"id": result.get("id"), "to": to}
    except Exception as e:
        logging.exception("Email send failed")
        return {"error": str(e), "to": to}


# ============= MODELS =============
class LineItem(BaseModel):
    item_id: str
    item_code: str = ""
    item_name: str
    description: str = ""
    quantity: float = 1
    uom: str = "EA"
    unit_price: float = 0
    tax_rate: float = 0           # percentage e.g. 18
    tax_amount: float = 0
    total: float = 0              # gross (incl tax)


CURRENCIES = ["USD", "EUR", "GBP", "INR", "JPY", "CAD", "AUD", "AED", "SGD"]


class Item(BaseModel):
    id: str = Field(default_factory=new_id)
    code: str
    name: str
    description: str = ""
    category: str = "General"
    uom: str = "EA"
    unit_price: float = 0
    stock: float = 0
    created_at: str = Field(default_factory=now_iso)


class ItemCreate(BaseModel):
    code: str
    name: str
    description: str = ""
    category: str = "General"
    uom: str = "EA"
    unit_price: float = 0
    stock: float = 0


class Vendor(BaseModel):
    id: str = Field(default_factory=new_id)
    code: str
    name: str
    email: str = ""
    phone: str = ""
    address: str = ""
    category: str = "General"
    rating: float = 4.0
    status: str = "ACTIVE"
    created_at: str = Field(default_factory=now_iso)


class VendorCreate(BaseModel):
    code: str
    name: str
    email: str = ""
    phone: str = ""
    address: str = ""
    category: str = "General"
    rating: float = 4.0
    status: str = "ACTIVE"


class MR(BaseModel):
    id: str = Field(default_factory=new_id)
    mr_no: str = ""
    title: str
    requester: str
    department: str = ""
    priority: str = "NORMAL"
    required_by: str = ""
    items: List[LineItem] = []
    notes: str = ""
    status: str = "DRAFT"
    created_at: str = Field(default_factory=now_iso)


class MRCreate(BaseModel):
    title: str
    requester: str
    department: str = ""
    priority: str = "NORMAL"
    required_by: str = ""
    items: List[LineItem] = []
    notes: str = ""


# Approvals
class ApprovalStage(BaseModel):
    stage_idx: int
    role: str            # required approver role
    approver_name: str = ""
    status: str = "PENDING"   # PENDING, APPROVED, REJECTED, SKIPPED
    comment: str = ""
    decided_at: str = ""


class PR(BaseModel):
    id: str = Field(default_factory=new_id)
    pr_no: str = ""
    mr_ref: Optional[str] = None
    title: str
    requester: str
    department: str = ""
    cost_center: str = ""
    category: str = "General"
    currency: str = "USD"
    items: List[LineItem] = []
    subtotal: float = 0
    tax_total: float = 0
    total_amount: float = 0
    notes: str = ""
    status: str = "DRAFT"   # DRAFT, SUBMITTED, APPROVED, REJECTED, RFQ_ISSUED
    rule_id: Optional[str] = None
    approvals: List[ApprovalStage] = []
    current_stage: int = 0
    budget_check: Dict[str, Any] = {}
    created_at: str = Field(default_factory=now_iso)


class PRCreate(BaseModel):
    mr_ref: Optional[str] = None
    title: str
    requester: str
    department: str = ""
    cost_center: str = ""
    category: str = "General"
    currency: str = "USD"
    items: List[LineItem] = []
    notes: str = ""


class VendorQuote(BaseModel):
    vendor_id: str
    vendor_name: str
    quoted_items: List[LineItem] = []
    total_amount: float = 0
    lead_time_days: int = 7
    payment_terms: str = "NET 30"
    notes: str = ""
    submitted_at: str = ""


class RFQ(BaseModel):
    id: str = Field(default_factory=new_id)
    rfq_no: str = ""
    pr_ref: Optional[str] = None
    title: str
    issued_by: str
    deadline: str = ""
    vendor_ids: List[str] = []
    items: List[LineItem] = []
    quotes: List[VendorQuote] = []
    selected_vendor_id: Optional[str] = None
    status: str = "DRAFT"
    email_sent_at: str = ""
    created_at: str = Field(default_factory=now_iso)


class RFQCreate(BaseModel):
    pr_ref: Optional[str] = None
    title: str
    issued_by: str
    deadline: str = ""
    vendor_ids: List[str] = []
    items: List[LineItem] = []


class QuoteSubmit(BaseModel):
    vendor_id: str
    quoted_items: List[LineItem]
    lead_time_days: int = 7
    payment_terms: str = "NET 30"
    notes: str = ""


class PO(BaseModel):
    id: str = Field(default_factory=new_id)
    po_no: str = ""
    rfq_ref: Optional[str] = None
    pr_ref: Optional[str] = None
    vendor_id: str
    vendor_name: str = ""
    issued_by: str = ""
    currency: str = "USD"
    items: List[LineItem] = []
    subtotal: float = 0
    tax_total: float = 0
    total_amount: float = 0
    delivery_address: str = ""
    expected_delivery: str = ""
    payment_terms: str = "NET 30"
    notes: str = ""
    status: str = "DRAFT"
    created_at: str = Field(default_factory=now_iso)


class POCreate(BaseModel):
    rfq_ref: Optional[str] = None
    pr_ref: Optional[str] = None
    vendor_id: str
    vendor_name: str = ""
    issued_by: str = ""
    currency: str = "USD"
    items: List[LineItem] = []
    delivery_address: str = ""
    expected_delivery: str = ""
    payment_terms: str = "NET 30"
    notes: str = ""


class ReceiptItem(BaseModel):
    item_id: str
    item_name: str
    ordered_qty: float
    received_qty: float
    accepted_qty: float
    rejected_qty: float = 0
    remarks: str = ""


class GRN(BaseModel):
    id: str = Field(default_factory=new_id)
    grn_no: str = ""
    po_ref: str
    po_no: str = ""
    vendor_id: str = ""
    vendor_name: str = ""
    received_by: str = ""
    received_date: str = Field(default_factory=now_iso)
    items: List[ReceiptItem] = []
    overall_condition: str = "GOOD"
    invoice_no: str = ""
    notes: str = ""
    status: str = "RECEIVED"
    created_at: str = Field(default_factory=now_iso)


class GRNCreate(BaseModel):
    po_ref: str
    received_by: str = ""
    items: List[ReceiptItem] = []
    overall_condition: str = "GOOD"
    invoice_no: str = ""
    notes: str = ""


class StatusUpdate(BaseModel):
    status: str
    comment: str = ""


class AIMessage(BaseModel):
    message: str
    context: str = ""


# Approval Rule (matrix)
class ApprovalRuleStage(BaseModel):
    role: str               # e.g. "Approver", "Department Head", "Finance", "CFO"
    approver_name: str = "" # optional specific approver

class ApprovalRule(BaseModel):
    id: str = Field(default_factory=new_id)
    name: str
    scope: str = "ALL"        # ALL | DEPARTMENT | CATEGORY
    scope_value: str = ""     # e.g. "Engineering" or "IT Hardware"
    min_amount: float = 0
    max_amount: float = 999999999
    stages: List[ApprovalRuleStage] = []
    active: bool = True
    priority: int = 100        # lower = higher priority
    created_at: str = Field(default_factory=now_iso)


class ApprovalRuleCreate(BaseModel):
    name: str
    scope: str = "ALL"
    scope_value: str = ""
    min_amount: float = 0
    max_amount: float = 999999999
    stages: List[ApprovalRuleStage] = []
    active: bool = True
    priority: int = 100


class PRDecision(BaseModel):
    decision: str          # APPROVE | REJECT
    approver_name: str
    comment: str = ""


# Budget
class Budget(BaseModel):
    id: str = Field(default_factory=new_id)
    name: str
    scope: str = "DEPARTMENT"   # DEPARTMENT | COST_CENTER | CATEGORY
    scope_value: str = ""
    period: str = "MONTHLY"      # MONTHLY | QUARTERLY | YEARLY
    period_label: str = ""        # e.g. "2026-02" or "2026-Q1" or "2026"
    amount: float = 0
    notes: str = ""
    created_at: str = Field(default_factory=now_iso)


class BudgetCreate(BaseModel):
    name: str
    scope: str = "DEPARTMENT"
    scope_value: str = ""
    period: str = "MONTHLY"
    period_label: str = ""
    amount: float = 0
    notes: str = ""


# Invoice
class Invoice(BaseModel):
    id: str = Field(default_factory=new_id)
    invoice_no: str
    po_ref: str
    po_no: str = ""
    vendor_id: str = ""
    vendor_name: str = ""
    invoice_date: str = ""
    due_date: str = ""
    currency: str = "USD"
    items: List[LineItem] = []
    subtotal: float = 0
    tax_total: float = 0
    total_amount: float = 0
    status: str = "PENDING"      # PENDING, MATCHED, MISMATCH, PAID
    matched_at: str = ""
    match_result: Dict[str, Any] = {}
    notes: str = ""
    created_at: str = Field(default_factory=now_iso)


class InvoiceCreate(BaseModel):
    invoice_no: str
    po_ref: str
    invoice_date: str = ""
    due_date: str = ""
    currency: Optional[str] = None
    items: List[LineItem] = []
    notes: str = ""


# Email templates
class EmailTemplate(BaseModel):
    id: str = Field(default_factory=new_id)
    code: str           # RFQ_INVITE, VENDOR_PORTAL
    name: str
    subject: str
    body_html: str
    variables: List[str] = []
    updated_at: str = Field(default_factory=now_iso)


class EmailTemplateUpdate(BaseModel):
    name: str
    subject: str
    body_html: str


DEFAULT_TEMPLATES = [
    {
        "code": "RFQ_INVITE",
        "name": "RFQ Invitation Email",
        "subject": "RFQ {{rfq_no}} — Submit Your Quote",
        "variables": ["vendor_name", "rfq_no", "rfq_title", "deadline", "magic_link", "items_table"],
        "body_html": """<div style="font-family: Arial, sans-serif; max-width:600px; margin:auto; color:#0f172a;">
  <div style="background:#0f172a; color:white; padding:24px;">
    <div style="font-size:12px; letter-spacing:3px; opacity:0.7;">PROCURIA · PROCUREMENT</div>
    <h1 style="margin:8px 0 0; font-size:24px;">Request for Quotation</h1>
    <div style="font-size:13px; opacity:0.8;">{{rfq_no}}</div>
  </div>
  <div style="padding:24px; background:#fff; border:1px solid #e5e7eb; border-top:none;">
    <p>Hello {{vendor_name}},</p>
    <p>You are invited to submit a quotation for the following items. Deadline: <strong>{{deadline}}</strong>.</p>
    {{items_table}}
    <p style="text-align:center; margin:24px 0;">
      <a href="{{magic_link}}" style="display:inline-block; background:#002FA7; color:white; padding:12px 24px; text-decoration:none; font-weight:bold;">Submit Quote</a>
    </p>
    <p style="font-size:12px; color:#64748b;">This is a secure magic link. It expires in 14 days.</p>
  </div>
</div>"""
    },
    {
        "code": "VENDOR_PORTAL",
        "name": "Vendor Portal Access Email",
        "subject": "PROCURIA Vendor Portal Access",
        "variables": ["vendor_name", "magic_link"],
        "body_html": """<div style="font-family:Arial; max-width:560px; margin:auto;">
  <div style="background:#0f172a;color:white;padding:24px;">
    <div style="letter-spacing:3px;font-size:12px;opacity:.7;">PROCURIA</div>
    <h2 style="margin:8px 0 0;">Vendor Portal Access</h2>
  </div>
  <div style="padding:24px;border:1px solid #e5e7eb;border-top:none;">
    <p>Hello {{vendor_name}},</p>
    <p>Click the link below to access your vendor portal. The link expires in 14 days.</p>
    <p><a href="{{magic_link}}" style="background:#002FA7;color:white;padding:12px 24px;text-decoration:none;display:inline-block;">Open Vendor Portal</a></p>
  </div>
</div>"""
    },
]


@api_router.get("/email-templates", response_model=List[EmailTemplate])
async def list_templates():
    docs = await db.email_templates.find({}, {"_id": 0}).to_list(100)
    return docs


@api_router.put("/email-templates/{code}")
async def update_template(code: str, payload: EmailTemplateUpdate):
    upd = {**payload.model_dump(), "updated_at": now_iso()}
    await db.email_templates.update_one({"code": code}, {"$set": upd})
    return await db.email_templates.find_one({"code": code}, {"_id": 0})


def render_template(tmpl: Dict[str, Any], vars_map: Dict[str, str]) -> Dict[str, str]:
    subj = tmpl.get("subject", "")
    body = tmpl.get("body_html", "")
    for k, v in vars_map.items():
        token = "{{" + k + "}}"
        subj = subj.replace(token, str(v))
        body = body.replace(token, str(v))
    return {"subject": subj, "body": body}


# Vendor portal sessions (magic link)
class VendorSession(BaseModel):
    id: str = Field(default_factory=new_id)
    vendor_id: str
    token: str
    email: str
    expires_at: str
    used: bool = False


# ============= ROOT =============
@api_router.get("/")
async def root():
    return {"message": "Procurement Suite API", "version": "1.1"}


# ============= ITEMS =============
@api_router.get("/items", response_model=List[Item])
async def list_items():
    return await db.items.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/items", response_model=Item)
async def create_item(payload: ItemCreate):
    item = Item(**payload.model_dump())
    await db.items.insert_one(item.model_dump())
    return item


@api_router.put("/items/{item_id}", response_model=Item)
async def update_item(item_id: str, payload: ItemCreate):
    await db.items.update_one({"id": item_id}, {"$set": payload.model_dump()})
    doc = await db.items.find_one({"id": item_id}, {"_id": 0})
    if not doc: raise HTTPException(404, "Item not found")
    return doc


@api_router.delete("/items/{item_id}")
async def delete_item(item_id: str):
    await db.items.delete_one({"id": item_id})
    return {"ok": True}


# ============= VENDORS =============
@api_router.get("/vendors", response_model=List[Vendor])
async def list_vendors():
    return await db.vendors.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/vendors", response_model=Vendor)
async def create_vendor(payload: VendorCreate):
    vendor = Vendor(**payload.model_dump())
    await db.vendors.insert_one(vendor.model_dump())
    return vendor


@api_router.put("/vendors/{vendor_id}", response_model=Vendor)
async def update_vendor(vendor_id: str, payload: VendorCreate):
    await db.vendors.update_one({"id": vendor_id}, {"$set": payload.model_dump()})
    doc = await db.vendors.find_one({"id": vendor_id}, {"_id": 0})
    if not doc: raise HTTPException(404, "Vendor not found")
    return doc


@api_router.delete("/vendors/{vendor_id}")
async def delete_vendor(vendor_id: str):
    await db.vendors.delete_one({"id": vendor_id})
    return {"ok": True}


# ============= MR =============
def compute_total(items: List[Dict[str, Any]]) -> float:
    return sum(_line_gross(i) for i in items)


def _line_subtotal(it: Dict[str, Any]) -> float:
    return float(it.get("quantity", 0)) * float(it.get("unit_price", 0))


def _line_tax(it: Dict[str, Any]) -> float:
    return _line_subtotal(it) * float(it.get("tax_rate", 0)) / 100


def _line_gross(it: Dict[str, Any]) -> float:
    return _line_subtotal(it) + _line_tax(it)


def enrich_line_items(items: List[Dict[str, Any]]) -> Dict[str, float]:
    """Mutate items in place to set tax_amount + total; return totals."""
    subtotal = 0.0
    tax_total = 0.0
    for it in items:
        sub = _line_subtotal(it)
        tax = _line_tax(it)
        it["tax_amount"] = tax
        it["total"] = sub + tax
        subtotal += sub
        tax_total += tax
    return {"subtotal": subtotal, "tax_total": tax_total, "total": subtotal + tax_total}


# ============= AUDIT LOG =============
async def audit_log(entity_type: str, entity_id: str, entity_no: str, action: str,
                    actor: str, before: str = "", after: str = "",
                    comment: str = "", metadata: Optional[Dict[str, Any]] = None):
    doc = {
        "id": new_id(), "entity_type": entity_type, "entity_id": entity_id,
        "entity_no": entity_no, "action": action, "actor": actor or "System",
        "before_status": before, "after_status": after, "comment": comment,
        "metadata": metadata or {}, "timestamp": now_iso(),
    }
    await db.audit_log.insert_one(doc)


@api_router.get("/audit-log")
async def list_audit_log(entity_type: str = "", entity_id: str = "", limit: int = 200):
    q: Dict[str, Any] = {}
    if entity_type: q["entity_type"] = entity_type
    if entity_id: q["entity_id"] = entity_id
    docs = await db.audit_log.find(q, {"_id": 0}).sort("timestamp", -1).to_list(limit)
    return docs


@api_router.get("/mrs", response_model=List[MR])
async def list_mrs():
    return await db.mrs.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/mrs", response_model=MR)
async def create_mr(payload: MRCreate):
    data = payload.model_dump()
    for it in data["items"]:
        it["total"] = float(it.get("quantity", 0)) * float(it.get("unit_price", 0))
    mr = MR(**data, mr_no=await next_seq("MR"))
    await db.mrs.insert_one(mr.model_dump())
    return mr


@api_router.get("/mrs/{mr_id}", response_model=MR)
async def get_mr(mr_id: str):
    doc = await db.mrs.find_one({"id": mr_id}, {"_id": 0})
    if not doc: raise HTTPException(404, "MR not found")
    return doc


@api_router.patch("/mrs/{mr_id}/status", response_model=MR)
async def update_mr_status(mr_id: str, payload: StatusUpdate):
    await db.mrs.update_one({"id": mr_id}, {"$set": {"status": payload.status}})
    return await db.mrs.find_one({"id": mr_id}, {"_id": 0})


@api_router.delete("/mrs/{mr_id}")
async def delete_mr(mr_id: str):
    await db.mrs.delete_one({"id": mr_id})
    return {"ok": True}


# ============= APPROVAL MATRIX =============
@api_router.get("/approval-rules", response_model=List[ApprovalRule])
async def list_rules():
    return await db.approval_rules.find({}, {"_id": 0}).sort("priority", 1).to_list(1000)


@api_router.post("/approval-rules", response_model=ApprovalRule)
async def create_rule(payload: ApprovalRuleCreate):
    rule = ApprovalRule(**payload.model_dump())
    await db.approval_rules.insert_one(rule.model_dump())
    return rule


@api_router.put("/approval-rules/{rule_id}", response_model=ApprovalRule)
async def update_rule(rule_id: str, payload: ApprovalRuleCreate):
    await db.approval_rules.update_one({"id": rule_id}, {"$set": payload.model_dump()})
    return await db.approval_rules.find_one({"id": rule_id}, {"_id": 0})


@api_router.delete("/approval-rules/{rule_id}")
async def delete_rule(rule_id: str):
    await db.approval_rules.delete_one({"id": rule_id})
    return {"ok": True}


async def find_matching_rule(amount: float, department: str, category: str) -> Optional[Dict[str, Any]]:
    rules = await db.approval_rules.find({"active": True}, {"_id": 0}).sort("priority", 1).to_list(1000)
    for r in rules:
        if amount < r.get("min_amount", 0) or amount > r.get("max_amount", 999999999):
            continue
        scope = r.get("scope", "ALL")
        if scope == "DEPARTMENT" and (r.get("scope_value") or "").lower() != (department or "").lower():
            continue
        if scope == "CATEGORY" and (r.get("scope_value") or "").lower() != (category or "").lower():
            continue
        return r
    return None


# ============= BUDGETS =============
@api_router.get("/budgets", response_model=List[Budget])
async def list_budgets():
    return await db.budgets.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/budgets", response_model=Budget)
async def create_budget(payload: BudgetCreate):
    b = Budget(**payload.model_dump())
    await db.budgets.insert_one(b.model_dump())
    return b


@api_router.put("/budgets/{budget_id}", response_model=Budget)
async def update_budget(budget_id: str, payload: BudgetCreate):
    await db.budgets.update_one({"id": budget_id}, {"$set": payload.model_dump()})
    return await db.budgets.find_one({"id": budget_id}, {"_id": 0})


@api_router.delete("/budgets/{budget_id}")
async def delete_budget(budget_id: str):
    await db.budgets.delete_one({"id": budget_id})
    return {"ok": True}


def period_match(created_at: str, period: str, period_label: str) -> bool:
    try:
        d = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
    except Exception:
        return False
    if period == "MONTHLY":
        return d.strftime("%Y-%m") == period_label
    if period == "QUARTERLY":
        q = (d.month - 1) // 3 + 1
        return f"{d.year}-Q{q}" == period_label
    if period == "YEARLY":
        return str(d.year) == period_label
    return False


async def budget_utilization(budget: Dict[str, Any]) -> Dict[str, Any]:
    """Compute used amount from POs that match the budget scope/period."""
    pos = await db.pos.find({"status": {"$ne": "CANCELLED"}}, {"_id": 0}).to_list(5000)
    items_lookup = {i["id"]: i for i in await db.items.find({}, {"_id": 0}).to_list(5000)}
    used = 0.0
    for po in pos:
        if not period_match(po.get("created_at", ""), budget["period"], budget["period_label"]):
            continue
        scope = budget["scope"]
        sval = budget["scope_value"]
        # PR backref to know department/cost_center
        pr = None
        if po.get("pr_ref"):
            pr = await db.prs.find_one({"id": po["pr_ref"]}, {"_id": 0})
        if scope == "DEPARTMENT":
            if not pr or (pr.get("department") or "").lower() != sval.lower():
                continue
            used += float(po.get("total_amount", 0))
        elif scope == "COST_CENTER":
            if not pr or (pr.get("cost_center") or "").lower() != sval.lower():
                continue
            used += float(po.get("total_amount", 0))
        elif scope == "CATEGORY":
            for it in po.get("items", []):
                cat = items_lookup.get(it.get("item_id"), {}).get("category", "")
                if cat.lower() == sval.lower():
                    used += float(it.get("total", 0))
    return {"used": used, "limit": float(budget["amount"]), "remaining": float(budget["amount"]) - used,
            "utilization_pct": (used / float(budget["amount"]) * 100) if budget["amount"] else 0}


@api_router.get("/budgets/{budget_id}/utilization")
async def get_budget_utilization(budget_id: str):
    b = await db.budgets.find_one({"id": budget_id}, {"_id": 0})
    if not b: raise HTTPException(404, "Budget not found")
    util = await budget_utilization(b)
    return {**b, **util}


@api_router.get("/budgets-with-utilization")
async def list_budgets_with_utilization():
    budgets = await db.budgets.find({}, {"_id": 0}).to_list(1000)
    out = []
    for b in budgets:
        util = await budget_utilization(b)
        out.append({**b, **util})
    return out


async def check_budget_for_pr(pr_data: Dict[str, Any]) -> Dict[str, Any]:
    """Check budget impact of this PR's amount."""
    amount = float(pr_data.get("total_amount", 0))
    dept = pr_data.get("department", "")
    now = datetime.now(timezone.utc)
    monthly_label = now.strftime("%Y-%m")
    # find an applicable monthly DEPARTMENT budget
    b = await db.budgets.find_one(
        {"scope": "DEPARTMENT", "scope_value": dept, "period": "MONTHLY", "period_label": monthly_label},
        {"_id": 0}
    )
    if not b:
        return {"applicable": False, "message": "No budget configured for this department/period"}
    util = await budget_utilization(b)
    after = util["used"] + amount
    return {
        "applicable": True,
        "budget_id": b["id"],
        "budget_name": b["name"],
        "limit": util["limit"],
        "used_before": util["used"],
        "used_after": after,
        "remaining_after": util["limit"] - after,
        "exceeds": after > util["limit"],
    }


# ============= PR =============
@api_router.get("/prs", response_model=List[PR])
async def list_prs():
    return await db.prs.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/prs", response_model=PR)
async def create_pr(payload: PRCreate):
    data = payload.model_dump()
    totals = enrich_line_items(data["items"])
    bcheck = await check_budget_for_pr({**data, "total_amount": totals["total"]})
    pr = PR(**data, pr_no=await next_seq("PR"),
            subtotal=totals["subtotal"], tax_total=totals["tax_total"],
            total_amount=totals["total"], budget_check=bcheck)
    await db.prs.insert_one(pr.model_dump())
    if pr.mr_ref:
        await db.mrs.update_one({"id": pr.mr_ref}, {"$set": {"status": "CONVERTED"}})
    await audit_log("PR", pr.id, pr.pr_no, "CREATE", pr.requester, "", "DRAFT",
                    metadata={"total": pr.total_amount, "currency": pr.currency})
    return pr


@api_router.get("/prs/{pr_id}", response_model=PR)
async def get_pr(pr_id: str):
    doc = await db.prs.find_one({"id": pr_id}, {"_id": 0})
    if not doc: raise HTTPException(404, "PR not found")
    return doc


@api_router.post("/prs/{pr_id}/submit", response_model=PR)
async def submit_pr(pr_id: str):
    pr = await db.prs.find_one({"id": pr_id}, {"_id": 0})
    if not pr: raise HTTPException(404, "PR not found")
    if pr["status"] not in ("DRAFT", "REJECTED"):
        raise HTTPException(400, f"Cannot submit PR in status {pr['status']}")
    rule = await find_matching_rule(pr["total_amount"], pr.get("department", ""), pr.get("category", ""))
    approvals = []
    rule_id = None
    if rule:
        rule_id = rule["id"]
        for idx, st in enumerate(rule.get("stages", [])):
            approvals.append({
                "stage_idx": idx, "role": st.get("role", ""),
                "approver_name": st.get("approver_name", ""),
                "status": "PENDING", "comment": "", "decided_at": "",
            })
    if not approvals:
        approvals = [{"stage_idx": 0, "role": "Approver", "approver_name": "", "status": "PENDING", "comment": "", "decided_at": ""}]
    await db.prs.update_one(
        {"id": pr_id},
        {"$set": {"status": "SUBMITTED", "approvals": approvals, "current_stage": 0, "rule_id": rule_id}}
    )
    await audit_log("PR", pr_id, pr["pr_no"], "SUBMIT", pr.get("requester", ""),
                    pr["status"], "SUBMITTED", metadata={"rule_id": rule_id, "stages": len(approvals)})
    return await db.prs.find_one({"id": pr_id}, {"_id": 0})


@api_router.post("/prs/{pr_id}/decide", response_model=PR)
async def decide_pr(pr_id: str, payload: PRDecision):
    pr = await db.prs.find_one({"id": pr_id}, {"_id": 0})
    if not pr: raise HTTPException(404, "PR not found")
    if pr["status"] != "SUBMITTED":
        raise HTTPException(400, f"Cannot decide on PR in status {pr['status']}")
    cur = pr.get("current_stage", 0)
    approvals = pr.get("approvals", [])
    if cur >= len(approvals):
        raise HTTPException(400, "No pending stage")
    approvals[cur]["status"] = "APPROVED" if payload.decision == "APPROVE" else "REJECTED"
    approvals[cur]["approver_name"] = payload.approver_name or approvals[cur].get("approver_name", "")
    approvals[cur]["comment"] = payload.comment
    approvals[cur]["decided_at"] = now_iso()
    new_status = pr["status"]
    new_stage = cur
    if payload.decision == "REJECT":
        new_status = "REJECTED"
    else:
        new_stage = cur + 1
        if new_stage >= len(approvals):
            new_status = "APPROVED"
    await db.prs.update_one(
        {"id": pr_id},
        {"$set": {"approvals": approvals, "current_stage": new_stage, "status": new_status}}
    )
    await audit_log("PR", pr_id, pr["pr_no"],
                    f"STAGE_{payload.decision}", payload.approver_name,
                    "SUBMITTED", new_status, payload.comment,
                    metadata={"stage_idx": cur, "stage_role": approvals[cur].get("role")})
    return await db.prs.find_one({"id": pr_id}, {"_id": 0})


# Legacy status patch retained for compatibility
@api_router.patch("/prs/{pr_id}/status", response_model=PR)
async def update_pr_status(pr_id: str, payload: StatusUpdate):
    await db.prs.update_one({"id": pr_id}, {"$set": {"status": payload.status}})
    return await db.prs.find_one({"id": pr_id}, {"_id": 0})


@api_router.delete("/prs/{pr_id}")
async def delete_pr(pr_id: str):
    await db.prs.delete_one({"id": pr_id})
    return {"ok": True}


# ============= RFQ =============
@api_router.get("/rfqs", response_model=List[RFQ])
async def list_rfqs():
    return await db.rfqs.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/rfqs", response_model=RFQ)
async def create_rfq(payload: RFQCreate):
    rfq = RFQ(**payload.model_dump(), rfq_no=await next_seq("RFQ"))
    await db.rfqs.insert_one(rfq.model_dump())
    if rfq.pr_ref:
        await db.prs.update_one({"id": rfq.pr_ref}, {"$set": {"status": "RFQ_ISSUED"}})
    return rfq


@api_router.get("/rfqs/{rfq_id}", response_model=RFQ)
async def get_rfq(rfq_id: str):
    doc = await db.rfqs.find_one({"id": rfq_id}, {"_id": 0})
    if not doc: raise HTTPException(404, "RFQ not found")
    return doc


@api_router.post("/rfqs/{rfq_id}/quotes", response_model=RFQ)
async def submit_quote(rfq_id: str, payload: QuoteSubmit):
    rfq = await db.rfqs.find_one({"id": rfq_id}, {"_id": 0})
    if not rfq: raise HTTPException(404, "RFQ not found")
    vendor = await db.vendors.find_one({"id": payload.vendor_id}, {"_id": 0})
    vendor_name = vendor["name"] if vendor else "Unknown"
    total = compute_total([i.model_dump() for i in payload.quoted_items])
    quote = VendorQuote(
        vendor_id=payload.vendor_id, vendor_name=vendor_name,
        quoted_items=payload.quoted_items, total_amount=total,
        lead_time_days=payload.lead_time_days, payment_terms=payload.payment_terms,
        notes=payload.notes, submitted_at=now_iso(),
    )
    quotes = [q for q in rfq.get("quotes", []) if q.get("vendor_id") != payload.vendor_id]
    quotes.append(quote.model_dump())
    await db.rfqs.update_one({"id": rfq_id}, {"$set": {"quotes": quotes, "status": "QUOTES_RECEIVED"}})
    return await db.rfqs.find_one({"id": rfq_id}, {"_id": 0})


@api_router.post("/rfqs/{rfq_id}/award")
async def award_rfq(rfq_id: str, vendor_id: str):
    rfq = await db.rfqs.find_one({"id": rfq_id}, {"_id": 0})
    if not rfq: raise HTTPException(404, "RFQ not found")
    await db.rfqs.update_one({"id": rfq_id}, {"$set": {"selected_vendor_id": vendor_id, "status": "AWARDED"}})
    vendor = await db.vendors.find_one({"id": vendor_id}, {"_id": 0})
    await audit_log("RFQ", rfq_id, rfq.get("rfq_no", ""), "AWARD",
                    rfq.get("issued_by", ""), rfq.get("status", ""), "AWARDED",
                    metadata={"vendor": vendor.get("name") if vendor else vendor_id})
    return {"ok": True}


@api_router.patch("/rfqs/{rfq_id}/status", response_model=RFQ)
async def update_rfq_status(rfq_id: str, payload: StatusUpdate):
    await db.rfqs.update_one({"id": rfq_id}, {"$set": {"status": payload.status}})
    return await db.rfqs.find_one({"id": rfq_id}, {"_id": 0})


@api_router.delete("/rfqs/{rfq_id}")
async def delete_rfq(rfq_id: str):
    await db.rfqs.delete_one({"id": rfq_id})
    return {"ok": True}


@api_router.post("/rfqs/{rfq_id}/send-emails")
async def send_rfq_emails(rfq_id: str):
    rfq = await db.rfqs.find_one({"id": rfq_id}, {"_id": 0})
    if not rfq: raise HTTPException(404, "RFQ not found")
    tmpl = await db.email_templates.find_one({"code": "RFQ_INVITE"}, {"_id": 0})
    if not tmpl: raise HTTPException(500, "RFQ_INVITE template not configured")
    results = []
    for vid in rfq.get("vendor_ids", []):
        vendor = await db.vendors.find_one({"id": vid}, {"_id": 0})
        if not vendor or not vendor.get("email"):
            results.append({"vendor_id": vid, "skipped": "no email"})
            continue
        token = secrets.token_urlsafe(24)
        expires = (datetime.now(timezone.utc) + timedelta(days=14)).isoformat()
        await db.vendor_sessions.insert_one({
            "id": new_id(), "vendor_id": vid, "token": token,
            "email": vendor["email"], "expires_at": expires, "used": False,
        })
        magic = f"{APP_BASE_URL}/vendor-portal?token={token}&rfq={rfq_id}"
        items_table = "<table style='width:100%; border-collapse:collapse; font-size:13px; margin:16px 0;'>"
        items_table += "<thead><tr style='background:#f9fafb;'><th style='padding:8px; border:1px solid #e5e7eb; text-align:left;'>Item</th><th style='padding:8px; border:1px solid #e5e7eb; text-align:right;'>Quantity</th></tr></thead><tbody>"
        for it in rfq.get("items", []):
            items_table += (
                f"<tr><td style='padding:8px;border:1px solid #e5e7eb;'>{it['item_name']}</td>"
                f"<td style='padding:8px;border:1px solid #e5e7eb;text-align:right;'>{it['quantity']} {it['uom']}</td></tr>"
            )
        items_table += "</tbody></table>"
        rendered = render_template(tmpl, {
            "vendor_name": vendor.get("name", ""),
            "rfq_no": rfq.get("rfq_no", ""),
            "rfq_title": rfq.get("title", ""),
            "deadline": rfq.get("deadline") or "TBD",
            "magic_link": magic,
            "items_table": items_table,
        })
        send = await send_email_safe(vendor["email"], rendered["subject"], rendered["body"])
        results.append({"vendor_id": vid, "vendor_name": vendor["name"], "email": vendor["email"], "result": send})
    await db.rfqs.update_one({"id": rfq_id}, {"$set": {"email_sent_at": now_iso(), "status": "SENT"}})
    await audit_log("RFQ", rfq_id, rfq.get("rfq_no", ""), "SEND_EMAILS",
                    rfq.get("issued_by", ""), rfq.get("status", ""), "SENT",
                    metadata={"recipients": len([r for r in results if "skipped" not in r])})
    return {"sent": results}


# ============= VENDOR PORTAL (Magic link) =============
@api_router.post("/vendor-portal/request-link")
async def request_vendor_link(vendor_id: str):
    vendor = await db.vendors.find_one({"id": vendor_id}, {"_id": 0})
    if not vendor: raise HTTPException(404, "Vendor not found")
    if not vendor.get("email"): raise HTTPException(400, "Vendor has no email")
    token = secrets.token_urlsafe(24)
    expires = (datetime.now(timezone.utc) + timedelta(days=14)).isoformat()
    await db.vendor_sessions.insert_one({
        "id": new_id(), "vendor_id": vendor_id, "token": token,
        "email": vendor["email"], "expires_at": expires, "used": False,
    })
    magic = f"{APP_BASE_URL}/vendor-portal?token={token}"
    tmpl = await db.email_templates.find_one({"code": "VENDOR_PORTAL"}, {"_id": 0})
    if tmpl:
        rendered = render_template(tmpl, {"vendor_name": vendor.get("name", ""), "magic_link": magic})
        res = await send_email_safe(vendor["email"], rendered["subject"], rendered["body"])
    else:
        res = await send_email_safe(vendor["email"], "PROCURIA Vendor Portal Access",
                                    f'<p>Open: <a href="{magic}">{magic}</a></p>')
    return {"sent": res, "magic_link": magic}


@api_router.get("/vendor-portal/verify")
async def verify_token(token: str):
    sess = await db.vendor_sessions.find_one({"token": token}, {"_id": 0})
    if not sess: raise HTTPException(401, "Invalid token")
    try:
        if datetime.fromisoformat(sess["expires_at"]) < datetime.now(timezone.utc):
            raise HTTPException(401, "Token expired")
    except Exception:
        pass
    vendor = await db.vendors.find_one({"id": sess["vendor_id"]}, {"_id": 0})
    if not vendor: raise HTTPException(404, "Vendor not found")
    return {"vendor": vendor, "session": sess}


@api_router.get("/vendor-portal/rfqs")
async def vendor_rfqs(token: str):
    sess = await db.vendor_sessions.find_one({"token": token}, {"_id": 0})
    if not sess: raise HTTPException(401, "Invalid token")
    rfqs = await db.rfqs.find({"vendor_ids": sess["vendor_id"]}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return {"vendor_id": sess["vendor_id"], "rfqs": rfqs}


@api_router.get("/vendor-portal/pos")
async def vendor_pos(token: str):
    sess = await db.vendor_sessions.find_one({"token": token}, {"_id": 0})
    if not sess: raise HTTPException(401, "Invalid token")
    pos = await db.pos.find({"vendor_id": sess["vendor_id"]}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return {"pos": pos}


# ============= PO =============
@api_router.get("/pos", response_model=List[PO])
async def list_pos():
    return await db.pos.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/pos", response_model=PO)
async def create_po(payload: POCreate):
    data = payload.model_dump()
    totals = enrich_line_items(data["items"])
    if not data.get("vendor_name"):
        v = await db.vendors.find_one({"id": data["vendor_id"]}, {"_id": 0})
        data["vendor_name"] = v["name"] if v else "Unknown"
    po = PO(**data, po_no=await next_seq("PO"),
            subtotal=totals["subtotal"], tax_total=totals["tax_total"],
            total_amount=totals["total"])
    await db.pos.insert_one(po.model_dump())
    if po.rfq_ref:
        await db.rfqs.update_one({"id": po.rfq_ref}, {"$set": {"status": "CLOSED"}})
    await audit_log("PO", po.id, po.po_no, "CREATE", po.issued_by, "", "DRAFT",
                    metadata={"vendor": po.vendor_name, "total": po.total_amount, "currency": po.currency})
    return po


@api_router.get("/pos/{po_id}/suggest-invoice")
async def suggest_invoice(po_id: str):
    po = await db.pos.find_one({"id": po_id}, {"_id": 0})
    if not po: raise HTTPException(404, "PO not found")
    # Aggregate accepted qty from GRNs
    grns = await db.grns.find({"po_ref": po_id}, {"_id": 0}).to_list(1000)
    accepted_map: Dict[str, float] = {}
    for g in grns:
        for it in g.get("items", []):
            accepted_map[it["item_id"]] = accepted_map.get(it["item_id"], 0) + float(it.get("accepted_qty", 0))

    # Already-invoiced qty
    invoices = await db.invoices.find({"po_ref": po_id, "status": {"$ne": "MISMATCH"}}, {"_id": 0}).to_list(1000)
    invoiced_map: Dict[str, float] = {}
    for inv in invoices:
        for it in inv.get("items", []):
            invoiced_map[it["item_id"]] = invoiced_map.get(it["item_id"], 0) + float(it.get("quantity", 0))

    # Build suggested invoice lines: invoice billable = min(accepted, ordered) - already invoiced
    suggested = []
    can_invoice = False
    for po_it in po.get("items", []):
        ordered = float(po_it.get("quantity", 0))
        accepted = accepted_map.get(po_it["item_id"], 0)
        invoiced = invoiced_map.get(po_it["item_id"], 0)
        billable = max(min(accepted, ordered) - invoiced, 0)
        if billable > 0:
            can_invoice = True
        suggested.append({
            **po_it,
            "quantity": billable,
            "tax_rate": po_it.get("tax_rate", 0),
        })
    enrich_line_items(suggested)
    return {
        "po_id": po_id, "po_no": po.get("po_no"),
        "vendor_id": po.get("vendor_id"), "vendor_name": po.get("vendor_name"),
        "currency": po.get("currency", "USD"),
        "can_invoice": can_invoice,
        "suggested_items": suggested,
        "grn_count": len(grns), "invoice_count": len(invoices),
    }


@api_router.get("/pos/{po_id}", response_model=PO)
async def get_po(po_id: str):
    doc = await db.pos.find_one({"id": po_id}, {"_id": 0})
    if not doc: raise HTTPException(404, "PO not found")
    return doc


@api_router.patch("/pos/{po_id}/status", response_model=PO)
async def update_po_status(po_id: str, payload: StatusUpdate):
    po = await db.pos.find_one({"id": po_id}, {"_id": 0})
    if not po: raise HTTPException(404, "PO not found")
    await db.pos.update_one({"id": po_id}, {"$set": {"status": payload.status}})
    await audit_log("PO", po_id, po["po_no"], "STATUS_CHANGE", "",
                    po.get("status", ""), payload.status, payload.comment)
    return await db.pos.find_one({"id": po_id}, {"_id": 0})


@api_router.delete("/pos/{po_id}")
async def delete_po(po_id: str):
    await db.pos.delete_one({"id": po_id})
    return {"ok": True}


# ============= GRN =============
@api_router.get("/grns", response_model=List[GRN])
async def list_grns():
    return await db.grns.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/grns", response_model=GRN)
async def create_grn(payload: GRNCreate):
    po = await db.pos.find_one({"id": payload.po_ref}, {"_id": 0})
    if not po: raise HTTPException(404, "PO not found")
    data = payload.model_dump()
    grn = GRN(
        **data, grn_no=await next_seq("GRN"),
        po_no=po.get("po_no", ""), vendor_id=po.get("vendor_id", ""),
        vendor_name=po.get("vendor_name", ""),
    )
    await db.grns.insert_one(grn.model_dump())
    total_ordered = sum(float(i.get("quantity", 0)) for i in po.get("items", []))
    received_total = 0
    all_grns = await db.grns.find({"po_ref": payload.po_ref}, {"_id": 0}).to_list(1000)
    for g in all_grns:
        for it in g.get("items", []):
            received_total += float(it.get("received_qty", 0))
    new_status = "RECEIVED" if received_total >= total_ordered else "PARTIALLY_RECEIVED"
    await db.pos.update_one({"id": payload.po_ref}, {"$set": {"status": new_status}})
    await audit_log("GRN", grn.id, grn.grn_no, "CREATE", grn.received_by, "", "RECEIVED",
                    metadata={"po_no": grn.po_no, "items": len(grn.items)})
    await audit_log("PO", po["id"], po["po_no"], "STATUS_CHANGE", grn.received_by,
                    po.get("status", ""), new_status, metadata={"via": "GRN", "grn_no": grn.grn_no})
    return grn


@api_router.get("/grns/{grn_id}", response_model=GRN)
async def get_grn(grn_id: str):
    doc = await db.grns.find_one({"id": grn_id}, {"_id": 0})
    if not doc: raise HTTPException(404, "GRN not found")
    return doc


@api_router.delete("/grns/{grn_id}")
async def delete_grn(grn_id: str):
    await db.grns.delete_one({"id": grn_id})
    return {"ok": True}


# ============= INVOICES & THREE-WAY MATCHING =============
@api_router.get("/invoices", response_model=List[Invoice])
async def list_invoices():
    return await db.invoices.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/invoices", response_model=Invoice)
async def create_invoice(payload: InvoiceCreate):
    po = await db.pos.find_one({"id": payload.po_ref}, {"_id": 0})
    if not po: raise HTTPException(404, "PO not found")
    data = payload.model_dump()
    totals = enrich_line_items(data["items"])
    inv_currency = data.pop("currency", None) or po.get("currency", "USD")
    inv = Invoice(
        **data, subtotal=totals["subtotal"], tax_total=totals["tax_total"],
        total_amount=totals["total"],
        po_no=po.get("po_no", ""), vendor_id=po.get("vendor_id", ""),
        vendor_name=po.get("vendor_name", ""),
        currency=inv_currency,
    )
    await db.invoices.insert_one(inv.model_dump())
    await audit_log("INVOICE", inv.id, inv.invoice_no, "CREATE", "", "", "PENDING",
                    metadata={"po_no": inv.po_no, "total": inv.total_amount})
    # Auto-run match
    try:
        await match_invoice(inv.id)
        inv = Invoice(**(await db.invoices.find_one({"id": inv.id}, {"_id": 0})))
    except Exception:
        logging.exception("auto-match failed")
    return inv


@api_router.get("/invoices/{inv_id}", response_model=Invoice)
async def get_invoice(inv_id: str):
    doc = await db.invoices.find_one({"id": inv_id}, {"_id": 0})
    if not doc: raise HTTPException(404, "Invoice not found")
    return doc


@api_router.post("/invoices/{inv_id}/match")
async def match_invoice(inv_id: str, tolerance_pct: float = 5.0):
    inv = await db.invoices.find_one({"id": inv_id}, {"_id": 0})
    if not inv: raise HTTPException(404, "Invoice not found")
    po = await db.pos.find_one({"id": inv["po_ref"]}, {"_id": 0})
    if not po: raise HTTPException(404, "Linked PO not found")
    grns = await db.grns.find({"po_ref": inv["po_ref"]}, {"_id": 0}).to_list(1000)

    received_map: Dict[str, float] = {}
    for g in grns:
        for ri in g.get("items", []):
            received_map[ri["item_id"]] = received_map.get(ri["item_id"], 0) + float(ri.get("accepted_qty", 0))

    po_items = {p["item_id"]: p for p in po.get("items", [])}
    lines = []
    overall_match = True
    for inv_item in inv.get("items", []):
        po_it = po_items.get(inv_item["item_id"], {})
        po_qty = float(po_it.get("quantity", 0))
        po_price = float(po_it.get("unit_price", 0))
        grn_qty = received_map.get(inv_item["item_id"], 0)
        inv_qty = float(inv_item.get("quantity", 0))
        inv_price = float(inv_item.get("unit_price", 0))
        qty_match_po = abs(inv_qty - po_qty) <= max(po_qty * tolerance_pct / 100, 0)
        qty_match_grn = grn_qty > 0 and abs(inv_qty - grn_qty) <= max(grn_qty * tolerance_pct / 100, 0)
        price_match = abs(inv_price - po_price) <= max(po_price * tolerance_pct / 100, 0)
        line_match = qty_match_po and qty_match_grn and price_match
        if not line_match: overall_match = False
        lines.append({
            "item_id": inv_item["item_id"], "item_name": inv_item.get("item_name"),
            "po_qty": po_qty, "grn_qty": grn_qty, "invoice_qty": inv_qty,
            "po_price": po_price, "invoice_price": inv_price,
            "qty_match_po": qty_match_po, "qty_match_grn": qty_match_grn,
            "price_match": price_match, "match": line_match,
        })

    po_total = float(po.get("total_amount", 0))
    inv_total = float(inv.get("total_amount", 0))
    total_match = abs(inv_total - po_total) <= max(po_total * tolerance_pct / 100, 0.01)

    result = {
        "matched_at": now_iso(), "tolerance_pct": tolerance_pct,
        "po_total": po_total, "invoice_total": inv_total, "total_match": total_match,
        "overall_match": overall_match and total_match, "lines": lines,
    }
    new_status = "MATCHED" if result["overall_match"] else "MISMATCH"
    await db.invoices.update_one(
        {"id": inv_id},
        {"$set": {"match_result": result, "matched_at": now_iso(), "status": new_status}}
    )
    await audit_log("INVOICE", inv_id, inv["invoice_no"], "MATCH", "",
                    inv.get("status", ""), new_status,
                    metadata={"overall_match": result["overall_match"], "tolerance_pct": tolerance_pct})
    return {**result, "status": new_status}


@api_router.patch("/invoices/{inv_id}/pay")
async def pay_invoice(inv_id: str):
    inv = await db.invoices.find_one({"id": inv_id}, {"_id": 0})
    if not inv: raise HTTPException(404, "Invoice not found")
    await db.invoices.update_one({"id": inv_id}, {"$set": {"status": "PAID"}})
    await audit_log("INVOICE", inv_id, inv["invoice_no"], "PAY", "",
                    inv.get("status", ""), "PAID")
    return {"ok": True}


@api_router.delete("/invoices/{inv_id}")
async def delete_invoice(inv_id: str):
    await db.invoices.delete_one({"id": inv_id})
    return {"ok": True}


# ============= PDF EXPORT =============
def _build_doc_pdf(title: str, doc_no: str, header_rows: List[List[str]], items: List[List[str]],
                   totals_label: str, totals_value: str) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib import colors
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
    from reportlab.lib.units import mm

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18*mm, rightMargin=18*mm, topMargin=18*mm, bottomMargin=18*mm)
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="Brand", fontName="Helvetica-Bold", fontSize=20, textColor=colors.HexColor("#0f172a"), spaceAfter=4))
    styles.add(ParagraphStyle(name="Tiny", fontName="Helvetica", fontSize=8, textColor=colors.HexColor("#64748b"), spaceAfter=12))
    styles.add(ParagraphStyle(name="DocTitle", fontName="Helvetica-Bold", fontSize=14, textColor=colors.HexColor("#002FA7"), spaceAfter=6))
    elements = []
    elements.append(Paragraph("PROCURIA", styles["Brand"]))
    elements.append(Paragraph("PROCUREMENT SUITE", styles["Tiny"]))
    elements.append(Paragraph(f"{title} · {doc_no}", styles["DocTitle"]))
    elements.append(Spacer(1, 6))

    # Header table
    if header_rows:
        ht = Table(header_rows, colWidths=[40*mm, 60*mm, 30*mm, 50*mm])
        ht.setStyle(TableStyle([
            ("FONT", (0, 0), (-1, -1), "Helvetica", 9),
            ("FONT", (0, 0), (0, -1), "Helvetica-Bold", 9),
            ("FONT", (2, 0), (2, -1), "Helvetica-Bold", 9),
            ("TEXTCOLOR", (0, 0), (0, -1), colors.HexColor("#64748b")),
            ("TEXTCOLOR", (2, 0), (2, -1), colors.HexColor("#64748b")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ]))
        elements.append(ht)
        elements.append(Spacer(1, 12))

    if items:
        data = [items[0]] + items[1:]
        t = Table(data, repeatRows=1, colWidths=[20*mm, 70*mm, 20*mm, 18*mm, 28*mm, 28*mm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f1f5f9")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
            ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 8),
            ("FONT", (0, 1), (-1, -1), "Helvetica", 9),
            ("LINEBELOW", (0, 0), (-1, 0), 0.6, colors.HexColor("#0f172a")),
            ("LINEBELOW", (0, 1), (-1, -1), 0.3, colors.HexColor("#e5e7eb")),
            ("ALIGN", (2, 1), (-1, -1), "RIGHT"),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ]))
        elements.append(t)
        elements.append(Spacer(1, 14))

    if totals_label:
        tt = Table([[totals_label, totals_value]], colWidths=[140*mm, 40*mm])
        tt.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#0f172a")),
            ("TEXTCOLOR", (0, 0), (-1, -1), colors.white),
            ("FONT", (0, 0), (-1, -1), "Helvetica-Bold", 11),
            ("ALIGN", (1, 0), (1, 0), "RIGHT"),
            ("LEFTPADDING", (0, 0), (-1, -1), 10),
            ("RIGHTPADDING", (0, 0), (-1, -1), 10),
            ("TOPPADDING", (0, 0), (-1, -1), 8),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ]))
        elements.append(tt)

    elements.append(Spacer(1, 24))
    elements.append(Paragraph("Generated by PROCURIA · This is a system-generated document.",
                              ParagraphStyle(name="Footer", fontName="Helvetica-Oblique", fontSize=8,
                                             textColor=colors.HexColor("#94a3b8"))))
    doc.build(elements)
    return buf.getvalue()


@api_router.get("/pos/{po_id}/pdf")
async def po_pdf(po_id: str):
    po = await db.pos.find_one({"id": po_id}, {"_id": 0})
    if not po: raise HTTPException(404, "PO not found")
    headers = [
        ["Vendor", po.get("vendor_name", ""), "PO Date", po.get("created_at", "")[:10]],
        ["Issued By", po.get("issued_by", ""), "Expected", po.get("expected_delivery", "")],
        ["Payment", po.get("payment_terms", ""), "Status", po.get("status", "")],
        ["Delivery Address", po.get("delivery_address", ""), "", ""],
    ]
    items = [["Code", "Item", "Qty", "UoM", "Unit Price", "Line Total"]]
    for it in po.get("items", []):
        items.append([
            it.get("item_code", ""), it.get("item_name", ""),
            f"{it.get('quantity')}", it.get("uom", ""),
            f"${it.get('unit_price', 0):,.2f}", f"${it.get('total', 0):,.2f}",
        ])
    pdf = _build_doc_pdf("PURCHASE ORDER", po.get("po_no", ""), headers, items,
                          "TOTAL", f"${po.get('total_amount', 0):,.2f}")
    return StreamingResponse(io.BytesIO(pdf), media_type="application/pdf",
                             headers={"Content-Disposition": f'inline; filename="{po.get("po_no")}.pdf"'})


@api_router.get("/grns/{grn_id}/pdf")
async def grn_pdf(grn_id: str):
    grn = await db.grns.find_one({"id": grn_id}, {"_id": 0})
    if not grn: raise HTTPException(404, "GRN not found")
    headers = [
        ["PO No.", grn.get("po_no", ""), "GRN Date", grn.get("received_date", "")[:10]],
        ["Vendor", grn.get("vendor_name", ""), "Received By", grn.get("received_by", "")],
        ["Condition", grn.get("overall_condition", ""), "Invoice", grn.get("invoice_no", "")],
        ["Notes", grn.get("notes", ""), "Status", grn.get("status", "")],
    ]
    items = [["Item", "Ordered", "Received", "Accepted", "Rejected", "Remarks"]]
    for it in grn.get("items", []):
        items.append([
            it.get("item_name", ""), f"{it.get('ordered_qty')}", f"{it.get('received_qty')}",
            f"{it.get('accepted_qty')}", f"{it.get('rejected_qty')}", it.get("remarks", ""),
        ])
    pdf = _build_doc_pdf("GOODS RECEIPT NOTE", grn.get("grn_no", ""), headers, items, "", "")
    return StreamingResponse(io.BytesIO(pdf), media_type="application/pdf",
                             headers={"Content-Disposition": f'inline; filename="{grn.get("grn_no")}.pdf"'})


# ============= DASHBOARD =============
@api_router.get("/dashboard/stats")
async def dashboard_stats():
    mrs = await db.mrs.find({}, {"_id": 0}).to_list(1000)
    prs = await db.prs.find({}, {"_id": 0}).to_list(1000)
    rfqs = await db.rfqs.find({}, {"_id": 0}).to_list(1000)
    pos = await db.pos.find({}, {"_id": 0}).to_list(1000)
    grns = await db.grns.find({}, {"_id": 0}).to_list(1000)
    vendors = await db.vendors.find({}, {"_id": 0}).to_list(1000)
    items = await db.items.find({}, {"_id": 0}).to_list(1000)
    invoices = await db.invoices.find({}, {"_id": 0}).to_list(1000)

    total_spend = sum(p.get("total_amount", 0) for p in pos)
    pending_approvals = len([p for p in prs if p.get("status") == "SUBMITTED"])
    open_rfqs = len([r for r in rfqs if r.get("status") in ["SENT", "QUOTES_RECEIVED"]])
    pending_receipts = len([p for p in pos if p.get("status") in ["APPROVED", "SENT", "PARTIALLY_RECEIVED"]])

    spend_by_category: Dict[str, float] = {}
    for po in pos:
        for it in po.get("items", []):
            cat = "General"
            item = next((i for i in items if i.get("id") == it.get("item_id")), None)
            if item: cat = item.get("category", "General")
            spend_by_category[cat] = spend_by_category.get(cat, 0) + float(it.get("total", 0))

    spend_by_vendor: Dict[str, float] = {}
    for po in pos:
        v = po.get("vendor_name", "Unknown")
        spend_by_vendor[v] = spend_by_vendor.get(v, 0) + float(po.get("total_amount", 0))
    top_vendors = sorted(spend_by_vendor.items(), key=lambda x: -x[1])[:5]

    pr_status: Dict[str, int] = {}
    for p in prs:
        s = p.get("status", "DRAFT")
        pr_status[s] = pr_status.get(s, 0) + 1

    return {
        "counts": {"mrs": len(mrs), "prs": len(prs), "rfqs": len(rfqs), "pos": len(pos),
                   "grns": len(grns), "vendors": len(vendors), "items": len(items), "invoices": len(invoices)},
        "total_spend": total_spend, "pending_approvals": pending_approvals,
        "open_rfqs": open_rfqs, "pending_receipts": pending_receipts,
        "spend_by_category": [{"name": k, "value": v} for k, v in spend_by_category.items()],
        "top_vendors": [{"name": k, "value": v} for k, v in top_vendors],
        "pr_status": [{"name": k, "value": v} for k, v in pr_status.items()],
    }


# ============= AI =============
@api_router.post("/ai/chat")
async def ai_chat(payload: AIMessage):
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        api_key = os.environ.get("EMERGENT_LLM_KEY")
        if not api_key: raise HTTPException(500, "EMERGENT_LLM_KEY not configured")

        ctx_parts = []
        if payload.context: ctx_parts.append(payload.context)
        vendor_count = await db.vendors.count_documents({})
        pr_pending = await db.prs.count_documents({"status": "SUBMITTED"})
        po_count = await db.pos.count_documents({})
        ctx_parts.append(f"System has {vendor_count} vendors, {pr_pending} PRs awaiting approval, {po_count} POs.")

        chat = LlmChat(
            api_key=api_key, session_id="procurement-assistant",
            system_message=("You are a senior procurement assistant for an enterprise. "
                            "Help with vendor selection, RFQ analysis, PR approvals, spend optimization, "
                            "and procurement best practices. Be concise, professional and actionable. "
                            "Context: " + " ".join(ctx_parts)),
        ).with_model("openai", "gpt-5.1")
        response = await chat.send_message(UserMessage(text=payload.message))
        return {"reply": response}
    except Exception as e:
        logging.exception("AI chat error")
        raise HTTPException(500, f"AI error: {str(e)}")


# ============= SEED =============
@api_router.post("/seed")
async def seed_data():
    for col in ["items", "vendors", "mrs", "prs", "rfqs", "pos", "grns",
                "counters", "approval_rules", "budgets", "invoices", "vendor_sessions",
                "audit_log", "email_templates"]:
        await db[col].delete_many({})

    # Seed email templates first
    for t in DEFAULT_TEMPLATES:
        tmpl = EmailTemplate(**t)
        await db.email_templates.insert_one(tmpl.model_dump())

    sample_items = [
        {"code": "ITM-LAP01", "name": "Dell Latitude 5440 Laptop", "category": "IT Hardware", "uom": "EA", "unit_price": 1200, "stock": 25, "description": "14-inch business laptop"},
        {"code": "ITM-MON01", "name": "Dell 27-inch Monitor", "category": "IT Hardware", "uom": "EA", "unit_price": 320, "stock": 40, "description": "QHD IPS Monitor"},
        {"code": "ITM-CHR01", "name": "Ergonomic Office Chair", "category": "Furniture", "uom": "EA", "unit_price": 450, "stock": 15, "description": "Mesh back, lumbar support"},
        {"code": "ITM-PAP01", "name": "A4 Paper Ream", "category": "Stationery", "uom": "REAM", "unit_price": 8, "stock": 200, "description": "500 sheets, 80gsm"},
        {"code": "ITM-PRT01", "name": "HP LaserJet Pro Printer", "category": "IT Hardware", "uom": "EA", "unit_price": 280, "stock": 6, "description": "Wireless mono laser"},
        {"code": "ITM-DSK01", "name": "Standing Desk", "category": "Furniture", "uom": "EA", "unit_price": 720, "stock": 8, "description": "Electric height-adjustable"},
        {"code": "ITM-CBL01", "name": "USB-C Cable 2m", "category": "Accessories", "uom": "EA", "unit_price": 15, "stock": 100, "description": "100W PD compliant"},
        {"code": "ITM-SAF01", "name": "Safety Helmet", "category": "Safety", "uom": "EA", "unit_price": 35, "stock": 50, "description": "ANSI Z89.1 compliant"},
    ]
    items_full = []
    for s in sample_items:
        item = Item(**s); items_full.append(item)
        await db.items.insert_one(item.model_dump())

    sample_vendors = [
        {"code": "V-ACME", "name": "Acme Office Supplies", "email": "sales@acme.com", "phone": "+1-555-0101", "address": "100 Industrial Park, Boston MA", "category": "Office", "rating": 4.6},
        {"code": "V-TECHN", "name": "TechNova Distributors", "email": "orders@technova.io", "phone": "+1-555-0102", "address": "44 Silicon Way, San Jose CA", "category": "IT Hardware", "rating": 4.8},
        {"code": "V-FURNI", "name": "FurnitureCraft Pro", "email": "b2b@furnicraft.com", "phone": "+1-555-0103", "address": "20 Maple Road, Chicago IL", "category": "Furniture", "rating": 4.3},
        {"code": "V-OFCMX", "name": "OfficeMax Wholesale", "email": "wholesale@ofcmx.com", "phone": "+1-555-0104", "address": "8 Commerce St, Dallas TX", "category": "Office", "rating": 4.1},
        {"code": "V-SAFEG", "name": "SafeGuard Industries", "email": "team@safeguard.com", "phone": "+1-555-0105", "address": "12 Harbor Blvd, Seattle WA", "category": "Safety", "rating": 4.5},
    ]
    vendors_full = []
    for s in sample_vendors:
        v = Vendor(**s); vendors_full.append(v)
        await db.vendors.insert_one(v.model_dump())

    # Default approval rules
    rules = [
        {"name": "Tier 1 — Up to $5,000", "scope": "ALL", "min_amount": 0, "max_amount": 5000,
         "stages": [{"role": "Approver", "approver_name": "Michael Chen"}], "priority": 10},
        {"name": "Tier 2 — $5,001 to $50,000", "scope": "ALL", "min_amount": 5000.01, "max_amount": 50000,
         "stages": [{"role": "Approver", "approver_name": "Michael Chen"},
                    {"role": "Department Head", "approver_name": "Diana Wu"}], "priority": 20},
        {"name": "Tier 3 — $50,001 to $250,000", "scope": "ALL", "min_amount": 50000.01, "max_amount": 250000,
         "stages": [{"role": "Approver", "approver_name": "Michael Chen"},
                    {"role": "Department Head", "approver_name": "Diana Wu"},
                    {"role": "Finance", "approver_name": "Priya Patel"}], "priority": 30},
        {"name": "Tier 4 — Above $250,000", "scope": "ALL", "min_amount": 250000.01, "max_amount": 999999999,
         "stages": [{"role": "Approver", "approver_name": "Michael Chen"},
                    {"role": "Department Head", "approver_name": "Diana Wu"},
                    {"role": "Finance", "approver_name": "Priya Patel"},
                    {"role": "CFO", "approver_name": "Robert King"}], "priority": 40},
    ]
    for r in rules:
        rule = ApprovalRule(**r)
        await db.approval_rules.insert_one(rule.model_dump())

    # Sample budgets
    now = datetime.now(timezone.utc)
    sample_budgets = [
        {"name": "Engineering Monthly", "scope": "DEPARTMENT", "scope_value": "Engineering",
         "period": "MONTHLY", "period_label": now.strftime("%Y-%m"), "amount": 25000},
        {"name": "Operations Monthly", "scope": "DEPARTMENT", "scope_value": "Operations",
         "period": "MONTHLY", "period_label": now.strftime("%Y-%m"), "amount": 15000},
        {"name": "IT Hardware Quarterly", "scope": "CATEGORY", "scope_value": "IT Hardware",
         "period": "QUARTERLY", "period_label": f"{now.year}-Q{(now.month - 1) // 3 + 1}", "amount": 60000},
    ]
    for b in sample_budgets:
        await db.budgets.insert_one(Budget(**b).model_dump())

    # Sample MR
    mr_items = [
        LineItem(item_id=items_full[0].id, item_code=items_full[0].code, item_name=items_full[0].name, quantity=5, uom="EA", unit_price=1200, total=6000),
        LineItem(item_id=items_full[1].id, item_code=items_full[1].code, item_name=items_full[1].name, quantity=5, uom="EA", unit_price=320, total=1600),
    ]
    mr = MR(mr_no=await next_seq("MR"), title="New Hire Equipment Q1", requester="Sarah Johnson", department="Engineering", priority="HIGH", required_by="2026-03-15", items=[i.model_dump() for i in mr_items], status="APPROVED")
    await db.mrs.insert_one(mr.model_dump())

    # Sample PR
    pr = PR(pr_no=await next_seq("PR"), mr_ref=mr.id, title="Engineering Workstations",
            requester="Sarah Johnson", department="Engineering", category="IT Hardware",
            items=[i.model_dump() for i in mr_items], total_amount=7600, status="APPROVED")
    await db.prs.insert_one(pr.model_dump())

    # Sample RFQ
    rfq = RFQ(
        rfq_no=await next_seq("RFQ"), pr_ref=pr.id, title="Workstation Procurement RFQ",
        issued_by="Priya Patel", deadline="2026-02-28",
        vendor_ids=[vendors_full[1].id, vendors_full[3].id],
        items=[i.model_dump() for i in mr_items],
        quotes=[
            VendorQuote(vendor_id=vendors_full[1].id, vendor_name=vendors_full[1].name,
                quoted_items=[
                    LineItem(item_id=items_full[0].id, item_code=items_full[0].code, item_name=items_full[0].name, quantity=5, uom="EA", unit_price=1180, total=5900),
                    LineItem(item_id=items_full[1].id, item_code=items_full[1].code, item_name=items_full[1].name, quantity=5, uom="EA", unit_price=310, total=1550),
                ], total_amount=7450, lead_time_days=7, payment_terms="NET 30",
                submitted_at=now_iso()).model_dump(),
            VendorQuote(vendor_id=vendors_full[3].id, vendor_name=vendors_full[3].name,
                quoted_items=[
                    LineItem(item_id=items_full[0].id, item_code=items_full[0].code, item_name=items_full[0].name, quantity=5, uom="EA", unit_price=1220, total=6100),
                    LineItem(item_id=items_full[1].id, item_code=items_full[1].code, item_name=items_full[1].name, quantity=5, uom="EA", unit_price=300, total=1500),
                ], total_amount=7600, lead_time_days=10, payment_terms="NET 45",
                submitted_at=now_iso()).model_dump(),
        ], status="QUOTES_RECEIVED",
    )
    await db.rfqs.insert_one(rfq.model_dump())

    # Sample PO
    po_items = [
        LineItem(item_id=items_full[0].id, item_code=items_full[0].code, item_name=items_full[0].name, quantity=5, uom="EA", unit_price=1180, total=5900).model_dump(),
        LineItem(item_id=items_full[1].id, item_code=items_full[1].code, item_name=items_full[1].name, quantity=5, uom="EA", unit_price=310, total=1550).model_dump(),
    ]
    po = PO(po_no=await next_seq("PO"), rfq_ref=rfq.id, pr_ref=pr.id,
            vendor_id=vendors_full[1].id, vendor_name=vendors_full[1].name, issued_by="Priya Patel",
            items=po_items, total_amount=7450,
            delivery_address="HQ Receiving Dock, 1 Corporate Plaza", expected_delivery="2026-03-05",
            payment_terms="NET 30", status="APPROVED")
    await db.pos.insert_one(po.model_dump())

    return {"ok": True, "items": len(items_full), "vendors": len(vendors_full),
            "mrs": 1, "prs": 1, "rfqs": 1, "pos": 1, "approval_rules": len(rules),
            "budgets": len(sample_budgets), "email_templates": len(DEFAULT_TEMPLATES)}


# Mount
app.include_router(api_router)
app.add_middleware(
    CORSMiddleware, allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"], allow_headers=["*"],
)
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
