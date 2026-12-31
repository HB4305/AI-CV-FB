# Limits for people who share one address

Status: scope chosen by the owner, choices made by the assistant.

## Why

A school, an office or a mobile carrier can put many people behind one IP address. With 10
uploads and 40 AI calls an hour for each address, a few students use up the hour for everyone.

## What changes

| Limit, each hour | Counted by | Before | After |
|------------------|------------|--------|-------|
| Uploads | IP address | 10 | 60 |
| AI calls (reviews and questions) | IP address | 40 | 200 |
| AI calls | uploaded CV | none | 30 |
| "Was this helpful?" votes | IP address | 60 | 300 |

- The limit for one CV stops one person from using up what the whole network has.
- It is checked first: a refused call does not count against the network.
- Saved reviews and answers still cost nothing.

## Approaches

1. **Only raise the numbers.** Smallest change, but one person can still block a whole school.
2. **Raise them and limit each uploaded CV (picked).** Uses the session cookie that is already
   there. A person gets a new share by uploading again, which the upload limit bounds.
3. **A new cookie for each browser.** Also a limit for uploads for each person, but it is one more
   thing to explain on the privacy page, and clearing cookies removes it.

## What it costs

One address can now use most of a day's free AI quota (10,000 neurons) in about an hour. Before,
it took several hours. The daily quota still protects the bill, and the alert in
`.github/workflows/watch.yml` reports it when the quota runs out.

The daily quota does not change: it is now what limits a whole school.
