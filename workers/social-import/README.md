# Cookbook Social Import Worker (`workers/social-import`)

Outbound-only homelab pull worker for Instagram and TikTok recipe imports.
Runs on `apps-host` (Proxmox LXC 109) with **zero inbound ports** and **zero
GCP service accounts**.

## Environment (`app.env`, `chmod 0600`)

| Variable              | Required | Default | Purpose                                                                                            |
| --------------------- | -------- | ------- | -------------------------------------------------------------------------------------------------- |
| `FUNCTIONS_BASE_URL`  | Yes      | -       | Firebase Cloud Functions base URL (`https://us-central1-<project>.cloudfunctions.net`)             |
| `SOCIAL_WORKER_TOKEN` | Yes      | -       | Scoped Bearer token matching Firebase Secret Manager `SOCIAL_WORKER_TOKEN`                         |
| `POLL_INTERVAL_S`     | No       | `10`    | Idle poll interval in seconds                                                                      |
| `BURST_INTERVAL_S`    | No       | `3`     | Follow-up poll interval right after finishing a job                                                |
| `COOKIES_FILE`        | No       | unset   | Optional path to Netscape `cookies.txt` (throwaway account only) if Instagram enforces login walls |

## `apps-host` Compose Contract (`/opt/apps/cookbook-social-import/compose.yml`)

```yaml
name: cookbook-social-import
services:
  app:
    image: ghcr.io/roiguri/cookbook-social-import${REF:-:main}
    restart: unless-stopped
    env_file: app.env
    mem_limit: 512m
```

Deploy via `/usr/local/bin/deploy cookbook-social-import [main|sha-<7>]`.

## Local Tests

```bash
python3 -m unittest discover -s workers/social-import/tests -v
```
