"""A slow memory card must not change what the page says about a tool. Run: python3 tests/slow_card_test.py"""
import os, sqlite3, sys, tempfile
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../app"))
import agent, telemetry

path = os.path.join(tempfile.mkdtemp(), "t.sqlite")
assert telemetry.rows(path, "select 1") is None                     # The tool did not create its database yet.
db = sqlite3.connect(path); db.execute("create table a (x)"); db.commit()
assert telemetry.rows(path, "select * from b") is None              # The table is not there yet.
assert telemetry.rows(path, "select * from a") == []

def tool(): telemetry.rows(path, "select * from a"); return {"running": True, "state": ["good", "Running"]}
telemetry.READERS["speedtest"] = tool
assert "age" not in agent.read_tool("speedtest")
db.execute("begin exclusive")                                       # A slow write locks the database.
d = agent.read_tool("speedtest"); assert d["state"] == ["good", "Running"] and "age" in d
agent.GOOD.clear(); assert agent.read_tool("speedtest")["state"] == ["warn", "Reading the data"]
db.rollback(); assert "age" not in agent.read_tool("speedtest")
print("ok")
