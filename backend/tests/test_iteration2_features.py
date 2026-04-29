"""Iteration 2 tests: Approval Matrix, Budgets, Invoices/3-way match,
Vendor Portal magic link, RFQ send-emails, PO/GRN PDF.
"""
import os
import pytest
import requests
from datetime import datetime, timezone

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://procurement-suite-3.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="session")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session", autouse=True)
def seeded(client):
    r = client.post(f"{API}/seed", timeout=60)
    assert r.status_code == 200, r.text
    return r.json()


# ============= APPROVAL RULES =============
class TestApprovalRules:
    def test_seed_has_4_rules(self, client):
        r = client.get(f"{API}/approval-rules")
        assert r.status_code == 200
        rules = r.json()
        assert len(rules) >= 4
        names = " ".join(x["name"] for x in rules)
        assert "Tier 1" in names and "Tier 4" in names
        # tier 1 should have 1 stage, tier 4 should have 4 stages
        tier1 = next(r for r in rules if "Tier 1" in r["name"])
        tier4 = next(r for r in rules if "Tier 4" in r["name"])
        assert len(tier1["stages"]) == 1
        assert len(tier4["stages"]) == 4

    def test_rule_crud(self, client):
        payload = {
            "name": "TEST_Rule_X", "scope": "ALL", "min_amount": 0, "max_amount": 100,
            "stages": [{"role": "Approver", "approver_name": "TestApp"}], "priority": 999,
        }
        r = client.post(f"{API}/approval-rules", json=payload)
        assert r.status_code == 200, r.text
        rule = r.json()
        rid = rule["id"]
        assert rule["name"] == "TEST_Rule_X"
        assert len(rule["stages"]) == 1

        # UPDATE
        r = client.put(f"{API}/approval-rules/{rid}",
                       json={**payload, "name": "TEST_Rule_X_Upd", "max_amount": 200})
        assert r.status_code == 200
        assert r.json()["name"] == "TEST_Rule_X_Upd"
        assert r.json()["max_amount"] == 200

        # GET via list
        rules = client.get(f"{API}/approval-rules").json()
        found = next(x for x in rules if x["id"] == rid)
        assert found["name"] == "TEST_Rule_X_Upd"

        # DELETE
        r = client.delete(f"{API}/approval-rules/{rid}")
        assert r.status_code == 200
        rules = client.get(f"{API}/approval-rules").json()
        assert not any(x["id"] == rid for x in rules)


# ============= PR Submit/Decide workflow =============
class TestPRWorkflow:
    def _create_pr(self, client, total_target, dept="Engineering", category="IT Hardware"):
        items = client.get(f"{API}/items").json()
        # quantity x unit_price = total_target
        line = {
            "item_id": items[0]["id"], "item_code": items[0]["code"], "item_name": items[0]["name"],
            "quantity": 1, "uom": "EA", "unit_price": total_target, "total": 0,
        }
        return client.post(f"{API}/prs", json={
            "title": f"TEST_PR_{total_target}", "requester": "Tester",
            "department": dept, "category": category, "items": [line],
        }).json()

    def test_pr_create_has_budget_check(self, client):
        # Engineering monthly budget 25000 exists; create PR for 1000 in Engineering -> should be applicable
        pr = self._create_pr(client, 1000, dept="Engineering")
        assert pr["total_amount"] == 1000
        bc = pr.get("budget_check", {})
        assert bc.get("applicable") is True, bc
        assert bc.get("limit") == 25000
        assert bc.get("exceeds") is False

    def test_pr_submit_picks_tier1_rule(self, client):
        pr = self._create_pr(client, 500)
        r = client.post(f"{API}/prs/{pr['id']}/submit")
        assert r.status_code == 200
        sub = r.json()
        assert sub["status"] == "SUBMITTED"
        assert len(sub["approvals"]) == 1
        assert sub["current_stage"] == 0
        assert sub["approvals"][0]["status"] == "PENDING"

    def test_pr_submit_picks_tier3_rule(self, client):
        pr = self._create_pr(client, 100000)
        r = client.post(f"{API}/prs/{pr['id']}/submit")
        assert r.status_code == 200
        sub = r.json()
        assert len(sub["approvals"]) == 3  # Approver, Dept Head, Finance

    def test_pr_decide_approve_chain(self, client):
        pr = self._create_pr(client, 60000)  # tier 3, 3 stages
        sub = client.post(f"{API}/prs/{pr['id']}/submit").json()
        assert len(sub["approvals"]) == 3

        # First approve
        r = client.post(f"{API}/prs/{pr['id']}/decide",
                        json={"decision": "APPROVE", "approver_name": "Michael", "comment": "ok"})
        assert r.status_code == 200, r.text
        d1 = r.json()
        assert d1["status"] == "SUBMITTED"
        assert d1["current_stage"] == 1
        assert d1["approvals"][0]["status"] == "APPROVED"

        # Second approve
        d2 = client.post(f"{API}/prs/{pr['id']}/decide",
                         json={"decision": "APPROVE", "approver_name": "Diana"}).json()
        assert d2["current_stage"] == 2
        assert d2["status"] == "SUBMITTED"

        # Final approve -> APPROVED
        d3 = client.post(f"{API}/prs/{pr['id']}/decide",
                         json={"decision": "APPROVE", "approver_name": "Priya"}).json()
        assert d3["status"] == "APPROVED"
        assert all(a["status"] == "APPROVED" for a in d3["approvals"])

    def test_pr_decide_reject(self, client):
        pr = self._create_pr(client, 60000)
        client.post(f"{API}/prs/{pr['id']}/submit")
        r = client.post(f"{API}/prs/{pr['id']}/decide",
                        json={"decision": "REJECT", "approver_name": "Diana", "comment": "no"})
        assert r.status_code == 200
        d = r.json()
        assert d["status"] == "REJECTED"
        assert d["approvals"][0]["status"] == "REJECTED"


# ============= BUDGETS =============
class TestBudgets:
    def test_seed_has_3_budgets(self, client):
        r = client.get(f"{API}/budgets")
        assert r.status_code == 200
        assert len(r.json()) >= 3

    def test_budgets_with_utilization(self, client):
        r = client.get(f"{API}/budgets-with-utilization")
        assert r.status_code == 200
        out = r.json()
        assert len(out) >= 3
        for b in out:
            assert "used" in b and "limit" in b and "utilization_pct" in b and "remaining" in b
            assert b["limit"] > 0
            assert b["remaining"] == b["limit"] - b["used"]

    def test_budget_crud(self, client):
        now = datetime.now(timezone.utc)
        payload = {
            "name": "TEST_Budget_X", "scope": "DEPARTMENT", "scope_value": "QA",
            "period": "MONTHLY", "period_label": now.strftime("%Y-%m"), "amount": 5000,
        }
        r = client.post(f"{API}/budgets", json=payload)
        assert r.status_code == 200
        bid = r.json()["id"]

        r = client.put(f"{API}/budgets/{bid}", json={**payload, "amount": 8000})
        assert r.status_code == 200
        assert r.json()["amount"] == 8000

        r = client.delete(f"{API}/budgets/{bid}")
        assert r.status_code == 200


# ============= INVOICES / 3-WAY MATCH =============
class TestInvoices:
    def test_create_match_pay(self, client):
        # Use existing seed PO
        pos = client.get(f"{API}/pos").json()
        assert pos
        po = pos[0]

        # Create a GRN that fully receives PO so 3-way match works on qty
        existing_grns = client.get(f"{API}/grns").json()
        if not any(g.get("po_ref") == po["id"] for g in existing_grns):
            grn_payload = {
                "po_ref": po["id"], "received_by": "Recv",
                "items": [{
                    "item_id": it["item_id"], "item_name": it["item_name"],
                    "ordered_qty": it["quantity"], "received_qty": it["quantity"],
                    "accepted_qty": it["quantity"], "rejected_qty": 0,
                } for it in po["items"]],
            }
            client.post(f"{API}/grns", json=grn_payload)

        inv_items = [{
            "item_id": it["item_id"], "item_code": it.get("item_code", ""),
            "item_name": it["item_name"], "quantity": it["quantity"],
            "uom": it.get("uom", "EA"), "unit_price": it["unit_price"], "total": 0,
        } for it in po["items"]]
        inv_payload = {
            "invoice_no": "TEST_INV_001", "po_ref": po["id"],
            "invoice_date": "2026-01-15", "due_date": "2026-02-15",
            "items": inv_items,
        }
        r = client.post(f"{API}/invoices", json=inv_payload)
        assert r.status_code == 200, r.text
        inv = r.json()
        assert inv["po_no"] == po["po_no"]
        assert inv["vendor_id"] == po["vendor_id"]
        assert inv["vendor_name"] == po["vendor_name"]
        assert inv["total_amount"] == sum(it["quantity"] * it["unit_price"] for it in po["items"])
        inv_id = inv["id"]

        # Match
        r = client.post(f"{API}/invoices/{inv_id}/match")
        assert r.status_code == 200, r.text
        m = r.json()
        assert "lines" in m and "total_match" in m and "overall_match" in m
        assert m["overall_match"] is True
        assert m["status"] in ["MATCHED", "MISMATCH"]
        for ln in m["lines"]:
            assert "qty_match_po" in ln and "qty_match_grn" in ln and "price_match" in ln

        # Pay
        r = client.patch(f"{API}/invoices/{inv_id}/pay")
        assert r.status_code == 200
        inv2 = client.get(f"{API}/invoices/{inv_id}").json()
        assert inv2["status"] == "PAID"


# ============= RFQ Send Emails + Vendor Portal Magic Link =============
class TestVendorPortal:
    def test_rfq_send_emails_creates_sessions(self, client):
        rfqs = client.get(f"{API}/rfqs").json()
        rfq = rfqs[0]
        r = client.post(f"{API}/rfqs/{rfq['id']}/send-emails")
        assert r.status_code == 200, r.text
        body = r.json()
        assert "sent" in body
        assert len(body["sent"]) >= 1
        # at least one entry has vendor info
        any_vendor = next((x for x in body["sent"] if x.get("vendor_name")), None)
        assert any_vendor is not None

    def test_request_link_and_verify(self, client):
        vendors = client.get(f"{API}/vendors").json()
        vid = vendors[0]["id"]
        r = client.post(f"{API}/vendor-portal/request-link", params={"vendor_id": vid})
        assert r.status_code == 200, r.text
        body = r.json()
        assert "magic_link" in body
        token = body["magic_link"].split("token=")[1].split("&")[0]

        # Verify
        r = client.get(f"{API}/vendor-portal/verify", params={"token": token})
        assert r.status_code == 200
        v = r.json()
        assert v["vendor"]["id"] == vid

        # Invalid token
        r = client.get(f"{API}/vendor-portal/verify", params={"token": "bogus_token_xxx"})
        assert r.status_code == 401

    def test_vendor_portal_rfqs_and_pos(self, client):
        # Use seeded RFQ to find a vendor that has rfqs
        rfqs = client.get(f"{API}/rfqs").json()
        rfq = rfqs[0]
        vid = rfq["vendor_ids"][0]
        body = client.post(f"{API}/vendor-portal/request-link", params={"vendor_id": vid}).json()
        token = body["magic_link"].split("token=")[1].split("&")[0]

        r = client.get(f"{API}/vendor-portal/rfqs", params={"token": token})
        assert r.status_code == 200
        data = r.json()
        assert data["vendor_id"] == vid
        assert any(x["id"] == rfq["id"] for x in data["rfqs"])

        r = client.get(f"{API}/vendor-portal/pos", params={"token": token})
        assert r.status_code == 200
        assert "pos" in r.json()


# ============= PDF Endpoints =============
class TestPDF:
    def test_po_pdf(self, client):
        pos = client.get(f"{API}/pos").json()
        po_id = pos[0]["id"]
        r = client.get(f"{API}/pos/{po_id}/pdf")
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("application/pdf")
        assert len(r.content) > 1000
        assert r.content.startswith(b"%PDF")

    def test_grn_pdf(self, client):
        grns = client.get(f"{API}/grns").json()
        if not grns:
            pytest.skip("no grns")
        grn_id = grns[0]["id"]
        r = client.get(f"{API}/grns/{grn_id}/pdf")
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("application/pdf")
        assert r.content.startswith(b"%PDF")
