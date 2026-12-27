"""Seed unpublished examples for the second account in core.seed_accounts."""
import argparse
from uuid import UUID, uuid5

from fastapi import HTTPException
from sqlalchemy import select

from providers import instagram, meta_instagram, waha
from .channel_access import allowed
from .db import engine, tenant_session
from .flows import NewFlow, validate_publish
from .models import applications, connections, flows, memberships, users, workspaces
from .seed_accounts import ACCOUNTS

CHANNELS = {"instagram": "instagrapi", "whatsapp": "waha"}
OPTIONS = {**CHANNELS, "instagram-meta": "meta"}
EMAIL = ACCOUNTS[1][0]


def example(channel, cid):
    ig = channel == "instagram"
    name = "Instagram | Gift finder demo" if ig else "WhatsApp | Laundry pickup demo"
    keyword = "gift demo" if ig else "pickup demo"
    nodes = []

    def step(key, kind, title, column, lane, config, *edges):
        nodes.append(dict(id=key, type=kind, title=title, config=config,
                          position=dict(x=48 + column * 450, y=72 + lane * 250),
                          branches=[dict(key=k, label=label, to=to) for k, label, to in edges]))

    def message(key, title, col, lane, body, target):
        step(key, "message", title, col, lane,
             dict(blocks=[dict(id=key + "_text", kind="text", text=body)]), ("next", "Next", target))

    def menu(key, title, col, question, options, timeout):
        step(key, "choices", title, col, 1, dict(question=question, saveTo=key,
             numberedFallback=True, timeoutMinutes=30,
             options=[dict(id=dest, label=label, to=dest) for label, dest in options]),
             ("timeout", "No reply in 30 min", timeout))

    def finish(key, col, lane, outcome):
        step(key, "end", outcome, col, lane, dict(outcome=outcome))

    step("start", "trigger", "Start with " + keyword, 0, 1,
         dict(connectionId=str(cid), enabled=True, priority=10, match="equals",
              keywords=[keyword], defaultReply=False, aiIntent=False),
         ("match", "Keyword matched", "welcome"), ("default", "No match", None))
    message("welcome", "Explain the demo", 1, 1,
            "Welcome to the gift studio demo! Try a gift enquiry without placing an order." if ig else
            "Welcome to ABC Laundry's demo! Try a pickup request without booking a collection.", "service")
    menu("service", "Choose a service", 2, "What would you like to do?",
         [("See sample prices", "prices"), ("Find a gift" if ig else "Plan a pickup", "city"),
          ("Finish", "exit")], "exit")
    message("prices", "Show sample prices", 3, 0,
            "Sample prices: a mini gift box is INR 499 and a deluxe box is INR 999." if ig else
            "Sample prices: wash and fold is INR 80/kg. A shirt press is INR 15.", "priced")
    finish("priced", 4, 0, "Price enquiry complete")
    finish("exit", 3, 2, "Closed or timed out")
    step("city", "ask", "Collect service city", 3, 1,
         dict(question="Which city should we deliver to? Try Chennai or Pune." if ig else
              "Which city is the pickup in? Try Chennai or Pune.", answerType="text", saveTo="city",
              validation=dict(rule="min_length", value="2", hint="At least two characters"),
              retryMessage="Please enter the full city name.", timeoutMinutes=30),
         ("valid", "City received", "area"), ("timeout", "No reply in 30 min", "expired"))
    finish("expired", 4, 2, "City request expired")
    step("area", "condition", "Is the city Chennai?", 4, 1,
         dict(matchAll=True, rules=[dict(field="city", operator="equals", value="Chennai")]),
         ("true", "Yes", "detail"), ("false", "No", "outside"))
    message("outside", "Explain coverage", 5, 0,
            "This demo covers Chennai only. We cannot serve {{city}} in this example.", "unserved")
    finish("unserved", 6, 0, "Outside service area")
    step("detail", "ask", "Ask for a gift note" if ig else "Ask for a pickup date", 5, 1,
         dict(question="What should the gift card say? Enter at least three characters." if ig else
              "Choose a pickup date within the next 14 days. Use YYYY-MM-DD.",
              answerType="text" if ig else "date", saveTo="note" if ig else "pickup_date",
              validation=dict(rule="min_length" if ig else "date_future", value="3" if ig else "14", hint=""),
              retryMessage="Please enter a longer note." if ig else "Use a future date within 14 days.",
              timeoutMinutes=30), ("valid", "Valid reply", "review"), ("timeout", "No reply", "abandoned"))
    finish("abandoned", 6, 2, "Details expired")
    menu("review", "Review and opt in", 6,
         ("Delivery to {{city}}. Gift note: {{note}}." if ig else "Pickup in {{city}} on {{pickup_date}}.")
         + " Would you like a demo recap in one minute?",
         [("Yes, send recap", "wait"), ("No thanks", "cancel")], "cancel")
    finish("cancel", 7, 2, "No reminder requested")
    step("wait", "delay", "Wait one minute", 7, 1, dict(amount=1, unit="minutes"),
         ("continue", "After 1 minute", "recap"))
    message("recap", "Personalized recap", 8, 1,
            "Your sample gift for {{city}} includes this card: {{note}}. No order was placed." if ig else
            "Your sample pickup is in {{city}} on {{pickup_date}}. No booking was made.", "done")
    finish("done", 9, 1, "Demo complete")
    return NewFlow(name=name, connection_id=cid, nodes=nodes)


def target(app_id):
    query = (select(workspaces.c.id, applications.c.id, applications.c.name).select_from(users)
             .join(memberships, memberships.c.user_id == users.c.id)
             .join(workspaces, workspaces.c.id == memberships.c.workspace_id)
             .join(applications, applications.c.workspace_id == workspaces.c.id)
             .where(users.c.issuer == "password", users.c.subject == EMAIL, users.c.status == "active",
                    ~users.c.is_platform_admin, memberships.c.active, memberships.c.role == "admin",
                    workspaces.c.provisioned_for_user_id == users.c.id, workspaces.c.status == "active"))
    if app_id:
        query = query.where(applications.c.id == app_id)
    with engine.connect() as db:
        rows = db.execute(query).all()
    if not rows:
        raise SystemExit(f"No active owned application for {EMAIL}. Check core.seed_accounts and membership.")
    if len(rows) != 1:
        raise SystemExit("Choose --app-id from: " + ", ".join(f"{name} ({aid})" for _, aid, name in rows))
    return rows[0]


def check_identity(db, row):
    if row.status != "WORKING":
        return f"status {row.status}; connect the account first"
    if (row.identity_status != "verified" or not row.provider_account_id
            or row.detected_account_id != row.provider_account_id):
        return "account identity unverified or mismatched"
    if row.provider == "meta":
        client, state, account = meta_instagram.prepare(db, row)
        if not client or str(meta_instagram.get(account, client["token"], fields="id")["id"]) != account:
            return "official Instagram account verification failed"
    elif row.provider == "instagrapi":
        _, state, account = instagram.prepare(db, row)
    else:
        if not row.session_name or not waha.ready(row):
            return "missing WAHA session or API configuration"
        waha.secret(row.workspace_id, row.id)
        state, account = waha.identity(row)
    if state != "WORKING" or account != row.provider_account_id:
        return f"live account check failed ({state}); check the original account"


def seed(tenant, app_id, channel, check_only=False):
    provider = OPTIONS[channel]
    if provider == "meta":
        channel = "instagram"
    with tenant_session(tenant) as db:
        if not allowed(db, tenant, f"{channel}.{provider}"):
            return "SKIP: channel disabled"
        rows = db.execute(select(connections).where(
            connections.c.workspace_id == tenant, connections.c.application_id == app_id,
            connections.c.channel == channel, connections.c.provider == provider,
            connections.c.status != "ARCHIVED").with_for_update()).all()
        if not rows:
            return "SKIP: no configured connection"
        if len(rows) != 1:
            return "SKIP: multiple connections; resolve account selection first"
        row = rows[0]
        reason = check_identity(db, row)
        if reason:
            return "SKIP: " + reason
        data = example(channel, row.id)
        validate_publish(data.nodes, row)
        fid = uuid5(row.id, "yimychat/channel-demo")
        existing = db.scalar(select(flows.c.id).where(flows.c.application_id == app_id,
            flows.c.connection_id == row.id, (flows.c.id == fid) | (flows.c.name == data.name)))
        if existing:
            return f"VERIFIED: existing automation unchanged /automations/{existing}"
        if check_only:
            return f"VERIFIED: ready for {data.name}"
        db.execute(flows.insert().values(id=fid, workspace_id=tenant, application_id=app_id,
            connection_id=row.id, name=data.name, draft_graph={"nodes": data.nodes}))
        return f"CREATED draft: {data.name} /automations/{fid}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel", choices=OPTIONS, help="Use instagram-meta for Unified Login. Default checks Instagrapi and WAHA.")
    parser.add_argument("--app-id", type=UUID)
    parser.add_argument("--check", action="store_true", help="Verify accounts without writing drafts")
    args = parser.parse_args()
    tenant, app_id, name = target(args.app_id)
    print(f"{EMAIL} | {name} ({app_id})")
    failed = False
    for channel in ([args.channel] if args.channel else CHANNELS):
        try:
            print(channel, seed(tenant, app_id, channel, args.check))
        except Exception as exc:
            # Never print provider responses or credentials.
            print(channel, "ERROR:", type(exc).__name__, exc.detail if isinstance(exc, HTTPException) else "")
            failed = True
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
