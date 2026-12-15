# GrokBot Desktop configuration

The packaged macOS app stores its SQLite data, selected working directory and
optional server configuration under the app's macOS Application Support folder.

To configure server-side keys such as `XAI_API_KEY`, `VISION_API_KEY` or
`KNOWLEDGE_AGENT_API_KEY`, create a `.env` file in:

`~/Library/Application Support/GrokBot/.env`

The file uses the same variables as the project's `.env.example`. It is kept
outside the `.app` bundle so upgrading the desktop app does not overwrite it.
