# Instagrapi pilot

Use KT-owned test accounts only. This unofficial integration may trigger restrictions or login challenges. Keep the API on localhost or behind HTTPS. Do not log authentication request bodies.

Install the dependencies listed in backend/pyproject.toml. Run alembic upgrade head from backend. In backend/.env set INSTAGRAM_SESSION_KEY to a Fernet key generated with cryptography. Keep the key private and stable across API and worker restarts. KT administrators manage access in Channel Management. Instagrapi defaults to enabled. Disable globally and explicitly enable test workspaces for a restricted pilot. Use Disconnect first to revoke a session.

Restart the API and existing worker. In another terminal from the repository root run:

    .\backend\.venv\Scripts\python.exe -m worker.instagram

Open Channels & Connections, sign into the test account with a current two-factor code if needed, and check the last inbox sync. Create a workflow bound to Instagram, publish a keyword and text response, and send the keyword from a second test account in an accepted one-to-one conversation.

The worker checks the latest 20 threads and up to 20 messages per thread every minute while active and about every three minutes after ten quiet minutes. The channel inbox reads saved messages from PostgreSQL only. Bursts can exceed that window. Pending requests, group chats, media, messages before connection or reconnection, and messages from the connected account are ignored. Choices use numbered text. The monitor checks both workers every 30 seconds when the session key is configured and an active workspace permits Instagram. Each writes a heartbeat every minute. Missing or three-minute-old heartbeats trigger a log warning and a KT email when configured. Recovery also triggers a notification.

A failed verification pauses the connection. Check the account in Instagram before reconnecting the same account. Ambiguous sends require manual review. Disconnect deletes the local session and attempts remote logout. If logout fails, revoke the device in Instagram.

