# StellaSmartBot Mac configuration

By default, the macOS app first connects to an already-running web service at
`http://127.0.0.1:3060`. In that shared-service mode, the desktop and web
clients see the exact same Bots, teams, conversations, memories and routines,
because both use that service's SQLite databases.

If no web service is available at that address, the desktop app starts the
service on the same address and uses the same SQLite files as the web client.
It does not start a second database on a random port.

To use a different shared service address, set `STELLASMARTBOT_SHARED_URL`
before launching the app (for example `http://192.168.1.20:3060`). The previous
`GROKBOT_SHARED_URL` variable remains supported for compatibility. The service
must be reachable from the Mac and configured to accept the connection.

To configure server-side keys such as `XAI_API_KEY`, `VISION_API_KEY` or
`KNOWLEDGE_AGENT_API_KEY`, create a `.env` file in:

`~/Library/Application Support/StellaSmartBot/.env`

The file uses the same variables as the project's `.env.example`. It is kept
outside the `.app` bundle so upgrading the desktop app does not overwrite it.
