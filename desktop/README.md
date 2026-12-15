# GrokBot Desktop configuration

By default, the macOS app first connects to an already-running web service at
`http://127.0.0.1:3060`. In that shared-service mode, the desktop and web
clients see the exact same Bots, teams, conversations, memories and routines,
because both use that service's SQLite databases.

If no web service is available at that address, the desktop app starts an
isolated local fallback service and stores its SQLite data, selected working
directory and optional server configuration under the app's macOS Application
Support folder. The sidebar labels this state as `本机独立服务`; start the web
service and reopen the app to switch to `共享服务`.

To use a different shared service address, set `GROKBOT_SHARED_URL` before
launching the app (for example `http://192.168.1.20:3060`). The service must be
reachable from the Mac and must be configured to accept the connection.

To configure server-side keys such as `XAI_API_KEY`, `VISION_API_KEY` or
`KNOWLEDGE_AGENT_API_KEY`, create a `.env` file in:

`~/Library/Application Support/GrokBot/.env`

The file uses the same variables as the project's `.env.example`. It is kept
outside the `.app` bundle so upgrading the desktop app does not overwrite it.
