"""Local stdio MCP service. Tools never contact external business systems."""

from mcp.server.fastmcp import FastMCP

from . import skills

server = FastMCP("RelayOps")
for skill in (
    skills.query_orders,
    skills.query_fleet,
    skills.estimate_eta,
    skills.estimate_budget,
    skills.create_ticket,
):
    server.add_tool(skill)

if __name__ == "__main__":
    server.run(transport="stdio")
