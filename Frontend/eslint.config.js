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