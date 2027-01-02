# Chat platforms: this port against Hermes Agent

Each feature of the original `gateway/` and `plugins/platforms/`, from reading both sides. *yes*: works the same for the user.
*different*: works in another way, described in the note. *no*: missing.

## The gateway itself

| Feature of the original | Here | Note |
|---|---|---|
| One process, every platform, reconnect with growing waits, `/platforms pause` | yes |  |
| Session keys, `group_sessions_per_user`, `thread_sessions_per_user` | yes | same layout |
| Reset policy (idle, daily, both, none) | yes |  |
| `reset_triggers` words | yes |  |
| Forget old sessions (`session_store_max_age_days`) | yes |  |
| Several profiles in one process (`multiplex_profiles`, `profile_routes`), each with its own bots | yes | every profile keeps its own keys, sessions, schedule and queue; web calls go to `/p/NAME/...` on the port of the default profile. One bot is never run twice |
| Allow lists, allow-all, pairing codes, owner/user tiers, refusals | yes |  |
| Own words for strangers (`unauthorized_dm_decline_message`) | yes |  |
| Mention rules, `mention_patterns`, free, allowed and ignored chats, strict mention | yes |  |
| Bots that answer each other are stopped (loop guard) | yes |  |
| Busy modes interrupt, queue, steer | yes |  |
| Albums and split long messages become one turn | yes |  |
| Edits by the user | different | as in the original only Slack's are read again, the others have none there either |
| Reactions of the user as a note (`display.message_reactions`) | yes | in the desktop app, as in the original; chat platforms have none there either |
| Streaming by edits with its interval, threshold and cursor | yes |  |
| Tool progress (off, new, all, verbose), interim texts | yes |  |
| `tool_progress_grouping`, `cleanup_progress`, `long_running_notifications`, `show_reasoning` | yes |  |
| Splitting at paragraphs, code blocks closed and opened again, `(1/3)` | yes |  |
| Tables as lists where a platform has none | yes |  |
| Retries, rate-limit waits, dead chats | yes |  |
| Answers that a crash caught between model and chat are sent after the restart (delivery ledger) | yes |  |
| Albums out: several pictures in one message | yes | Telegram, Discord, Slack, Signal |
| `silence` narration filter | yes |  |
| Voice notes in (speech to text), `/voice` out | yes |  |
| Echo of the transcript (`stt_echo_transcripts`) | yes |  |
| `channel_prompts`, `channel_skill_bindings`, `channel_overrides` | yes |  |
| `quick_commands` | yes |  |
| Command menu, unknown-command answer, skills as commands | yes |  |
| Home channel, `/sethome`, `bhermes send`, scheduled results | yes |  |
| Mirror: what was sent from elsewhere is known to the chat's session | yes |  |
| Event hooks (`hooks/NAME/HOOK.yaml`) | yes | `handler.py` runs in Python, as there |
| Restart and shutdown notices in running chats, `/restart`, welcome back | yes |  |
| Notice in the home channel on start and stop | yes |  |
| A turn that a restart cut goes on by itself | yes |  |
| Who may answer for others (`approvals.approvers`, `approvers_only`, `shared_chat_always`) | different | the same settings; without them only the person who asked and admins may answer, where the original lets every allowed person |
| `/new` and `/undo` ask first (`approvals.destructive_slash_confirm`) | yes |  |
| A turn in which nothing happens: warning, end, word to who waits (`agent.gateway_timeout`, `gateway_timeout_warning`, `session_stall_timeout`) | yes |  |
| Ids hidden from the model (`privacy.redact_pii`), time of each message (`gateway.message_timestamps`), pauses like a person's (`human_delay`) | yes |  |
| News of background commands (`display.background_process_notifications`), `busy_steer_ack_enabled`, `ephemeral_system_ttl`, `friendly_tool_labels` | yes | the words are English only |
| A half-written answer that took long comes as a new message (`streaming.fresh_final_after_seconds`) | yes |  |
| Turns on another machine (`gateway.proxy_url`, `GATEWAY_PROXY_KEY`) | yes |  |
| Files that leave (`gateway.strict`, `media_delivery_allow_dirs`, `trust_recent_files`), size of files that arrive (`max_inbound_media_bytes`) | yes |  |
| The gateway ends when every platform is down (`on_all_adapters_down`) | different | it stays and tries again, which is the original's `stay_alive` |
| `display.status_phrases`, `suppress_warning_notifications`, `compression.progress_notices`, `idle_compact_after_seconds`, `delegation.auto_resume`, `restart_loop_guard` limits, `unmanaged_idle_exit_seconds`, `platform_connect_timeout`, `reconnect_attention_after` | no | settings of texts and limits that are fixed here |
| `/moa`, cards of plugins (`post_card`), one-time codes of the browser vault | no |  |
| Feishu, DingTalk, WeCom, IRC, SMS, Home Assistant, QQ, Weixin, Yuanbao, SimpleX, Raft | no | plugins that the original fetches from a catalog; they are not in its source tree. Python plugins for chat platforms can be used |
| Goals, loops and background news start turns in idle chats | yes | looked for when the database changes, else every 10 s |
| systemd and launchd service, `gateway setup` for each platform | yes |  |
| Hosted rooms, relay connector, desktop session authority | no | parts of Nous's hosted service and of the desktop app, not of a gateway one runs |

## Telegram

In `telegram.blood`, `telegram_topics.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Long polling and webhook, offset kept over restarts | yes |  |
| Forum topics, `/topic` private topics | yes |  |
| HTML text, falls back to plain | yes |  |
| Native rich messages and drafts (`sendRichMessage`, `sendMessageDraft`) | yes | `rich_messages`; drafts in private chats, edits where Telegram refuses them |
| Buttons for approvals and choices | yes |  |
| Multiple choice and model picker buttons | yes |  |
| Replies, quotes, media of the answered message | yes |  |
| Edited messages | no | not acted on in the original either |
| Albums in | yes |  |
| Albums out (`sendMediaGroup`) | yes |  |
| Voice notes, audio, video, documents both ways | yes |  |
| Stickers described | yes |  |
| Contacts, dice, venues, polls | yes |  |
| Links hidden behind words | yes |  |
| `guest_mode`, `exclusive_bot_mentions`, `bots_require_mention`, `allowed_topics`, `ignored_threads`, `free_response_topics` | yes |  |
| Unmentioned group talk kept as context (`observe_unmentioned_group_messages`) | yes |  |
| `group_topics`, `dm_topics` with skill and prompt | yes |  |
| `disable_link_previews`, `notifications` | yes |  |
| Chat becomes a supergroup | yes |  |
| A topic that is gone: answer without it | yes |  |
| 409: another poller | yes | waits longer each time and says so in the log |
| Flood waits | yes |  |
| Reactions | yes |  |
| Own API server (`base_url`, `local_mode`) | yes | files by path only from the folder of the bot itself |
| Fallback addresses (`fallback_ips`) | yes |  |
| `dm_threads: shared`, `ignore_root_dm`, inline commands, online mark, live places | different | with `dm_threads: shared` the command `/topic` is refused |
| Making a bot by a code (managed bot) | different | on the messaging page and in `gateway setup telegram`, but only with a server of one's own in `TELEGRAM_ONBOARDING_URL`: the original's is a hosted service of Nous Research |

## Discord

In `discord.blood`, `discord_voice.blood`, `discord_tools.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Gateway socket with resume and heartbeats | yes |  |
| Threads for mentions, names | yes |  |
| Roles and users on the allow list | yes |  |
| Slash commands, kept in step, with typed options and suggestions | yes | also `/thread` and `/skill` |
| Skills as slash commands, `hide_slash_commands` | yes | the list is made when the bot connects |
| Buttons | yes |  |
| Edits and deletions by the user | no | not acted on in the original either |
| Forwarded messages and embeds | yes |  |
| Several files in one message out | yes |  |
| Talk missed in a channel as context (`history_backfill`) | yes |  |
| Messages missed while offline | yes |  |
| `thread_require_mention`, `bots_require_inline_mention`, `ignore_no_mention`, `allow_bots` | yes |  |
| Stickers | yes |  |
| Voice channels: join, listen, speak | yes | `@discordjs/voice` in a helper program |
| Live speech-to-speech in voice channels (`voice.grok_live.discord`) | different | only people who may talk to the bot are sent to xAI; an answer that was cut short before it was said stands in the chat |
| `dm_role_auth_guild`, `require_admin_for_exec_approval`, `max_attachment_bytes` | yes |  |
| Voice notes as voice bubbles | yes |  |
| Ping on approvals (`approval_mentions`) | yes |  |
| Reactions as marks | yes |  |
| Server tools for the model | yes |  |

## Slack

In `slack.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Socket Mode, acknowledged envelopes, silence watch | yes |  |
| Threads, context of a thread, DM threads as sessions | yes |  |
| mrkdwn | yes |  |
| Block Kit: markdown and tables (`rich_blocks`) | yes |  |
| Several workspaces | yes |  |
| Slash commands, private answers | yes |  |
| Forwarded messages, unfurls, blocks of other apps | yes |  |
| Edits by the user | yes |  |
| Reaction triggers | yes |  |
| Assistant panes: greeting, prompts, title, status | yes |  |
| Feedback buttons | yes |  |
| `thread_require_mention`, `require_mention_channels`, `ignore_other_user_mentions`, `disable_dms` | yes |  |
| `reply_broadcast`, link previews off | yes |  |
| Several files in one message | yes |  |
| Files in | yes |  |
| `api_human_users`, posts of apps under a person's name count as a bot's | yes |  |
| `cron_continuable_surface` | no | a scheduled answer goes on in its thread |

## WhatsApp (phone link)

In `whatsapp.blood`, `chat_node.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Bridge on Baileys, started and watched by the gateway | yes | our own small bridge, messages over a pipe instead of a local port |
| Pairing by QR code | yes | `bhermes whatsapp` and the messaging page |
| What the owner types on the phone (`forward_owner_messages`) | yes | only in chats of people who may use the bot |
| Self-chat and bot modes, own prefix | yes |  |
| DM and group policies, LID aliases | yes |  |
| Text, edits, quotes, reactions, typing, read marks | yes |  |
| Media, voice notes, GIFs, places, contacts, polls | yes |  |

## WhatsApp Cloud

In `whatsapp_cloud.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Signed webhook, check of the address | yes |  |
| Text, buttons, lists, media, reactions, typing | yes |  |
| Groups | no | Meta has none for this API in the original either |
| `reply_prefix`, `dm_policy`, health path | yes |  |

## Matrix

In `matrix.blood`, `matrix_keys.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Sync, token or password | yes |  |
| Encrypted rooms | different | the same rules through Element's crypto library for Node in a helper program |
| Recovery key, cross-signing | yes |  |
| Threads, replies, edits, HTML | yes |  |
| Typing ends with the answer | yes |  |
| Approval by reaction | yes |  |
| Invites, room scope | yes |  |
| Rules (`ignore_user_patterns`, `thread_require_mention`, `dm_mention_threads`, `allow_room_mentions`) | yes |  |
| Catch-up after a restart | yes |  |
| Media both ways | yes |  |
| Voice notes as voice messages | yes |  |

## Mattermost

In `mattermost.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| WebSocket, threads, files, reactions, edits | yes |  |
| `allow_bots` | yes |  |

## Signal

In `signal.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| signal-cli stream, groups, self notes, reactions, quotes, styles | yes |  |
| Several attachments in one message | yes |  |
| Attachment rate limit | yes | counted ahead, and learnt from refusals |
| Stickers | no | nor in the original |
| Stories ignored | yes |  |

## LINE

In `line.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Signed webhook, reply token then push, pictures, sound, video | yes |  |
| Button when an answer takes longer than the reply token | yes |  |
| At most five bubbles for a call | different | longer answers go on in further messages instead of being cut |
| Stickers in words | yes |  |

## Teams

In `teams.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Signed calls, text, edits, files, buttons | yes |  |
| Delivery by incoming webhook or Graph | yes |  |
| Meeting summaries | yes | `bhermes teams-pipeline`, from transcripts or recordings |
| Certificate or managed identity | yes | a certificate with a password or a .pfx file needs the `openssl` program |

## Google Chat

In `google_chat.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Pub/Sub, service account, files as the person | yes |  |
| Buttons | yes |  |
| Calls over HTTP | yes |  |

## Email

In `email.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| IMAP and SMTP, threads, attachments, sender check | yes |  |
| `skip_attachments` | yes |  |

## ntfy

In `ntfy.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Stream, answers, files | yes |  |
| `markdown`, `publish_topic` | yes |  |

## BlueBubbles

In `bluebubbles.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Webhook, text, files, typing | yes |  |
| Read marks | yes |  |
| Tapbacks | yes | left out on the way in and none sent, as there |

## Microsoft Graph webhooks

In `msgraph.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Validation, client state, resources, source ranges, repeats, prompts | yes |  |

## Buzz

In `buzz.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Relay or program, channels, threads | yes | `transport`: the relay's socket, or asking when there is none; sending goes through the `buzz` program |

## Photon (iMessage)

In `photon.blood`.

| Feature of the original | Here | Note |
|---|---|---|
| Sidecar, text, media, reactions | yes | Node 24 as there |
| Device sign-in, project, phone | different | `bhermes photon setup` and the messaging page; needs `PHOTON_CLIENT_ID`, since no client id of somebody else is shipped |
