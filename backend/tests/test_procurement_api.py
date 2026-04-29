"""Comprehensive backend tests for Procurement Suite API.

Covers:
- Health check
- Seed data
- Items CRUD
- Vendors CRUD
- MR create + status workflow
- PR create (with mr_ref triggers MR -> CONVERTED) + status workflow
- RFQ create (with pr_ref triggers PR -> RFQ_ISSUED), submit quote, award (sets selected_vendor_id, AWARDED)
- PO create (with rfq_ref triggers RFQ -> CLOSED), status workflow
- GRN create against PO -> PARTIALLY_RECEIVED / RECEIVED
- Dashboard stats
- AI chat endpoint
"""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://procurement-suite-3.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="session")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session", autouse=True)
def seeded(client):
    """Reset and seed once per session"""
    r = client.post(f"{API}/seed", timeout=30)
    assert r.status_code == 200, r.text
    return r.json()


# ---------------- Health ----------------
def test_health(client):
    r = client.get(f"{API}/")
    assert r.status_code == 200
    assert "Procurement Suite" in r.json().get("message", "")


# ---------------- Items CRUD ----------------
class TestItems:
    def test_list_items_seeded(self, client):
        r = client.get(f"{API}/items")
        assert r.status_code == 200
        items = r.json()
        assert len(items) >= 8
        assert all("id" in i and "code" in i for i in items)

    def test_item_create_update_delete(self, client):
        # CREATE
        payload = {"code": "TEST_ITM_X1", "name": "TEST Widget", "category": "Test", "uom": "EA", "unit_price": 99.5}
        r = client.post(f"{API}/items", json=payload)
        assert r.status_code == 200, r.text
        item = r.json()
        item_id = item["id"]
        assert item["code"] == "TEST_ITM_X1"
        assert item["unit_price"] == 99.5

        # GET via list
        r = client.get(f"{API}/items")
        assert any(i["id"] == item_id for i in r.json())

        # UPDATE
        upd = {**payload, "name": "TEST Widget Pro", "unit_price": 120}
        r = client.put(f"{API}/items/{item_id}", json=upd)
        assert r.status_code == 200
        assert r.json()["name"] == "TEST Widget Pro"
        assert r.json()["unit_price"] == 120

        # DELETE
        r = client.delete(f"{API}/items/{item_id}")
        assert r.status_code == 200
        # verify removed
        r = client.get(f"{API}/items")
        assert not any(i["id"] == item_id for i in r.json())


# ---------------- Vendors CRUD ----------------
class TestVendors:
    def test_list_vendors_seeded(self, client):
        r = client.get(f"{API}/vendors")
        assert r.status_code == 200
        assert len(r.json()) >= 5

    def test_vendor_crud(self, client):
        payload = {"code": "TEST_V1", "name": "TEST Vendor Co", "email": "t@t.com", "category": "Test"}
        r = client.post(f"{API}/vendors", json=payload)
        assert r.status_code == 200
        vid = r.json()["id"]

        r = client.put(f"{API}/vendors/{vid}", json={**payload, "name": "TEST Vendor Updated"})
        assert r.status_code == 200
        assert r.json()["name"] == "TEST Vendor Updated"

        r = client.delete(f"{API}/vendors/{vid}")
        assert r.status_code == 200


# ---------------- MR ----------------
class TestMR:
    def test_list_mrs(self, client):
        r = client.get(f"{API}/mrs")
        assert r.status_code == 200
        assert len(r.json()) >= 1

    def test_mr_create_and_status_workflow(self, client):
        items = client.get(f"{API}/items").json()
        line_items = [{
            "item_id": items[0]["id"],
            "item_code": items[0]["code"],
            "item_name": items[0]["name"],
            "quantity": 2,
            "uom": "EA",
            "unit_price": items[0]["unit_price"],
            "total": 0,
        }]
        payload = {"title": "TEST MR Workflow", "requester": "Tester", "department": "QA", "items": line_items}
        r = client.post(f"{API}/mrs", json=payload)
        assert r.status_code == 200, r.text
        mr = r.json()
        assert mr["mr_no"].startswith("MR-")
        assert mr["status"] == "DRAFT"
        # auto computes total per line
        assert mr["items"][0]["total"] == 2 * items[0]["unit_price"]
        mr_id = mr["id"]

        # status: DRAFT -> SUBMITTED -> APPROVED
        r = client.patch(f"{API}/mrs/{mr_id}/status", json={"status": "SUBMITTED"})
        assert r.status_code == 200 and r.json()["status"] == "SUBMITTED"

        r = client.patch(f"{API}/mrs/{mr_id}/status", json={"status": "APPROVED"})
        assert r.status_code == 200 and r.json()["status"] == "APPROVED"

        # GET by id
        r = client.get(f"{API}/mrs/{mr_id}")
        assert r.status_code == 200
        assert r.json()["status"] == "APPROVED"


# ---------------- PR with mr_ref triggers MR -> CONVERTED ----------------
class TestPR:
    def test_pr_creation_converts_mr(self, client):
        items = client.get(f"{API}/items").json()
        # Create source MR
        line_items = [{
            "item_id": items[1]["id"], "item_code": items[1]["code"], "item_name": items[1]["name"],
            "quantity": 3, "uom": "EA", "unit_price": items[1]["unit_price"], "total": 0,
        }]
        mr = client.post(f"{API}/mrs", json={"title": "TEST PR Source MR", "requester": "T", "items": line_items}).json()

        # Create PR referencing MR
        pr_payload = {"mr_ref": mr["id"], "title": "TEST PR", "requester": "T", "approver": "A", "items": line_items}
        r = client.post(f"{API}/prs", json=pr_payload)
        assert r.status_code == 200, r.text
        pr = r.json()
        assert pr["pr_no"].startswith("PR-")
        assert pr["total_amount"] == 3 * items[1]["unit_price"]

        # MR should now be CONVERTED
        mr2 = client.get(f"{API}/mrs/{mr['id']}").json()
        assert mr2["status"] == "CONVERTED"

        # PR status approval flow
        r = client.patch(f"{API}/prs/{pr['id']}/status", json={"status": "SUBMITTED", "comment": ""})
        assert r.status_code == 200 and r.json()["status"] == "SUBMITTED"
        r = client.patch(f"{API}/prs/{pr['id']}/status", json={"status": "APPROVED", "comment": "looks good"})
        assert r.status_code == 200
        assert r.json()["status"] == "APPROVED"
        assert r.json()["approval_comment"] == "looks good"


# ---------------- RFQ with pr_ref + quote + award ----------------
class TestRFQ:
    def test_rfq_full_flow(self, client):
        items = client.get(f"{API}/items").json()
        vendors = client.get(f"{API}/vendors").json()
        line_items = [{
            "item_id": items[0]["id"], "item_code": items[0]["code"], "item_name": items[0]["name"],
            "quantity": 2, "uom": "EA", "unit_price": items[0]["unit_price"], "total": 0,
        }]
        # Create PR
        pr = client.post(f"{API}/prs", json={"title": "TEST RFQ src", "requester": "T", "items": line_items}).json()

        # Create RFQ
        rfq_payload = {
            "pr_ref": pr["id"], "title": "TEST RFQ", "issued_by": "Buyer",
            "vendor_ids": [vendors[0]["id"], vendors[1]["id"]], "items": line_items,
        }
        r = client.post(f"{API}/rfqs", json=rfq_payload)
        assert r.status_code == 200
        rfq = r.json()
        assert rfq["rfq_no"].startswith("RFQ-")

        # PR status should be RFQ_ISSUED
        pr2 = client.get(f"{API}/prs/{pr['id']}").json()
        assert pr2["status"] == "RFQ_ISSUED"

        # Submit quotes
        quote_items_v1 = [{**line_items[0], "unit_price": 100, "total": 200}]
        r = client.post(f"{API}/rfqs/{rfq['id']}/quotes", json={
            "vendor_id": vendors[0]["id"], "quoted_items": quote_items_v1, "lead_time_days": 5, "payment_terms": "NET 30",
        })
        assert r.status_code == 200, r.text
        rfq2 = r.json()
        assert rfq2["status"] == "QUOTES_RECEIVED"
        assert len(rfq2["quotes"]) == 1
        assert rfq2["quotes"][0]["total_amount"] == 200

        # Submit again from same vendor -> should replace
        quote_items_v1b = [{**line_items[0], "unit_price": 95, "total": 190}]
        r = client.post(f"{API}/rfqs/{rfq['id']}/quotes", json={
            "vendor_id": vendors[0]["id"], "quoted_items": quote_items_v1b, "lead_time_days": 6, "payment_terms": "NET 30",
        })
        assert r.status_code == 200
        rfq3 = r.json()
        assert len(rfq3["quotes"]) == 1
        assert rfq3["quotes"][0]["total_amount"] == 190

        # Submit second vendor
        quote_items_v2 = [{**line_items[0], "unit_price": 105, "total": 210}]
        client.post(f"{API}/rfqs/{rfq['id']}/quotes", json={
            "vendor_id": vendors[1]["id"], "quoted_items": quote_items_v2, "lead_time_days": 9, "payment_terms": "NET 45",
        })

        # Award
        r = client.post(f"{API}/rfqs/{rfq['id']}/award", params={"vendor_id": vendors[0]["id"]})
        assert r.status_code == 200, r.text
        rfq_awarded = client.get(f"{API}/rfqs/{rfq['id']}").json()
        assert rfq_awarded["status"] == "AWARDED"
        assert rfq_awarded["selected_vendor_id"] == vendors[0]["id"]


# ---------------- PO + GRN ----------------
class TestPOGRN:
    def test_po_grn_workflow(self, client):
        items = client.get(f"{API}/items").json()
        vendors = client.get(f"{API}/vendors").json()
        line_items = [{
            "item_id": items[0]["id"], "item_code": items[0]["code"], "item_name": items[0]["name"],
            "quantity": 4, "uom": "EA", "unit_price": 100, "total": 0,
        }]

        # Create RFQ to use for ref
        rfq = client.post(f"{API}/rfqs", json={
            "title": "TEST PO RFQ", "issued_by": "B", "vendor_ids": [vendors[0]["id"]], "items": line_items,
        }).json()

        # Create PO with rfq_ref + only vendor_id (no name) to test name resolution
        po_payload = {
            "rfq_ref": rfq["id"], "vendor_id": vendors[0]["id"], "items": line_items,
            "delivery_address": "Test Addr", "expected_delivery": "2026-04-01", "issued_by": "Buyer",
        }
        r = client.post(f"{API}/pos", json=po_payload)
        assert r.status_code == 200, r.text
        po = r.json()
        assert po["po_no"].startswith("PO-")
        assert po["vendor_name"] == vendors[0]["name"]  # auto-resolved
        assert po["total_amount"] == 4 * 100

        # RFQ should be CLOSED
        rfq2 = client.get(f"{API}/rfqs/{rfq['id']}").json()
        assert rfq2["status"] == "CLOSED"

        # Status: APPROVED -> SENT
        client.patch(f"{API}/pos/{po['id']}/status", json={"status": "APPROVED"})
        r = client.patch(f"{API}/pos/{po['id']}/status", json={"status": "SENT"})
        assert r.json()["status"] == "SENT"

        # Partial GRN (qty=2 of 4)
        grn1 = {"po_ref": po["id"], "received_by": "Receiver",
                "items": [{"item_id": items[0]["id"], "item_name": items[0]["name"],
                           "ordered_qty": 4, "received_qty": 2, "accepted_qty": 2, "rejected_qty": 0}]}
        r = client.post(f"{API}/grns", json=grn1)
        assert r.status_code == 200, r.text
        assert r.json()["grn_no"].startswith("GRN-")

        po2 = client.get(f"{API}/pos/{po['id']}").json()
        assert po2["status"] == "PARTIALLY_RECEIVED", f"expected PARTIALLY_RECEIVED got {po2['status']}"

        # Full GRN remainder (qty=2)
        grn2 = {"po_ref": po["id"], "received_by": "Receiver",
                "items": [{"item_id": items[0]["id"], "item_name": items[0]["name"],
                           "ordered_qty": 4, "received_qty": 2, "accepted_qty": 2, "rejected_qty": 0}]}
        r = client.post(f"{API}/grns", json=grn2)
        assert r.status_code == 200
        po3 = client.get(f"{API}/pos/{po['id']}").json()
        assert po3["status"] == "RECEIVED", f"expected RECEIVED got {po3['status']}"


# ---------------- Dashboard ----------------
def test_dashboard_stats(client):
    r = client.get(f"{API}/dashboard/stats")
    assert r.status_code == 200, r.text
    data = r.json()
    for key in ["counts", "total_spend", "spend_by_category", "top_vendors", "pr_status",
                "pending_approvals", "open_rfqs", "pending_receipts"]:
        assert key in data, f"missing {key}"
    assert data["counts"]["items"] >= 8
    assert data["counts"]["vendors"] >= 5
    assert data["total_spend"] > 0
    assert isinstance(data["spend_by_category"], list)
    assert isinstance(data["top_vendors"], list)


# ---------------- AI ----------------
def test_ai_chat(client):
    r = client.post(f"{API}/ai/chat", json={"message": "In one short sentence, what is a PR in procurement?"}, timeout=60)
    assert r.status_code == 200, r.text
    body = r.json()
    assert "reply" in body
    assert isinstance(body["reply"], str) and len(body["reply"]) > 0
