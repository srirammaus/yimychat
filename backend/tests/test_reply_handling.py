"""The database test uses a disposable database. No channel sends are performed."""
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import select

from ai.choices import local_choice, recognition_issue
from core.api import app
from core.db import engine, tenant_session
from core.flows import validate_publish
from core.inbound import enqueue
from core.models import connections, jobs, messages, runs
from worker.engine.runtime import advance
from worker.engine.turns import turn


def step(key, kind, config, **edges):
    return dict(id=key, type=kind, config=config, branches=[dict(key=k,to=v) for k,v in edges.items()])


def graph(kind, **config):
    settings = dict(question="Prompt", saveTo="answer", **config)
    edges = {"timeout":"expired"}
    if kind == "choices":
        settings.update(numberedFallback=True, options=[dict(id="one", label="First", to="done")])
    else:
        settings.update(answerType="number")
        edges["valid"] = "done"
    if config.get("invalidReplyMode") == "branch":
        edges["invalid"] = "fallback"
    if "maxInvalidReplies" in config:
        edges["retry_limit"] = "fallback"
    nodes = [step("start","trigger",dict(connectionId="c",keywords=["hi"]),match="question"),
             step("question", kind, settings, **edges), step("done","end",{}), step("expired","end",{})]
    if "fallback" in edges.values():
        nodes.append(step("fallback","message",dict(blocks=[dict(kind="text",text="Help")])))
    return {"nodes":nodes}


NOW = datetime.now(timezone.utc)


def resume(flow, state, reply):
    return advance(flow, state["node_id"], state["variables_json"], NOW+timedelta(minutes=1),
                   resume=True, choices=state["expected_choices_json"], reply=reply)


class Handling(unittest.TestCase):
    def test_choice_recognition(self):
        flow = graph("choices",maxInvalidReplies=2)
        cfg = flow["nodes"][1]["config"]
        cfg["options"][0].update(label="Option {{letter}}",aliases=["rates","the cost"])
        state, output = advance(flow,"question",{"letter":"A"},NOW)
        self.assertIn("1. Option A",output[0][1])
        for word in ["1","Option A","optionA","RATES","thecost"]:
            done,_ = resume(flow,state,word)
            self.assertEqual(done["variables_json"]["answer"],"one")
        waiting = state["expected_choices_json"]
        self.assertEqual(local_choice(cfg,waiting,"the cost please"),(None,False))
        self.assertEqual(local_choice(dict(cfg,matchLabels=False),waiting,"OptionA"),(None,False))
        self.assertEqual(local_choice(dict(cfg,matchAliases=False),waiting,"rates"),(None,False))
        again,_ = resume(flow,state,"rate")
        self.assertEqual(again["expected_choices_json"]["_invalidReplies"],1)
        self.assertEqual(resume(flow,again,"rates")[0]["variables_json"]["answer"],"one")

    def test_choice_validation(self):
        options = [dict(id="a",label="Option A"),dict(id="b",label="Option B",aliases=["OptionA"])]
        cfg = dict(aiIntent=True,options=options)
        self.assertIn("workspace",recognition_issue(cfg,False))
        self.assertIn("share",recognition_issue(cfg,True))
        self.assertEqual(local_choice(cfg,{"1":options[0],"2":options[1]},"optiona"),(None,False))
        options[1]["aliases"] = ["1"]
        self.assertIn("Numbers",recognition_issue(cfg,True))
        options[1]["aliases"] = ["booking"]
        self.assertIsNone(recognition_issue(cfg,True))

    def test_legacy_defaults(self):
        for kind in ("ask","choices"):
            flow = graph(kind)
            state, prompt = advance(flow, "question", {}, NOW)
            self.assertEqual(state["waiting_until"], NOW+timedelta(minutes=30))
            for _ in range(6):
                state, output = resume(flow,state,"bad")
                self.assertEqual(output, ([("ask","Please try again.")] if kind=="ask" else [])+prompt)
                self.assertEqual(state["variables_json"], {})
                self.assertEqual(state["waiting_until"], NOW+timedelta(minutes=31))
            self.assertEqual(resume(flow,state,None)[0]["node_id"],"expired")

    def test_limit_message_only_success_and_timeout(self):
        for kind in ("ask","choices"):
            flow = graph(kind, invalidReplyMode="message", retryMessage="Try 1",
                         maxInvalidReplies=3, timeoutMinutes=5)
            state, _ = advance(flow, "question", {}, NOW)
            for invalid in ("bad","_invalidReplies"):
                state, output = resume(flow,state,invalid)
                self.assertEqual(output, [(kind,"Try 1")])
                self.assertEqual(state["waiting_until"], NOW+timedelta(minutes=6))
                self.assertEqual(state["variables_json"], {})
            self.assertEqual(resume(flow,state,None)[0]["node_id"],"expired")
            done, _ = resume(flow,state,"1")
            self.assertEqual(done["variables_json"], {"answer":"one" if kind=="choices" else "1"})
            self.assertEqual(done["expected_choices_json"], {})
            end, output = resume(flow,state,"bad")
            self.assertEqual(end["node_id"], "fallback")
            self.assertEqual(end["variables_json"], {})
            self.assertIsNone(end["waiting_until"])
            self.assertEqual(output,[("message","Help")])

    def test_immediate_branch_and_reentry(self):
        for kind in ("ask","choices"):
            for cfg in ({"invalidReplyMode":"branch"}, {"maxInvalidReplies":1}):
                flow = graph(kind,**cfg)
                state,_ = advance(flow,"question",{},NOW)
                self.assertEqual(resume(flow,state,"oops")[1],[("message","Help")])
            flow = graph(kind,maxInvalidReplies=2,retryMessage="Oops")
            flow["nodes"][-1]["branches"] = [dict(key="next",to="question")]
            state,prompt = advance(flow,"question",{},NOW)
            for _ in range(2):
                state,out = resume(flow,state,"bad")
                self.assertEqual(out,[(kind,"Oops")]+prompt)
                state,out = resume(flow,state,"bad")
                self.assertEqual(out,[("message","Help")]+prompt)

    def test_publication(self):
        channel = SimpleNamespace(id="c",channel="whatsapp",provider="waha",status="WORKING",
                                  capabilities_json=dict(text="native",choices="fallback"))
        for kind in ("choices","ask"):
            for cfg in ({},dict(timeoutMinutes=1),dict(invalidReplyMode="branch"),dict(maxInvalidReplies=3)):
                validate_publish(graph(kind,**cfg)["nodes"],channel)
            for cfg in (dict(timeoutMinutes=""),dict(timeoutMinutes=True),dict(timeoutMinutes=1.2),
                        dict(timeoutMinutes=0),dict(timeoutMinutes=525601),dict(maxInvalidReplies=0),
                        dict(maxInvalidReplies=True),dict(maxInvalidReplies=2.5),dict(invalidReplyMode="missing"),
                        dict(invalidReplyMode="message",retryMessage=" "),dict(invalidReplyMode="branch",maxInvalidReplies=1)):
                with self.assertRaises(HTTPException) as error:
                    validate_publish(graph(kind,**cfg)["nodes"],channel)
                self.assertEqual(error.exception.status_code,422)
            for target in (None,"start","question","unknown"):
                nodes = graph(kind,maxInvalidReplies=2)["nodes"]
                nodes[1]["branches"][-1]["to"] = target
                with self.assertRaises(HTTPException):
                    validate_publish(nodes,channel)

    def test_published_conversation_and_stale_timer(self):
        client = TestClient(app)
        result = client.post("/auth/register", json=dict(email=f"{uuid4()}@example.org",
                             password=str(uuid4()),business="Replies"))
        self.assertEqual(result.status_code,204)
        ws = client.get("/auth/me").json()["workspaces"][0]
        tenant, aid = ws["id"], ws["applications"][0]["id"]
        with engine.begin() as db:
            link = db.execute(connections.insert().values(workspace_id=tenant,application_id=aid,
                provider="waha", channel="whatsapp", provider_account_id=str(uuid4().int),
                identity_status="verified",config_json={},capabilities_json=dict(text="native",choices="fallback"),
                status="WORKING").returning(connections)).one()
        nodes = graph("choices",maxInvalidReplies=2,timeoutMinutes=4)["nodes"]
        nodes[0]["config"]["connectionId"]=str(link.id)
        nodes[2]=step("done","ask",dict(question="Number?",answerType="number",saveTo="count",
            maxInvalidReplies=2,timeoutMinutes=1,retryMessage="Digits only"),retry_limit="fallback",timeout="expired")
        url = "/apps/"+aid+"/flows"
        response = client.post(url,json=dict(name="Menu",connection_id=str(link.id),nodes=nodes))
        path = url+"/"+response.json()["id"]
        self.assertEqual(client.post(path+"/publish", json={"revision":0}).status_code,200)

        def event(sender, reply=None, timer=None):
            with tenant_session(tenant) as db:
                if timer is None:
                    enqueue(db,link,sender,str(uuid4()),reply)
                    job = db.execute(select(jobs).where(jobs.c.kind=="inbound",jobs.c.status=="pending")).one()
                else:
                    job = timer
                turn(db,job)
                db.execute(jobs.update().where(jobs.c.id==job.id).values(status="done"))
                state = db.execute(select(runs).where(runs.c.conversation_id==job.conversation_id)).one()
                latest = db.execute(select(jobs).where(jobs.c.conversation_id==job.conversation_id,
                    jobs.c.kind=="timer").order_by(jobs.c.created_at.desc())).first()
                return state,latest

        _,old = event("111","hi")
        retry,_ = event("111","oops")
        self.assertEqual(event("111",timer=old)[0].revision,retry.revision)
        event("222","hi")
        self.assertEqual(event("222","oops")[0].status,"waiting")
        self.assertEqual(event("111","1")[0].node_id,"done")
        self.assertEqual(event("111","oops")[0].status,"waiting")
        self.assertEqual(event("111","oops")[0].node_id,"fallback")
        second,current = event("222","1")
        self.assertEqual(second.node_id,"done")
        self.assertEqual(event("222",timer=current)[0].node_id,"expired")
        with tenant_session(tenant) as db:
            replies = [m["text"] for m in db.scalars(select(messages.c.payload_json)
                       .where(messages.c.direction=="outbound"))]
            self.assertEqual(replies.count("Help"),1)
            self.assertEqual(replies.count("Digits only"),1)
            db.execute(jobs.update().values(status="done"))
