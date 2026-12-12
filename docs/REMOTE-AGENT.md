# Running the MCP from a remote AI agent (arena.ai/agent and friends)

Short answer: **a cloud agent cannot reach your machine, and you should not try
to let it.** What you *can* do — safely, in about five minutes — is give it a
door with a key you control, and take the key away when it is done. This page is
the exact recipe. Nothing here requires you to paste a secret into a chat box.

---

## 1 · The thing that trips everyone up

The kit has **two** network surfaces and they are not interchangeable:

| Surface | What it is | May be exposed? |
|---|---|---|
| `app/server.py` (the manager window's backend) | unauthenticated JSON API on `127.0.0.1`, controls **your credentials, your client configs, install/uninstall** | **Never.** It is local-only by design; `--lan` exists but is flagged unsafe in the code. |
| `mcp/server.py` (the MCP server) | stdio JSON-RPC, 35 tools, only reads/writes Resolve through Resolve's own local API | Yes — behind `cloudflared` **and** an auth layer |

So "put the manager on the internet so the agent can click Uninstall for me" is
the wrong move. The right move is the opposite: **expose the narrow thing, keep
the powerful thing home.**

---

## 2 · Why the agent cannot just "do the task on my computer"

`arena.ai/agent` runs in its own Linux sandbox with its own filesystem. It has no
route into your LAN, no SSH to your desktop, and no copy of your Resolve project.
Any design that depends on it "reaching in" needs three pieces that do not exist
by default: an inbound route, an identity, and a way to move files both ways.
You can supply all three with Cloudflare — that is what the rest of this page
does.

If the real goal is *"I don't want to use a terminal"*, you do not need a remote
agent at all: the installed app already does install, credential rotation, client
wiring and uninstall with clicks. Use the tunnel only when you genuinely want a
**cloud** agent to drive renders on a **local** Resolve.

---

## 3 · The safe topology

```
 cloud agent  ──HTTPS──▶  Cloudflare edge  ──▶  cloudflared  ──▶  mcp/server.py (stdio→HTTP shim)
 (arena.ai)               + Access policy                          your machine, 127.0.0.1
                          (identity check)                            │
                                                                      └─▶ Resolve scripting API
```

Three properties matter:

1. **No inbound port is opened on your router.** `cloudflared` dials out; the
   tunnel is outbound-only.
2. **The bridge never appears in the tunnel.** Only the MCP server's HTTP shim is
   published. Credentials and client configs stay behind the loopback wall.
3. **The tunnel is revocable from the browser.** Deleting the tunnel in the
   Cloudflare dashboard kills access instantly, no restart of anything.

---

## 4 · Step by step

### 4.1 — Put the MCP server behind a local HTTP shim

`mcp/server.py` speaks stdio. Cloudflare cannot speak stdio. Put a shim in front
of it that speaks streamable HTTP on loopback:

```bash
# one-time, on your machine
pip install "mcp[cli]"
mcp run "$HOME/.local/share/alomato-resolve/mcp/server.py" \
    --transport streamable-http --host 127.0.0.1 --port 8799
```

Check it locally first — this must succeed *before* the tunnel exists:

```bash
curl -s http://127.0.0.1:8799/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"probe","version":"0"}}}'
```

You want `"serverInfo": {"name": "alomato-resolve", ...}` and a 35-tool list.

### 4.2 — Open the tunnel

```bash
# install once
curl -L -o cloudflared \
  https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
chmod +x cloudflared && sudo mv cloudflared /usr/local/bin/

# a named tunnel (not a quick tunnel — quick tunnels are public and untracked)
cloudflared tunnel login
cloudflared tunnel create alomato-mcp
cloudflared tunnel route dns alomato-mcp mcp.yourdomain.tld
```

`~/.cloudflared/config.yml`:

```yaml
tunnel: alomato-mcp
credentials-file: /home/YOU/.cloudflared/<tunnel-id>.json
ingress:
  - hostname: mcp.yourdomain.tld
    service: http://127.0.0.1:8799
  - service: http_status:404
```

```bash
cloudflared tunnel run alomato-mcp
```

### 4.3 — Put an identity check in front of it

Do **not** rely on a secret URL. In the Cloudflare dashboard:

- Zero Trust → Access → Applications → *Self-hosted* → `mcp.yourdomain.tld`
- Policy: `Action = Service Auth`, and issue a **service token**.
- The agent then sends `CF-Access-Client-Id` / `CF-Access-Client-Secret`.

That is the only credential the agent ever holds, and it can be:
- scoped to **this one hostname**,
- given a **72-hour expiry**,
- revoked with one click, and
- **rotated without touching your machine**.

Infrastructure-as-code version, if you prefer it in the repo:

```bash
curl -X POST "https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/access/apps" \
  -H "Authorization: Bearer $CF_API_TOKEN" -H 'content-type: application/json' \
  -d '{"name":"alomato-mcp","domain":"mcp.yourdomain.tld","type":"self_hosted",
       "session_duration":"72h"}'
```

### 4.4 — Tell the agent the two facts it needs

> The MCP server is at `https://mcp.yourdomain.tld/mcp` (streamable HTTP).
> Send `CF-Access-Client-Id` and `CF-Access-Client-Secret` on every request.
> Call `resolve_status` first; if it reports `not connected`, stop — Resolve is
> closed on my desktop and no render can run.

Nothing else. **Do not put your Pexels/HF/Cloudflare API keys in that message.**
Those live in `~/.local/share/alomato-resolve/credentials.env` (mode 0600) and
are read by the server itself; the agent never needs to see them.

### 4.5 — Handing files back and forth

A cloud agent cannot write to your disk, so results come home one of two ways:

- **Small artifacts** (plans, JSON, plates) — return them as tool output / text.
- **Renders and plates** — use an R2 bucket as a relay. Grant the agent a
  token scoped to that bucket only, and pull the files down yourself:

```bash
rclone copy r2:alomato-relay/out/ ./projects/resolve-demo/out/ --progress
```

Never give a relay token write access to anything but the relay bucket.

---

## 5 · What this buys you, honestly

| Want | Does the tunnel give it? |
|---|---|
| Drive renders from a cloud chat | Yes |
| Keep Resolve's own automation limits away from the agent | Yes — the agent only sees the 35 tools, never Resolve internals |
| Let the agent rotate your API keys | **No, on purpose.** Rotation stays in the local manager window. A remote agent that can rotate your keys is a remote agent that can exfiltrate them. |
| Let the agent uninstall the kit | **No, on purpose.** Uninstall stays local. Uninstalling is not an agent task. |
| Work when your desktop is asleep | No. Resolve must be running and the machine awake. |

The division is deliberate: **the tunnel carries work, the loopback carries
control.**

---

## 6 · Tear-down, in order

1. Delete the Access application → the hostname stops answering.
2. `cloudflared tunnel delete alomato-mcp` → the route is gone.
3. `pkill -f "cloudflared tunnel run"` → the last process exits.
4. Rotate the service token if it was ever pasted anywhere it shouldn't be.

If you suspect a leak, do 1 and 4 first; they are instant and do not require the
machine to be awake.

---

## 7 · The alternative that needs no Cloudflare at all

If you only wanted "no terminal", stop reading: open **Alomato Resolve MCP
Manager** from the application menu. Install, credentials, client wiring and
uninstall are all in that window. The tunnel is for the much narrower case of a
*cloud* agent pressing buttons on a *local* Resolve, and it is optional
infrastructure, not a requirement of the kit.
