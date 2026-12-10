# PrimeShine Owner OS

Private operator page for Charles. **Not the customer website.** Do not publish this folder with `primeshine/`.

Rooms: **Today** · **30-day plan** · **Calendar** · **Client book** · **Books** (money, pipeline, PIN, CSV backup).

## Local preview

```bash
python3 -m http.server 4174 --directory primeshine-growth
```

- http://127.0.0.1:4174/
- http://127.0.0.1:4174/?today=1

## Data (this browser only)

- Plan checks: `primeshine_30day_v2`
- Jobs: `primeshine_jobs_v1`
- Clients / expenses / leads / PIN: `primeshine_os_v1`

Download CSV or JSON from **Books** before clearing Safari.

## Charles OS

With Charles OS running locally (`npm run dev` at http://localhost:3000):

1. Owner OS → **Books** → turn on **Send bookings to Charles OS**
2. Book a job in **Calendar**
3. Confirm it in Charles OS Approval Inbox (`/approval-inbox`)

Both pages must be open on this computer. Charles OS stays local — this does not publish it.

## Deploy

Second Netlify site on `primeshine-growth/` only. Never link it from the customer site.
