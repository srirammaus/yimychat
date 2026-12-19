# Base44 prompt — YimyChat Manychat-inspired frontend

Build a polished, responsive SaaS frontend prototype for **YimyChat**, a WhatsApp-first business chat automation platform. This is a frontend product prototype. The UI should feel familiar to people who use visual automation builders such as Manychat: a practical workspace with navigation, an automation list, a visual flow canvas, selectable message/logic blocks, live preview, and a clear publish action. Use the supplied Manychat screenshots as interaction references, but create an original YimyChat visual identity and improve clarity for nontechnical business owners.

## Product idea

YimyChat helps a business create customer journeys that start from a message/event and continue through connected steps. One automation can mix:

- Fixed messages and choices
- Questions that collect customer input
- Conditions, delays and branches
- Named API actions connected to the business's own application
- An optional AI Agent step backed by our separate Filly AI/RAG service
- An optional human handoff to a team inbox

These are steps in one automation system. Do not divide the product into separate “static chatbot” and “AI chatbot” products. A business should be able to automate laundry pickup booking and status checks with fixed steps and API actions alone; it does not need AI or paid agents for that use case.

## Important concepts to show correctly

### Channel versus provider connection

- A **channel** is where the customer messages: WhatsApp, web chat, Instagram, Messenger, SMS, etc.
- A **provider connection** is the account/transport serving that channel. For the first release, show WhatsApp connected through a tenant-owned session on our WAHA server. Show Meta WhatsApp Business as a separate future connection option, with Meta authorization/onboarding, not a form that assumes every customer manually pastes API keys.
- An automation trigger chooses a connected channel endpoint. Message/input steps inherit that channel unless the builder explicitly allows a channel-specific variant.
- Do not imply that all WhatsApp providers support the same rich messages. Use a mock capability profile and show a fallback or validation issue when a content type is unsupported.
- Do not show WAHA account/session details to a different workspace.

### Tenant and data model

Use a multi-tenant demo: workspace = customer organization; application = the business app/use case registered under that workspace. Keep application settings, automations, connections, actions, knowledge, contacts and conversations scoped to the selected workspace/application. The database design is PostgreSQL with pgvector for RAG search; **do not call the tenant database a vector database**. Keep this implementation detail out of normal customer screens. Show documents under Knowledge and API operations under Business Actions.

### External business application

The business's own system remains the source of truth for orders, bookings, slots and customer eligibility. YimyChat saves automation/session state and calls preconfigured, named operations such as `get_pickup_slots`, `create_pickup`, and `get_laundry_status`. A technical implementer configures credentials and field mappings once. A business owner should be able to select the named action in a flow without entering raw URLs or secret values.

### Optional AI and MCP

The AI Agent step calls our separate Filly AI/RAG backend using selected organization knowledge. If customer-connected MCP tools are shown, present them as optional, explicitly authorized tools that an AI step may use—not as mandatory for every flow and not as a replacement for regular API actions. Use demo-only connections. AI must not be shown as the source of truth for live order/booking status.

### Optional human support

An automation can mark a conversation open, assign it to a team/agent/queue, and pause bot replies while a person owns the conversation. Inbox/agent staffing is optional. If no inbox is configured, a flow must have a clear automated fallback rather than a broken handoff.

## Frontend-only boundary

Build a working interactive prototype using realistic mock data behind a replaceable typed API-client layer. The future React frontend talks to our Python Core API. Do not implement the Core API, chatbot engine, PostgreSQL provisioning, real WAHA/Meta connection, real message send, real business API calls, OAuth, real AI calls or live MCP. Mark all simulated connections, actions and sends as demo. Never put credentials in frontend code or browser storage. Do not edit Filly or Filly Backend.

## Users and tone

Design for:

1. **Business owner:** selects a template, edits prompts and options, tests and publishes.
2. **Technical implementer:** configures channel and business API connections in a deliberate advanced setup area.
3. **Support team/agent:** optionally sees assigned conversations, replies, notes and resolution state.

Use plain language in the default experience. Expose technical fields only when a user enters advanced setup. Keep the interface trustworthy: no fabricated analytics, fake urgency, unexplained warnings, or claims that a simulated external call actually happened.

## Visual direction

Create an original product identity with the productivity and density of a professional automation workspace:

- Light warm-gray workspace with white cards, charcoal text and a restrained teal/indigo accent.
- Compact, persistent desktop sidebar and clear application/workspace switcher.
- Flow Builder uses a large pale canvas with connected cards, curved connectors, clear ports/branches and zoom/fit controls; selected node has a visible focus border.
- A right-side inspector or split panel edits the selected node. Keep preview accessible without covering the graph.
- Use consistent node icons/colors for trigger, message, logic, action, AI, handoff and end; never use color alone to convey meaning.
- Calm spacing and readable typography; avoid huge dashboard cards, excessive gradients, glass effects and marketing-landing-page layouts.
- Mobile at 360px and up: no horizontal page scroll. Replace drag-only editing with a sequential step list and step editor; provide tabs for Steps, Edit and Preview. Keep important actions reachable with touch controls around 44px.

Provide accessible contrast, keyboard navigation/focus, semantic labels, screen-reader status for saves/errors, reduced-motion support and sensible dialog focus handling.

## Main navigation

Use these areas in the left navigation:

- Home
- Contacts
- Automations
- Inbox (show as optional and allow disabled/empty setup)
- Broadcasting (label as later/demo capability)
- Channels & Connections
- Business Actions
- Knowledge
- Settings / Team

Show the current workspace and application clearly; switching either must update all visible data. Keep MCP, API payloads, credentials, vector databases and tenant routing out of the main navigation.

## Screens and behavior

### 1. Workspace onboarding

Create a short, resumable setup flow:

1. Create workspace/business name.
2. Add an application (for example “Laundry Care”).
3. Choose a starter automation: Laundry Pickup & Status, Order Support, Appointment Booking, or General Questions.
4. Connect WhatsApp via WAHA demo setup. Explain that this is a session belonging to this workspace. Show Meta WhatsApp Business as a separate “Coming later” card; describe it as Meta authorization/onboarding.
5. Optionally set up Business Actions, Knowledge/AI, or Team Inbox. Let user skip and return later.
6. Test the sample automation, review readiness and publish.

Do not force AI or a human team as setup prerequisites. Show what is optional versus required for the chosen flow.

### 2. Home / application overview

Show app name, selected WhatsApp connection state, draft/published status, next useful setup task, recent automation runs and recent conversations. Include “Build automation,” “Test,” and “Review & publish.” Use sample metrics only when clearly tied to seeded demo data. Provide actionable empty states.

### 3. Automations list

List automation name, trigger, channel/connection, draft/live status, updated timestamp and recent runs. Include search, status/channel filters, folders/tags, duplicate and create-from-template actions. Avoid pretending to measure conversion if the demo has no events.

### 4. Visual Automation Builder — primary screen

Recreate the overall workflow pattern in the screenshots: automation breadcrumb/name, save indicator, undo/redo, Preview/Test and Publish/Set Live controls; a canvas of connected flow cards; a clear add-step menu; and an editor for the selected trigger or node. Make it easier to understand than a technical orchestration tool.

**Trigger card:** “A customer sends a message” with selected channel connection. Allow exact keyword matching (equals, contains, whole word, begins with), multiple phrases, priority, enable/disable, and a default reply branch. Add optional intent recognition as a clearly AI-powered demo feature, off by default. Trigger examples: `hi`, `book pickup`, `track laundry`, `/orderstatus`.

**Node palette:**

- WhatsApp message
- Ask for information
- Offer choices
- Condition
- Delay / wait
- Business Action
- AI Agent step
- Human handoff
- Start another automation
- End / close

Show whether each block requires a connected WhatsApp channel, named action, AI profile/knowledge, or an enabled inbox. Use explicit branches for selected choice, valid/invalid input, action success/business error/technical error, timeout/no reply, AI fallback and handoff.

**Message editor:** edit text with safe variable insertion such as `{{first_name}}` and `{{booking_reference}}`; add supported text, image, document, contact, poll, buttons, list, location, video, audio, mixed buttons or carousel blocks in a demo composer. Show capability warnings based on the selected connection. Do not promise that WAHA supports each Meta-specific rich type. Preview unsupported content as a configured fallback or block publish until corrected.

**Choice editor:** label, stable internal option ID and destination step for each option. Preview WhatsApp-style interactive buttons/list when the demo profile supports them; offer numbered text fallback. Show how a tapped choice maps back to the correct branch.

**Ask/collect editor:** question, expected answer type, save-to-field choice, validation, retry message, timeout, “on reply” action branch and “no response” branch. Seed an email input and a free-text question example from screenshots.

**Condition/action editor:** readable conditions (tag, contact field, flow variable, action result). Actions may update a field/tag, mark conversation open/closed, assign to a team, pause automation, or call a named Business Action. Include the screenshot behaviors “Mark conversation as Open” and “Assign conversation.”

**AI Agent editor:** goal, context, selected Knowledge collection, allowed tools, tone, output/fallback and test panel. Label as a mock AI call. It is an optional node in this same flow.

**Handoff editor:** choose team/agent/queue and what happens when no one is available. Simulate marking open, assigning and pausing automation. Configure the post-agent-resolution behavior: resume previous flow, start follow-up, or close.

Support zoom, fit-to-screen, undo/redo, duplicate, delete with undo, node search, keyboard-accessible connections, auto-save state and clear publish validation. The visual canvas is optional on mobile; all nodes/branches remain accessible in a sequential editor.

### 5. Seeded Laundry automation

Make the demo immediately understandable with this automation:

```text
WhatsApp customer sends “Hi” or “Book pickup”
  → Welcome: “What can we help you with?”
     [Book a pickup] [Track laundry] [Garment care] [Talk to team]

Book a pickup
  → collect address, service type and preferred day/time
  → Business Action: get_pickup_slots (mock)
  → show slots as choices
  → Business Action: create_pickup (mock/idempotent)
  → reply with booking reference and pickup details

Track laundry
  → collect booking reference and required verification
  → Business Action: get_laundry_status (mock)
  → reply using mapped status/estimated-return fields

Garment care
  → optional AI Agent step using a selected mock knowledge source

Talk to team
  → optional handoff; if inbox disabled/no agent available, offer clear automated fallback
```

Provide action outcomes for successful result, business error (e.g., no slots) and technical timeout. Never imply that a real booking, API request or AI answer was made.

### 6. Test and preview lab

Run a clickable simulation inside a phone/chat window. Let the user type a trigger, tap choices, enter values, see the current node, inspect a plain-language “Why this happened” trace, simulate an action result, trigger a timeout and restart. Provide channel previews for WhatsApp via WAHA, WhatsApp via Meta (demo/future), web chat and SMS fallback. Use stable choice IDs while adapting the visible message. An old/invalid button choice should prompt a helpful retry.

### 7. Contacts

Create realistic contact profiles with channel identity, consent/opt-in demo state, tags, custom fields and conversation history. Show that a WhatsApp identity and web identity are separate unless explicitly linked. Include filters and segments as mock interactions. Never use a phone number as proof that someone can access an order.

### 8. Conversations / Inbox (optional module)

Show filters: Open, Closed, Unassigned, Assigned to me, channel and unread. Chat timeline distinguishes customer, automation, AI, business action and agent events. Provide assignment to a team/member, notes, reminder, resolve/reopen, pause automation and “run automation” actions. The mock bot must stay paused while an agent owns the conversation. Add empty state explaining that self-service automations work even if Inbox is not enabled.

### 9. Channels & Connections

Show WhatsApp via WAHA as the first connected channel with demo session status and steps: connect workspace session, scan/connect (simulated), verify webhook, test inbound and outbound. Show a clear note that the hosted WAHA service can serve multiple tenants only through isolated tenant-owned sessions/connections; one logged-in WhatsApp identity is not shared between customers.

Show Meta WhatsApp Business as “Planned”/demo setup. Its intended path is business-owner authorization/onboarding with Meta and required account/phone setup, not a generic API-key textbox. Show future providers/channels as planned, with no fake connect action. Display provider, channel, account label, health, last event and capability profile.

### 10. Business Actions

Show friendly action list: `get_pickup_slots`, `create_pickup`, `get_laundry_status`. Create/edit wizard:

- Friendly name and business system
- Approved API base address and method/path under Advanced
- Authentication method and masked secret placeholder
- Inputs mapped from flow variables
- Output fields allowed for use in messages/conditions
- Timeout/retry and idempotency for writes
- Test with mock inputs and redacted output

Normal flow editing selects an existing named action and maps variables; it never exposes or requests raw secrets. Clearly distinguish “Configured,” “Needs setup,” and “Demo only.” Show how a business owner uses an action configured earlier by a technical implementer.

### 11. Knowledge and AI configuration

Let admin create a mock organization knowledge collection, add sample files, see Uploaded/Processing/Ready/Failed, and choose which app/AI node can access it. Include audience (customer-facing or staff-only). Show one AI test answer with mock source citation and one no-answer fallback. State that documents support AI answers; they do not silently change fixed automation messages or replace live business API results.

### 12. Team and roles

Seed Owner, Technical Implementer, Editor and Agent roles with plain-language permissions. Show invite flow as demo, workspace membership, optional inbox seats, and separate permission to manage secrets versus edit/publish automations. Do not implement real email invitations.

### 13. Broadcasts/templates (later/demo area)

Keep proactive campaigns separate from inbound automation. Show a labeled prototype for audience, channel template, schedule, consent/opt-out review and delivery states. Simulate only. No bulk send side effects from publishing a flow. Provider approval/eligibility is represented as demo status; do not claim approval.

### 14. Publish and version review

Validate: trigger and channel connection, every reachable branch, input timeout path, required named actions, action error handling, knowledge only when an AI node needs it, optional handoff availability/fallback, and channel capabilities. Group blockers, suggestions and optional setup. Show a readable summary and publish version number. Existing conversation runs stay on their pinned version in the demo; a draft is never shown as live.

## Demo content

Seed workspace **Northstar Services** with applications **Laundry Care** and **Store Support**. Include one connected mock WAHA session, one separate Meta setup card, three named laundry actions (simulated), one ready knowledge source, one processing/failed source, two teams, several contacts, and six conversation threads across Bot Active/Open/Assigned/Waiting/Resolved. Switching application/workspace must switch all scoped data together.

## Core prototype acceptance criteria

1. A user can navigate from workspace setup to a seeded automation, inspect its trigger, follow branches, edit a message/choice and publish a simulated version.
2. A user can test laundry pickup and status journeys, including mock API success/failure and no-agent fallback.
3. One flow demonstrates fixed steps + optional AI + optional human handoff without presenting them as separate bot products.
4. WAHA is the first active WhatsApp path; Meta is distinct and future/demo; channel capability differences are visible.
5. An agent handoff shows assignment and automation pause; resolution follows the selected demo policy.
6. The owner journey avoids technical jargon; the implementer can find advanced API setup without exposing secrets.
7. Mobile layout at 360px supports the essential setup, testing and step editing without horizontal scroll or drag-only interaction.
8. All external calls and sends are visibly simulated; no live integration or send is performed.

Build a functioning dashboard prototype rather than a static marketing page or screenshot. Use reusable components and a replaceable API client so this frontend can later connect to our own Python Core API.
