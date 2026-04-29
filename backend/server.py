from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI(title="Procurement Suite API")
api_router = APIRouter(prefix="/api")


# ============= UTIL =============
def now_iso():
    return datetime.now(timezone.utc).isoformat()


def new_id():
    return str(uuid.uuid4())


async def next_seq(prefix: str) -> str:
    """Generate sequential document numbers like MR-0001"""
    counter = await db.counters.find_one_and_update(
        {"_id": prefix},
        {"$inc": {"seq": 1}},
        upsert=True,
        return_document=True,
    )
    seq = counter["seq"] if counter else 1
    return f"{prefix}-{seq:04d}"


# ============= MODELS =============
class LineItem(BaseModel):
    item_id: str
    item_code: str = ""
    item_name: str
    description: str = ""
    quantity: float = 1
    uom: str = "EA"
    unit_price: float = 0
    total: float = 0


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
    status: str = "DRAFT"  # DRAFT, SUBMITTED, APPROVED, REJECTED, CONVERTED
    created_at: str = Field(default_factory=now_iso)


class MRCreate(BaseModel):
    title: str
    requester: str
    department: str = ""
    priority: str = "NORMAL"
    required_by: str = ""
    items: List[LineItem] = []
    notes: str = ""


class PR(BaseModel):
    id: str = Field(default_factory=new_id)
    pr_no: str = ""
    mr_ref: Optional[str] = None
    title: str
    requester: str
    department: str = ""
    approver: str = ""
    items: List[LineItem] = []
    total_amount: float = 0
    notes: str = ""
    status: str = "DRAFT"  # DRAFT, SUBMITTED, APPROVED, REJECTED, RFQ_ISSUED
    approval_comment: str = ""
    created_at: str = Field(default_factory=now_iso)


class PRCreate(BaseModel):
    mr_ref: Optional[str] = None
    title: str
    requester: str
    department: str = ""
    approver: str = ""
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
    status: str = "DRAFT"  # DRAFT, SENT, QUOTES_RECEIVED, AWARDED, CLOSED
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
    items: List[LineItem] = []
    total_amount: float = 0
    delivery_address: str = ""
    expected_delivery: str = ""
    payment_terms: str = "NET 30"
    notes: str = ""
    status: str = "DRAFT"  # DRAFT, APPROVED, SENT, PARTIALLY_RECEIVED, RECEIVED, CLOSED, CANCELLED
    created_at: str = Field(default_factory=now_iso)


class POCreate(BaseModel):
    rfq_ref: Optional[str] = None
    pr_ref: Optional[str] = None
    vendor_id: str
    vendor_name: str = ""
    issued_by: str = ""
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
    status: str = "RECEIVED"  # RECEIVED, INSPECTED, ACCEPTED, REJECTED
    created_at: str = Field(default_factory=now_iso)


class GRNCreate(BaseModel):
    po_ref: str
    received_by: str = ""
    items: List[ReceiptItem] = []
    overall_condition: str = "GOOD"
    invoice_no: str = ""
    notes: str = ""


# ============= STATUS UPDATE =============
class StatusUpdate(BaseModel):
    status: str
    comment: str = ""


# ============= AI =============
class AIMessage(BaseModel):
    message: str
    context: str = ""


# ============= ROOT =============
@api_router.get("/")
async def root():
    return {"message": "Procurement Suite API", "version": "1.0"}


# ============= ITEMS =============
@api_router.get("/items", response_model=List[Item])
async def list_items():
    docs = await db.items.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return docs


@api_router.post("/items", response_model=Item)
async def create_item(payload: ItemCreate):
    item = Item(**payload.model_dump())
    await db.items.insert_one(item.model_dump())
    return item


@api_router.put("/items/{item_id}", response_model=Item)
async def update_item(item_id: str, payload: ItemCreate):
    upd = payload.model_dump()
    await db.items.update_one({"id": item_id}, {"$set": upd})
    doc = await db.items.find_one({"id": item_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Item not found")
    return doc


@api_router.delete("/items/{item_id}")
async def delete_item(item_id: str):
    await db.items.delete_one({"id": item_id})
    return {"ok": True}


# ============= VENDORS =============
@api_router.get("/vendors", response_model=List[Vendor])
async def list_vendors():
    docs = await db.vendors.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return docs


@api_router.post("/vendors", response_model=Vendor)
async def create_vendor(payload: VendorCreate):
    vendor = Vendor(**payload.model_dump())
    await db.vendors.insert_one(vendor.model_dump())
    return vendor


@api_router.put("/vendors/{vendor_id}", response_model=Vendor)
async def update_vendor(vendor_id: str, payload: VendorCreate):
    upd = payload.model_dump()
    await db.vendors.update_one({"id": vendor_id}, {"$set": upd})
    doc = await db.vendors.find_one({"id": vendor_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Vendor not found")
    return doc


@api_router.delete("/vendors/{vendor_id}")
async def delete_vendor(vendor_id: str):
    await db.vendors.delete_one({"id": vendor_id})
    return {"ok": True}


# ============= MR =============
def compute_total(items: List[Dict[str, Any]]) -> float:
    return sum(float(i.get("quantity", 0)) * float(i.get("unit_price", 0)) for i in items)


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
    if not doc:
        raise HTTPException(404, "MR not found")
    return doc


@api_router.patch("/mrs/{mr_id}/status", response_model=MR)
async def update_mr_status(mr_id: str, payload: StatusUpdate):
    await db.mrs.update_one({"id": mr_id}, {"$set": {"status": payload.status}})
    doc = await db.mrs.find_one({"id": mr_id}, {"_id": 0})
    return doc


@api_router.delete("/mrs/{mr_id}")
async def delete_mr(mr_id: str):
    await db.mrs.delete_one({"id": mr_id})
    return {"ok": True}


# ============= PR =============
@api_router.get("/prs", response_model=List[PR])
async def list_prs():
    return await db.prs.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/prs", response_model=PR)
async def create_pr(payload: PRCreate):
    data = payload.model_dump()
    for it in data["items"]:
        it["total"] = float(it.get("quantity", 0)) * float(it.get("unit_price", 0))
    total = compute_total(data["items"])
    pr = PR(**data, pr_no=await next_seq("PR"), total_amount=total)
    await db.prs.insert_one(pr.model_dump())
    # if mr_ref provided, mark MR as CONVERTED
    if pr.mr_ref:
        await db.mrs.update_one({"id": pr.mr_ref}, {"$set": {"status": "CONVERTED"}})
    return pr


@api_router.get("/prs/{pr_id}", response_model=PR)
async def get_pr(pr_id: str):
    doc = await db.prs.find_one({"id": pr_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "PR not found")
    return doc


@api_router.patch("/prs/{pr_id}/status", response_model=PR)
async def update_pr_status(pr_id: str, payload: StatusUpdate):
    await db.prs.update_one(
        {"id": pr_id},
        {"$set": {"status": payload.status, "approval_comment": payload.comment}},
    )
    doc = await db.prs.find_one({"id": pr_id}, {"_id": 0})
    return doc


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
    data = payload.model_dump()
    rfq = RFQ(**data, rfq_no=await next_seq("RFQ"))
    await db.rfqs.insert_one(rfq.model_dump())
    if rfq.pr_ref:
        await db.prs.update_one({"id": rfq.pr_ref}, {"$set": {"status": "RFQ_ISSUED"}})
    return rfq


@api_router.get("/rfqs/{rfq_id}", response_model=RFQ)
async def get_rfq(rfq_id: str):
    doc = await db.rfqs.find_one({"id": rfq_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "RFQ not found")
    return doc


@api_router.post("/rfqs/{rfq_id}/quotes", response_model=RFQ)
async def submit_quote(rfq_id: str, payload: QuoteSubmit):
    rfq = await db.rfqs.find_one({"id": rfq_id}, {"_id": 0})
    if not rfq:
        raise HTTPException(404, "RFQ not found")
    vendor = await db.vendors.find_one({"id": payload.vendor_id}, {"_id": 0})
    vendor_name = vendor["name"] if vendor else "Unknown"
    total = compute_total([i.model_dump() for i in payload.quoted_items])
    quote = VendorQuote(
        vendor_id=payload.vendor_id,
        vendor_name=vendor_name,
        quoted_items=payload.quoted_items,
        total_amount=total,
        lead_time_days=payload.lead_time_days,
        payment_terms=payload.payment_terms,
        notes=payload.notes,
        submitted_at=now_iso(),
    )
    # remove existing quote from same vendor
    quotes = [q for q in rfq.get("quotes", []) if q.get("vendor_id") != payload.vendor_id]
    quotes.append(quote.model_dump())
    await db.rfqs.update_one(
        {"id": rfq_id},
        {"$set": {"quotes": quotes, "status": "QUOTES_RECEIVED"}},
    )
    return await db.rfqs.find_one({"id": rfq_id}, {"_id": 0})


@api_router.post("/rfqs/{rfq_id}/award")
async def award_rfq(rfq_id: str, vendor_id: str):
    await db.rfqs.update_one(
        {"id": rfq_id},
        {"$set": {"selected_vendor_id": vendor_id, "status": "AWARDED"}},
    )
    return {"ok": True}


@api_router.patch("/rfqs/{rfq_id}/status", response_model=RFQ)
async def update_rfq_status(rfq_id: str, payload: StatusUpdate):
    await db.rfqs.update_one({"id": rfq_id}, {"$set": {"status": payload.status}})
    return await db.rfqs.find_one({"id": rfq_id}, {"_id": 0})


@api_router.delete("/rfqs/{rfq_id}")
async def delete_rfq(rfq_id: str):
    await db.rfqs.delete_one({"id": rfq_id})
    return {"ok": True}


# ============= PO =============
@api_router.get("/pos", response_model=List[PO])
async def list_pos():
    return await db.pos.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api_router.post("/pos", response_model=PO)
async def create_po(payload: POCreate):
    data = payload.model_dump()
    for it in data["items"]:
        it["total"] = float(it.get("quantity", 0)) * float(it.get("unit_price", 0))
    total = compute_total(data["items"])
    if not data.get("vendor_name"):
        v = await db.vendors.find_one({"id": data["vendor_id"]}, {"_id": 0})
        data["vendor_name"] = v["name"] if v else "Unknown"
    po = PO(**data, po_no=await next_seq("PO"), total_amount=total)
    await db.pos.insert_one(po.model_dump())
    if po.rfq_ref:
        await db.rfqs.update_one({"id": po.rfq_ref}, {"$set": {"status": "CLOSED"}})
    return po


@api_router.get("/pos/{po_id}", response_model=PO)
async def get_po(po_id: str):
    doc = await db.pos.find_one({"id": po_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "PO not found")
    return doc


@api_router.patch("/pos/{po_id}/status", response_model=PO)
async def update_po_status(po_id: str, payload: StatusUpdate):
    await db.pos.update_one({"id": po_id}, {"$set": {"status": payload.status}})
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
    if not po:
        raise HTTPException(404, "PO not found")
    data = payload.model_dump()
    grn = GRN(
        **data,
        grn_no=await next_seq("GRN"),
        po_no=po.get("po_no", ""),
        vendor_id=po.get("vendor_id", ""),
        vendor_name=po.get("vendor_name", ""),
    )
    await db.grns.insert_one(grn.model_dump())

    # Update PO status
    total_ordered = sum(float(i.get("quantity", 0)) for i in po.get("items", []))
    received_total = 0
    all_grns = await db.grns.find({"po_ref": payload.po_ref}, {"_id": 0}).to_list(1000)
    for g in all_grns:
        for it in g.get("items", []):
            received_total += float(it.get("received_qty", 0))
    if received_total >= total_ordered:
        new_status = "RECEIVED"
    else:
        new_status = "PARTIALLY_RECEIVED"
    await db.pos.update_one({"id": payload.po_ref}, {"$set": {"status": new_status}})
    return grn


@api_router.get("/grns/{grn_id}", response_model=GRN)
async def get_grn(grn_id: str):
    doc = await db.grns.find_one({"id": grn_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "GRN not found")
    return doc


@api_router.delete("/grns/{grn_id}")
async def delete_grn(grn_id: str):
    await db.grns.delete_one({"id": grn_id})
    return {"ok": True}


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

    total_spend = sum(p.get("total_amount", 0) for p in pos)
    pending_approvals = len([p for p in prs if p.get("status") == "SUBMITTED"])
    open_rfqs = len([r for r in rfqs if r.get("status") in ["SENT", "QUOTES_RECEIVED"]])
    pending_receipts = len(
        [p for p in pos if p.get("status") in ["APPROVED", "SENT", "PARTIALLY_RECEIVED"]]
    )

    # Spend by category
    spend_by_category: Dict[str, float] = {}
    for po in pos:
        for it in po.get("items", []):
            cat = "General"
            item = next((i for i in items if i.get("id") == it.get("item_id")), None)
            if item:
                cat = item.get("category", "General")
            spend_by_category[cat] = spend_by_category.get(cat, 0) + float(it.get("total", 0))

    # Spend by vendor (top 5)
    spend_by_vendor: Dict[str, float] = {}
    for po in pos:
        v = po.get("vendor_name", "Unknown")
        spend_by_vendor[v] = spend_by_vendor.get(v, 0) + float(po.get("total_amount", 0))
    top_vendors = sorted(spend_by_vendor.items(), key=lambda x: -x[1])[:5]

    # Status distribution PR
    pr_status: Dict[str, int] = {}
    for p in prs:
        s = p.get("status", "DRAFT")
        pr_status[s] = pr_status.get(s, 0) + 1

    return {
        "counts": {
            "mrs": len(mrs),
            "prs": len(prs),
            "rfqs": len(rfqs),
            "pos": len(pos),
            "grns": len(grns),
            "vendors": len(vendors),
            "items": len(items),
        },
        "total_spend": total_spend,
        "pending_approvals": pending_approvals,
        "open_rfqs": open_rfqs,
        "pending_receipts": pending_receipts,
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
        if not api_key:
            raise HTTPException(500, "EMERGENT_LLM_KEY not configured")

        # Build context from DB summary
        ctx_parts = []
        if payload.context:
            ctx_parts.append(payload.context)

        # Quick context
        vendor_count = await db.vendors.count_documents({})
        pr_pending = await db.prs.count_documents({"status": "SUBMITTED"})
        po_count = await db.pos.count_documents({})
        ctx_parts.append(
            f"System has {vendor_count} vendors, {pr_pending} PRs awaiting approval, {po_count} POs."
        )

        chat = LlmChat(
            api_key=api_key,
            session_id="procurement-assistant",
            system_message=(
                "You are a senior procurement assistant for an enterprise. "
                "Help with vendor selection, RFQ analysis, PR approvals, spend optimization, "
                "and procurement best practices. Be concise, professional and actionable. "
                "Context: " + " ".join(ctx_parts)
            ),
        ).with_model("openai", "gpt-5.1")

        response = await chat.send_message(UserMessage(text=payload.message))
        return {"reply": response}
    except Exception as e:
        logging.exception("AI chat error")
        raise HTTPException(500, f"AI error: {str(e)}")


# ============= SEED =============
@api_router.post("/seed")
async def seed_data():
    """Populate sample data for demo purposes"""
    # Clear and seed
    for col in ["items", "vendors", "mrs", "prs", "rfqs", "pos", "grns", "counters"]:
        await db[col].delete_many({})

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
        item = Item(**s)
        items_full.append(item)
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
        v = Vendor(**s)
        vendors_full.append(v)
        await db.vendors.insert_one(v.model_dump())

    # Sample MR
    mr_items = [
        LineItem(item_id=items_full[0].id, item_code=items_full[0].code, item_name=items_full[0].name, quantity=5, uom="EA", unit_price=1200, total=6000),
        LineItem(item_id=items_full[1].id, item_code=items_full[1].code, item_name=items_full[1].name, quantity=5, uom="EA", unit_price=320, total=1600),
    ]
    mr = MR(mr_no=await next_seq("MR"), title="New Hire Equipment Q1", requester="Sarah Johnson", department="Engineering", priority="HIGH", required_by="2026-03-15", items=[i.model_dump() for i in mr_items], status="APPROVED")
    await db.mrs.insert_one(mr.model_dump())

    # Sample PR
    pr = PR(pr_no=await next_seq("PR"), mr_ref=mr.id, title="Engineering Workstations", requester="Sarah Johnson", department="Engineering", approver="Michael Chen", items=[i.model_dump() for i in mr_items], total_amount=7600, status="APPROVED")
    await db.prs.insert_one(pr.model_dump())

    # Sample RFQ with quotes
    rfq = RFQ(
        rfq_no=await next_seq("RFQ"),
        pr_ref=pr.id,
        title="Workstation Procurement RFQ",
        issued_by="Michael Chen",
        deadline="2026-02-28",
        vendor_ids=[vendors_full[1].id, vendors_full[3].id],
        items=[i.model_dump() for i in mr_items],
        quotes=[
            VendorQuote(
                vendor_id=vendors_full[1].id,
                vendor_name=vendors_full[1].name,
                quoted_items=[
                    LineItem(item_id=items_full[0].id, item_code=items_full[0].code, item_name=items_full[0].name, quantity=5, uom="EA", unit_price=1180, total=5900),
                    LineItem(item_id=items_full[1].id, item_code=items_full[1].code, item_name=items_full[1].name, quantity=5, uom="EA", unit_price=310, total=1550),
                ],
                total_amount=7450,
                lead_time_days=7,
                payment_terms="NET 30",
                submitted_at=now_iso(),
            ).model_dump(),
            VendorQuote(
                vendor_id=vendors_full[3].id,
                vendor_name=vendors_full[3].name,
                quoted_items=[
                    LineItem(item_id=items_full[0].id, item_code=items_full[0].code, item_name=items_full[0].name, quantity=5, uom="EA", unit_price=1220, total=6100),
                    LineItem(item_id=items_full[1].id, item_code=items_full[1].code, item_name=items_full[1].name, quantity=5, uom="EA", unit_price=300, total=1500),
                ],
                total_amount=7600,
                lead_time_days=10,
                payment_terms="NET 45",
                submitted_at=now_iso(),
            ).model_dump(),
        ],
        status="QUOTES_RECEIVED",
    )
    await db.rfqs.insert_one(rfq.model_dump())

    # Sample PO
    po = PO(
        po_no=await next_seq("PO"),
        rfq_ref=rfq.id,
        pr_ref=pr.id,
        vendor_id=vendors_full[1].id,
        vendor_name=vendors_full[1].name,
        issued_by="Michael Chen",
        items=[
            LineItem(item_id=items_full[0].id, item_code=items_full[0].code, item_name=items_full[0].name, quantity=5, uom="EA", unit_price=1180, total=5900).model_dump(),
            LineItem(item_id=items_full[1].id, item_code=items_full[1].code, item_name=items_full[1].name, quantity=5, uom="EA", unit_price=310, total=1550).model_dump(),
        ],
        total_amount=7450,
        delivery_address="HQ Receiving Dock, 1 Corporate Plaza",
        expected_delivery="2026-03-05",
        payment_terms="NET 30",
        status="APPROVED",
    )
    await db.pos.insert_one(po.model_dump())

    return {"ok": True, "items": len(items_full), "vendors": len(vendors_full), "mrs": 1, "prs": 1, "rfqs": 1, "pos": 1}


# Mount
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
