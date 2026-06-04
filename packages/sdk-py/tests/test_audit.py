import pytest
from agentguard.audit_logger import AuditLogger
from agentguard.types import AuditEntry


def make_entry(**overrides) -> AuditEntry:
    base = AuditEntry(
        timestamp="2024-06-04T12:00:00.000Z",
        tool_name="read_db",
        params={"table": "users", "id": 42},
        decision="allowed",
        reason='Policy rule "allow-reads" matched',
        rule_matched="allow-reads",
    )
    for k, v in overrides.items():
        setattr(base, k, v)
    return base


@pytest.fixture
def logger():
    lg = AuditLogger(":memory:")
    yield lg
    lg.close()


class TestAuditLogger:
    def test_log_returns_entry_with_id(self, logger):
        entry = logger.log(make_entry())
        assert entry.id is not None
        assert isinstance(entry.id, int)

    def test_ids_increment(self, logger):
        a = logger.log(make_entry())
        b = logger.log(make_entry())
        assert b.id > a.id

    def test_different_decisions(self, logger):
        for decision in ("allowed", "blocked", "pending"):
            logger.log(make_entry(decision=decision))
        entries = logger.get_entries()
        decisions = {e.decision for e in entries}
        assert {"allowed", "blocked", "pending"}.issubset(decisions)

    def test_params_round_trip(self, logger):
        params = {"table": "payments", "amount": 1000, "currency": "USD"}
        logger.log(make_entry(params=params))
        entry = logger.get_entries(limit=1)[0]
        assert entry.params == params

    def test_duration_ms_stored(self, logger):
        logger.log(make_entry(duration_ms=42))
        entry = logger.get_entries(limit=1)[0]
        assert entry.duration_ms == 42

    def test_duration_ms_none_when_not_provided(self, logger):
        logger.log(make_entry(duration_ms=None))
        entry = logger.get_entries(limit=1)[0]
        assert entry.duration_ms is None

    def test_limit_respected(self, logger):
        for _ in range(5):
            logger.log(make_entry())
        assert len(logger.get_entries(limit=3)) == 3

    def test_filter_by_decision(self, logger):
        logger.log(make_entry(decision="allowed"))
        logger.log(make_entry(decision="blocked"))
        logger.log(make_entry(decision="blocked"))
        blocked = logger.get_entries(decision="blocked")
        assert len(blocked) == 2
        assert all(e.decision == "blocked" for e in blocked)

    def test_stats(self, logger):
        for decision in ("allowed", "allowed", "blocked", "pending", "approved"):
            logger.log(make_entry(decision=decision))
        stats = logger.get_stats()
        assert stats["total"]   == 5
        assert stats["allowed"] == 2
        assert stats["blocked"] == 1
        assert stats["denied"]  == 0
