# Instagrapi pilot

Use KT-owned test accounts only. This unofficial integration may trigger restrictions or login challenges. Keep the API on localhost or behind HTTPS. Do not log authentication request bodies.

Install the dependencies listed in backend/pyproject.toml. Run alembic upgrade head from backend. In backend/.env set INSTAGRAPI_APP_IDS to an explicit comma-separated list of permitted application UUIDs and INSTAGRAM_SESSION_KEY to a Fernet key generated with cryptography. Keep the key private and stable across API and worker restarts. Removing an application from the list disables it on restart. Use Disconnect first to revoke its session.

Restart the API and existing worker. In another terminal from the repository root run:

    .\backend\.venv\Scripts\python.exe -m worker.instagram

Open Channels & Connections, sign into the test account with a current two-factor code if needed, and check the last inbox sync. Create a workflow bound to Instagram, publish a keyword and text response, and send the keyword from a second test account in an accepted one-to-one conversation.

The worker checks the latest 20 threads and up to 20 messages per thread every minute. Bursts can exceed that window. Pending requests, group chats, media, messages before connection or reconnection, and messages from the connected account are ignored. Choices use numbered text. The monitor checks both workers every 30 seconds when INSTAGRAPI_APP_IDS is set. Each writes a heartbeat every minute. Missing or three-minute-old heartbeats trigger a log warning and a KT email when configured. Recovery also triggers a notification.

A failed verification pauses the connection. Check the account in Instagram before reconnecting the same account. Ambiguous sends require manual review. Disconnect deletes the local session and attempts remote logout. If logout fails, revoke the device in Instagram.

