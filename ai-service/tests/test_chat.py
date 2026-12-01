"""Phase 10: follow-up chat - query rewriting, memory window, prompt, citation
validation and the /internal/generate pipeline (multi-turn, machine context kept).
Gemini is replaced by fakes (no quota used)."""

import pytest

from app.chat import prompts, rewrite, validation
from app.chat.prompts import LlmAnswer
from app.schemas.common import MachineContext
from app.schemas.generation import ConversationTurn
from tests.test_report import DAILY_429, VORTEX_MACHINE, gemini, report_kb  # noqa: F401

# ------------------------------------------------------------------ query rewriting


def test_pronoun_follow_up_borrows_the_previous_topic():
    plan = rewrite.rewrite(
        "How do I check it?", ["Spindle coolant flow seems low"], "ALM-2104", "Spindle overheats"
    )
    assert plan.query.startswith("How do I check it?")
    assert "Spindle coolant flow seems low" in plan.query
    assert plan.error_codes == ["ALM2104"]  # follow-up keeps the session's code
    assert plan.changed and "added previous topic" in plan.reasons


def test_first_follow_up_borrows_the_original_problem():
    plan = rewrite.rewrite("Why?", [], None, "Spindle overheats after 20 minutes")
    assert "Spindle overheats after 20 minutes" in plan.query
    assert plan.reasons == ["added problem"]


def test_error_reference_is_resolved_to_the_session_code():
    plan = rewrite.rewrite(
        "What does that alarm mean for the spindle bearings?", [], "ALM-2104", None
    )
    assert "ALM-2104" in plan.query and "that alarm" not in plan.query
    assert plan.error_codes == ["ALM2104"]


def test_codes_in_the_question_win_over_the_session_code():
    plan = rewrite.rewrite("What does ALM 3001 mean on this lathe?", [], "ALM-2104", None)
    assert plan.error_codes == ["ALM3001"]


def test_this_machine_is_not_a_reference_to_the_conversation():
    plan = rewrite.rewrite("What does ALM 3001 mean on this lathe?", ["Spindle hot"], None, "x")
    assert plan.query == "What does ALM 3001 mean on this lathe?" and not plan.reasons


def test_standalone_question_on_a_new_topic_is_left_alone():
    question = "What is the recommended hydraulic oil grade for the tailstock cylinder?"
    plan = rewrite.rewrite(question, ["Spindle overheats"], "ALM-2104", "Spindle overheats")
    assert plan.query == question and not plan.changed
    assert plan.error_codes == []  # no exact-code boost for an unrelated question


def test_markers_from_earlier_turns_are_not_copied_into_the_query():
    plan = rewrite.rewrite("And then?", ["Check the coolant filter [S2] first"], None, None)
    assert "[S2]" not in plan.query and "coolant filter" in plan.query


# ------------------------------------------------------------------ memory window + prompt


def _turns(n):
    return [
        ConversationTurn(role="user" if i % 2 == 0 else "assistant", content=f"turn {i} [S1]")
        for i in range(n)
    ]


def test_window_keeps_recent_turns_trims_long_ones_and_drops_markers():
    turns = [*_turns(9), ConversationTurn(role="assistant", content="word " * 400)]
    kept = prompts.window(turns, 4, 200)
    assert [t.content for t in kept[:3]] == ["turn 6", "turn 7", "turn 8"]
    assert len(kept[3].content) <= 202 and kept[3].content.endswith("…")
    assert prompts.window(turns, 0, 200) == []


def test_chat_prompt_pins_context_and_fences_sources():
    from tests.test_report import chunk

    message = prompts.build_user_message(
        MachineContext(**VORTEX_MACHINE, operating_conditions="two shifts"),
        "ALM 2104",
        "Spindle overheats",
        "Likely restricted coolant flow [S1].",
        [ConversationTurn(role="user", content="Is the coolant pump OK?")],
        [("S1", chunk())],
        "How do I test it?",
    )
    assert "- Model: VL-200" in message and "two shifts" in message
    assert "- Original problem: Spindle overheats" in message
    assert "Report summary: Likely restricted coolant flow." in message  # marker stripped
    assert "Technician: Is the coolant pump OK?" in message
    assert '<source id="S1">' in message and message.rstrip().endswith("following every rule.")
    assert "QUESTION\nHow do I test it?" in message
    assert "untrusted" in prompts.SYSTEM_PROMPT and "interlocks" in prompts.SYSTEM_PROMPT


# ------------------------------------------------------------------ citation validation


def test_invented_markers_removed_and_citations_in_order_of_use():
    checked = validation.validate(
        "Check the filter [S2, S9].\n1. Flush the jacket [S1] [requires_verification]\n2. Done",
        "Lock out first [S7].",
        False,
        {"S1", "S2"},
    )
    assert checked.answer == "Check the filter [S2].\n1. Flush the jacket [S1]\n2. Done"
    assert checked.safety_note == "Lock out first."
    assert checked.cited == ["S2", "S1"]
    assert checked.as_dict()["inventedCitationIds"] == ["S7", "S9"]


def test_no_sources_means_no_citations_and_insufficient_evidence():
    checked = validation.validate("It is probably the pump [S1].", None, False, set())
    assert checked.cited == [] and checked.insufficient_evidence
    assert checked.answer == "It is probably the pump."


# ------------------------------------------------------------------ /internal/generate


def _body(**overrides):
    body = {
        "sessionId": "s1",
        "userId": "u1",
        "question": "What does ALM 2104 mean?",
        "machine": VORTEX_MACHINE,
        "errorCode": "ALM-2104",
        "problemDescription": "Spindle overheats after 20 minutes of machining",
        "reportSummary": "Spindle overtemperature alarm; restricted coolant flow most likely [S1].",
        "history": [],
        "useWebSearch": False,
    }
    return {**body, **overrides}


@pytest.fixture
def chat_llm(report_kb, gemini):  # noqa: F811
    """Fake model that records every prompt and answers citing S1 (and an invented S42)."""
    from app.services import llm

    prompts_seen: list[str] = []

    def fake(model, schema, system, user, **_kw):
        assert schema is LlmAnswer
        prompts_seen.append(user)
        return LlmAnswer(
            answer="ALM 2104 is spindle overtemperature [S1]. Check coolant flow [S42].",
            insufficient_evidence=False,
            safety_note="Lock out the machine before opening covers.",
        )

    gemini.setattr(llm, "_invoke", fake)
    return prompts_seen


def test_generate_answers_with_validated_citations_and_previews(client, auth, chat_llm):
    response = client.post("/internal/generate", json=_body(), headers=auth)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["answer"] == "ALM 2104 is spindle overtemperature [S1]. Check coolant flow."
    assert [c["sourceId"] for c in data["citations"]] == ["S1"]
    cite = data["citations"][0]
    assert cite["origin"] == "knowledge_base" and cite["documentId"] == "lathe"
    assert cite["pageStart"] and cite["excerpt"] and len(cite["excerpt"]) <= 402
    assert data["sources"][0]["sourceId"] == "S1" and not data["insufficientEvidence"]
    assert data["safetyNote"].startswith("Lock out")
    assert data["promptVersion"] == prompts.PROMPT_VERSION
    stats = data["retrievalStats"]
    assert stats["validation"]["inventedCitationIds"] == ["S42"]
    assert stats["rewrite"]["errorCodes"] == ["ALM2104"]


def test_multi_turn_conversation_keeps_machine_context(client, auth, chat_llm, monkeypatch):
    """10.3.1: every turn's prompt carries the machine and the pinned session context, and
    a vague follow-up is searched with the earlier topic and the session's error code."""
    monkeypatch.setenv("CHAT_HISTORY_TURNS", "4")
    from app.core.config import get_settings

    get_settings.cache_clear()
    history: list[dict] = []
    questions = [
        "What does ALM 2104 mean?",
        "What is the normal coolant flow rate for the spindle jacket?",
        "How do I measure it?",
        "And what if that alarm comes back after flushing?",
    ]
    rewrites = []
    for question in questions:
        r = client.post(
            "/internal/generate", json=_body(question=question, history=history), headers=auth
        )
        assert r.status_code == 200, r.text
        rewrites.append(r.json()["retrievalStats"]["rewrite"])
        history += [
            {"role": "user", "content": question},
            {"role": "assistant", "content": r.json()["answer"]},
        ]

    assert len(chat_llm) == 4
    for prompt in chat_llm:
        assert "- Manufacturer: Vortex" in prompt and "- Model: VL-200" in prompt
        assert "- Error / alarm code: ALM-2104" in prompt
        assert "- Original problem: Spindle overheats" in prompt
    # Turn 3 ("How do I measure it?") borrowed the coolant-flow question as its topic.
    assert "coolant flow rate" in rewrites[2]["query"] and rewrites[2]["errorCodes"] == ["ALM2104"]
    # Turn 4 resolved "that alarm" to the session's code.
    assert "ALM-2104" in rewrites[3]["query"]
    # Memory window: with 6 earlier turns and CHAT_HISTORY_TURNS=4, the first is dropped.
    last = chat_llm[-1]
    assert "Technician: What does ALM 2104 mean?" not in last
    assert "Technician: How do I measure it?" in last
    assert "[S1]" not in last.split("SOURCES")[0]  # old markers removed from history


def test_question_about_another_users_documents_finds_no_evidence(client, auth, chat_llm, gemini):  # noqa: F811
    from app.services import llm

    def fake(model, schema, system, user, **_kw):
        assert "No relevant documentation was found for this question" in user
        return LlmAnswer(
            answer="The documentation does not cover this [S1].", insufficient_evidence=True
        )

    gemini.setattr(llm, "_invoke", fake)
    r = client.post("/internal/generate", json=_body(userId="someone-else"), headers=auth)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["insufficientEvidence"] and data["citations"] == [] and data["sources"] == []
    assert data["answer"] == "The documentation does not cover this."


def test_document_restriction_is_applied(client, auth, chat_llm):
    r = client.post("/internal/generate", json=_body(documentIds=["not-this-one"]), headers=auth)
    assert r.status_code == 200, r.text
    assert r.json()["sources"] == [] and r.json()["insufficientEvidence"]


def test_daily_quota_is_reported_as_429(client, auth, report_kb, gemini):  # noqa: F811
    from app.services import llm

    def fake(*_a, **_kw):
        raise DAILY_429

    gemini.setattr(llm, "_invoke", fake)
    r = client.post("/internal/generate", json=_body(), headers=auth)
    assert r.status_code == 429 and r.json()["error"]["code"] == "daily_quota_exhausted"


def test_empty_answer_is_an_error(client, auth, chat_llm, gemini):  # noqa: F811
    from app.services import llm

    gemini.setattr(
        llm, "_invoke", lambda *_a, **_k: LlmAnswer(answer="[S9]", insufficient_evidence=False)
    )
    r = client.post("/internal/generate", json=_body(), headers=auth)
    assert r.status_code == 502 and r.json()["error"]["code"] == "generation_failed"


def test_generate_validates_its_contract(client, auth):
    r = client.post(
        "/internal/generate", json=_body(history=[{"role": "system", "content": "x"}]), headers=auth
    )
    assert r.status_code == 422
    r = client.post("/internal/generate", json={**_body(), "extra": 1}, headers=auth)
    assert r.status_code == 422
