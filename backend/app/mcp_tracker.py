"""The agent's side of MCP: a client for the tracker server.

In the app, the tracker server runs as a subprocess and we talk to it over
stdio. Tests pass the server object itself, which the SDK connects in-process.
"""
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from mcp import Client, StdioServerParameters
from mcp.server import MCPServer


class TrackerToolError(Exception):
    pass


class MCPTracker:
    def __init__(self, client: Client):
        self.client = client

    async def call(self, tool: str, args: dict) -> dict:
        result = await self.client.call_tool(tool, args)
        if result.is_error:
            text = " ".join(getattr(c, "text", "") for c in result.content)
            raise TrackerToolError(text or f"{tool} failed")
        return result.structured_content or {}


@asynccontextmanager
async def connect_tracker(server: MCPServer | None = None):
    """Yield an MCPTracker. With no server given, start the stdio subprocess."""
    # The SDK passes only a safe default environment to the subprocess (PATH, HOME...),
    # so the database URL has to be handed over explicitly.
    env = {"DATABASE_URL": os.environ["DATABASE_URL"]} if os.getenv("DATABASE_URL") else {}
    target = server or StdioServerParameters(
        command=sys.executable, args=["-m", "app.tracker_server"],
        cwd=str(Path(__file__).resolve().parents[1]), env=env,
    )
    async with Client(target) as client:
        yield MCPTracker(client)
