# Official Instagram messaging in YimyChat

The official channel uses Meta Unified Login. Start with one test workspace and one Instagram professional account. Keep the Instagrapi account separate. No login password is collected by YimyChat for this channel.

## 1. Get a public HTTPS address for local development

Run these PowerShell commands from F:\YimyChat\yimychat. The database in this workspace already has migration 013. On another installation, run the migration first.

```powershell
Push-Location backend
.\.venv\Scripts\alembic.exe upgrade head
Pop-Location
```

Start the limited callback service in its own terminal.

```powershell
.\backend\.venv\Scripts\python.exe -m uvicorn core.meta_gateway:app --app-dir backend --host 127.0.0.1 --port 8011 --no-access-log
```

Install [cloudflared for Windows](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) if needed. In a second terminal, start a temporary [Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

```powershell
cloudflared tunnel --url http://127.0.0.1:8011
```

Copy the generated HTTPS origin, for example `https://example.trycloudflare.com`. Keep both terminals running. Only the OAuth callback and webhook should be exposed. A new Quick Tunnel can change the hostname, requiring an update in Meta and YimyChat. Use a stable HTTPS domain for production or if Meta rejects a temporary domain.

## 2. Configure the dashboard and backend

Use **API setup with Unified login** in the Meta App Dashboard. Select or create an Instagram compatible configuration with `instagram_basic` and `instagram_manage_messages`. Use the Meta app ID, configuration ID and Meta app secret for this flow. A professional account and business portfolio are required. For development, invite your Instagram tester and accept the invitation in Instagram.

Fill in these four entries in the ignored `backend/.env` file.

| Setting | Value |
|---|---|
| META_IG_PUBLIC_URL | The public HTTPS origin with no trailing slash |
| META_IG_APP_ID | Meta app ID |
| META_IG_CONFIG_ID | ID of the selected Unified Login configuration |
| META_IG_APP_SECRET | App secret from the Meta dashboard |

Keep the existing META_IG_VERIFY_TOKEN and META_IG_TOKEN_KEY private. Copy the verify token into the Meta webhook wizard. Back up the encryption key securely. This installation already has both generated values. For a new deployment generate a random verification string with secrets.token_urlsafe(32) and an independent key with Fernet.generate_key(). Use identical settings on the API, gateway and worker. META_IG_VERSION defaults to v27.0.

Register the following URLs, replacing the example origin with yours.

| Dashboard field | Example value |
|---|---|
| Register a new redirect URL | https://example.trycloudflare.com/oauth/instagram/callback |
| Webhook callback URL | https://example.trycloudflare.com/webhooks/instagram |
| Webhook verification token | Value of META_IG_VERIFY_TOKEN |
| Instagram webhook fields | messages |

Restart the gateway with the same command and keep the tunnel running. Restart the regular backend and main worker after updating settings. From the repository root use separate terminals.

```powershell
.\backend\.venv\Scripts\python.exe -m uvicorn core.api:app --app-dir backend --port 8000 --reload
```

```powershell
.\backend\.venv\Scripts\python.exe -m worker.worker
```

Keep the Vite frontend on http://localhost:5173 for local testing. Set FRONTEND_ORIGIN for a different frontend. Complete the Meta login in the same browser and YimyChat session that initiated it. For production, use HTTPS throughout and exclude request query strings from proxy logs.

## 3. Connect and publish

1. Open **Superadmin > Channel Management**. Check the two URLs under Instagram, choose the test workspace, and enable **Instagram · Meta**. The default remains disabled.
2. In **Channels & Connections**, click **Connect with Meta**. Share the professional account, then choose it on the return screen. YimyChat exchanges the login code, encrypts the system user token and subscribes the selected account to messages. The dashboard's optional test token is unnecessary for this login.
3. Open **Automations**. Create a new automation on the META Instagram connection, or use **Copy draft to META** beside the existing Instagrapi flow. Review and publish the copy. Existing triggers, history and running conversations stay on their original channel. Avoid running both integrations against the same account with overlapping triggers.
4. As an alternative, the existing second demo user can seed the gift demo after connection. From backend run `.\.venv\Scripts\python.exe -m core.seed_automations --channel instagram-meta --check` first. Remove `--check` to create the unpublished draft. Add `--app-id <UUID>` for a specific application owned by that user.
5. Send a text from an eligible test account. Check the official inbox, answer the next question and verify one reply per incoming message. When using the published Gift finder demo send `gift demo`, then `2`, then `Chennai`.
6. Complete Meta App Review and obtain the required access before onboarding external customers.

## Behaviour and limits

- Each application supports one official Instagram account. Reconnecting requires the same identity. Disconnection removes the local token, pauses the channel and attempts to unsubscribe. Review the integration in Meta to revoke the business grant.
- Webhooks are signed with the Meta app secret. The receiver ignores duplicate message IDs, echoes, self messages, non-text events and expired messages. It stores incoming text and queues the existing engine. It does not poll Instagram or import historic DMs.
- The shared main worker processes official Instagram and WAHA jobs. Only the unofficial pilot uses worker.instagram. Existing AI intent, actions and delays still require their normal workers when enabled.
- Replies are text, including numbered choices. Automated delivery stops just before 24 hours from the latest supported incoming message. The sender enforces a 1,000 byte UTF-8 limit per message. Attachments, comments, native interactive buttons and historical inbox import are outside this release.
- Token expiry or permission failures can require reconnecting. Automatic token renewal is not included. Transient rate limits use bounded retries. Unknown delivery outcomes are held for review to prevent duplicate sends.
- A successful local test verifies application behaviour using simulated Meta responses. Live permission grants, account access and webhook delivery must be confirmed in the Meta dashboard.

See [Meta Unified Login setup](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started), [authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication) and [webhook setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).

