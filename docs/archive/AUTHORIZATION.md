# Owner authorization and configuration

After Work completes canonical and Sites runtime validation, configure Site owner ID and accepted-risk marker (or independently verified marker), diagnostic mode and coordinator generation matching D1. If the owner ID is not yet configured, set diagnostic mode and `accepted-private-dispatch-risk` first, keep all Telegram credentials empty, then open the private `/owner-setup` page. Copy its Site-scoped ID directly into the owner secret; this bootstrap route closes once the ID or credentials are configured. Enter api_id and api_hash through server secrets; do not paste into chats. Leave session empty. Redeploy if Sites requires a new environment revision. Check `telegram_status`, then run `mtproto_probe` sequentially against Test DC; verify actual handshake and confirmed closure before proceeding.

In WSL2, unpack full source into a private directory on the Linux filesystem. Use Node 24 and run:

```sh
npm ci --ignore-scripts
npm run admin -- login personal
```

The CLI prompts for API credentials, phone, code and optional 2FA without echo. It writes `.private/personal.session` with restricted permissions and destroys the client before returning. Existing files are not overwritten. Use a fresh filename for another login. Do not upload `.private` or print the session into chat. Optional legacy `npm run admin -- chats personal` produces a static group/channel allowlist only; **not necessary for dynamic policy**. If using it, finish before cloud session use.

Enter session string manually in `TELEGRAM_SESSION` in Site secrets, and set `TELEGRAM_MODE=coordinated` only after D1 validated and generation matches. `TELEGRAM_ALLOWLIST=[]` is a valid initial import for a new policy. Use `/admin` to initialize/import once, review policy, refresh catalog, and select permissions. Enable only after reviewing the default paused allowlist. To use all-except-excluded, set categories and individual denials, review the preview and explicitly confirm denylist. The policy binds to account ID when enabled. Do not use another local session client with the same auth key while the cloud uses it. No redeployment is needed for subsequent policy edits. Revoke the dedicated session in Telegram Settings → Devices to terminate its authority.
