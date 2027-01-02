# What of Hermes Agent is here, by its own lists

The original's tool registry, slash commands, command line, default settings, environment variables and web routes, compared with this
port by script (names looked up in `src/`) and then by hand. "yes" works the same way, "different" does the job in another way or with
fixed choices, and "no" is missing.

What Nous Research hosts (Portal, tool gateway, connectors, catalog, mail, hosted rooms, cloud machines, relay, telemetry) is left out on purpose.

Chat and its settings are in [parity-chat.md](parity-chat.md), MCP and memory in [parity-mcp-memory.md](parity-mcp-memory.md).

## Tools

Every tool of the original's registry is here but these:

| Tool | State | Reason |
|---|---|---|
| `annotate_preview`, `desktop_preview`, `drive_preview` | yes | On the web page that the app shows. |
| `close_terminal`, `desktop_project`, `focus_pane`, `gui_tour`, `read_terminal`, `set_theme`, `show_tip` | no | They press buttons inside the original's Electron window. |
| `read_window_below`, `setup_beat` | no | The same, for its floating window and its first start. |
| `manage_catalog`, `manage_connections` | no | Hosted by Nous Research. |

## Slash commands

Of the 92 commands these are missing:

| Command | State | Reason |
|---|---|---|
| `/mail` | no | Hosted by Nous Research. |
| `/autoprune later` | different | `/autoprune on`, `off` and `status` are here. Ours does not ask by itself when the disk is nearly full. |
| `/handoff` | yes | To the home channel of a chat on the same machine's gateway, as in the original. Between machines: `bhermes sessions export` and `sessions import`, or `bhermes peer`. |

## Command line

| Command | State | Reason |
|---|---|---|
| `prompt-size`, `project`, `moa`, `verify`, `peer`, `journey`, `usage`, `logout`, `clipboard`, `slack manifest`, `migrate xai` | yes | Added with this table. `verify` does not rebuild a compose project whose containers are running. |
| `profile describe, alias, export, import, install, update, info` | yes | `import` and `install` show what they bring and ask. Keys, sign-ins and sessions are never packed. |
| `profile purge-identity, migrate-identity` | no | They clean up identities of the hosted rooms. |
| `gateway` and `serve`: `install, start, stop, restart, status, uninstall` | yes | systemd, launchd, and on Windows a scheduled task with the startup folder as a second way. |
| `auth priority` | yes |  |
| `auth refresh, disconnect` | different | Tokens are renewed when they run out. `auth logout` forgets a sign-in here; to end it at the provider, use the provider's page. |
| `auth upgrade`, `portal`, `connectors`, `cloud`, `mail`, `webapp`, `login`, `migrate relay` | no | Hosted by Nous Research, or replaced in the original itself. |
| `sessions optimize, repair, archive, prune, pin, import, export` | yes |  |
| `sessions optimize-storage, refresh-prompts, clean-markers, set-journal-mode, repair-routing, repair-profiles, repair-prompts, recover, retitle-skills, discard` | no | Repairs of old versions of the original's own database. |
| `codex-runtime migrate` | different | Codex uses the MCP servers of its own `config.toml`; nothing is copied into that file. |
| `console` | no | A prompt for the same commands that the shell runs. |
| `egress` | no | Starts iron-proxy, see `proxy.*` below. |
| `monitoring status` | no | See `monitoring.*` below. |
| `worktree restore` | different | Nothing with work in it is removed, so nothing has to come back. |
| `browser export-signins` | no | It prints the values of cookies for the Electron window. Ours never lets them out of the browser. |
| `browser` with `install` | no | Ours uses a Chrome, Edge, Brave, Chromium or Lightpanda that is installed. |
| `vault`, `screen` (the original: `computer-use screen`) | yes | |
| `machines`, `pets` | no | In the app: **Group chats** and **Pets**. |

## Settings

The default settings of the original have 1030 keys. 381 are read under their full name; of the other 649, which the script could not see at once, 153 are read by section, 309 are done differently, 80 are missing and 107 belong to other branches.

| Settings | State | Where or why |
|---|---|---|
| `agent.*`: `coding_instructions`; `compression.*`: `model_thresholds` | yes | Read in `src/settings_more.blood`. |
| `auxiliary.approval.*`: `provider`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.background_review.*`: `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.compression.*`: `provider`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.goal_judge.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.kanban_decomposer.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.mcp.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.profile_describer.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.title_generation.*`: `provider`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.triage_specifier.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.vision.*`: `extra_body`, `reasoning_effort` | yes | Read for every side task by the router (`auxiliary.TASK.*`). |
| `bedrock.guardrail.*`: `stream_processing_mode`, `trace` | yes | Goes into the request. |
| `display.*`: `compact`, `streaming`, `battery`, `interim_assistant_messages`, `tool_preview_length`, `tool_progress_grouping`, `reasoning_style`; `display.platforms.discord.*`: `streaming`; `display.platforms.slack.*`: `streaming`; `display.platforms.telegram.*`: `streaming`; `gateway.*`: `strict` | yes | Read by the chat side and the apps. |
| `secrets.bitwarden.*`: `enabled`, `cache_ttl_seconds`, `override_existing`; `secrets.bitwarden.encrypted_cache.*`: `enabled`; `secrets.onepassword.*`: `enabled`, `cache_ttl_seconds`, `override_existing` | yes | Read in `src/secrets.blood`, apart from the encrypted cache and the download of `bws`. |
| `discord.*`: `require_mention`, `free_response_channels`, `allowed_channels`, `auto_thread`, `free_response_auto_thread`, `thread_require_mention`, `bots_require_inline_mention`, `history_backfill`, `history_backfill_limit`, `reactions`, `channel_prompts`, `approval_mentions`; `discord.missed_message_backfill.*`: `enabled`, `channels`, `window_seconds`, `limit`, `max_dispatches`; `discord.voice_fx.*`: `ambient_gain`, `duck_gain`, `speech_gain`; `matrix.*`: `require_mention`, `allowed_rooms`; `mattermost.*`: `require_mention`, `free_response_channels`, `allowed_channels`, `channel_prompts`; `slack.*`: `require_mention`, `free_response_channels`, `allowed_channels`, `require_mention_channels`, `ignore_other_user_mentions`, `thread_require_mention`, `channel_prompts`; `telegram.*`: `reactions`, `channel_prompts`, `allowed_chats` | yes | Read by the chat side under names it puts together. |
| `telegram.extra.*`: `rich_messages`, `rich_drafts`, `plain_drafts`, `allow_cjk_rich_messages` | yes | Read in `src/telegram_rich.blood`. |
| `checkpoints.*`: `max_total_size_mb`, `max_file_size_mb`, `retention_days`, `min_interval_hours`; `gateway.bot_loop_guard.*`: `max_events`, `window_seconds`, `cooldown_seconds`, `max_hops`; `kanban.*`: `failure_limit`, `worker_log_rotate_bytes`, `max_in_progress`, `max_in_progress_per_profile`, `done_sub_retention_days`; `loops.*`: `self_paced_floor_seconds`, `self_paced_ceiling_seconds`; `moa.presets.default.*`: `reference_models`, `enabled`; `moa.presets.default.aggregator.*`: `provider`, `model`; `plugins.*`: `hook_callback_timeout`, `load_timeout_seconds`, `system_prompt_sections_max_chars`; `plugins.host.*`: `launcher`; `tool_loop_guardrails.hard_stop_after.*`: `exact_failure`, `same_tool_failure`, `idempotent_no_progress`; `tool_loop_guardrails.loop_caps.*`: `max_web_searches`, `max_subagents`; `tool_loop_guardrails.warn_after.*`: `exact_failure`, `same_tool_failure`, `idempotent_no_progress`; `tools.tool_search.*`: `enabled`, `threshold_pct`, `search_default_limit`, `max_search_limit`, `listing`, `listing_max_tokens`, `defer`; `web.*`: `provider_tier`; `x_search.*`: `provider` | yes | Read by their sections. |
| `agent.*`: `auto_recovery_cycles`, `offline_wait_minutes` | different | A request is sent again `agent.api_max_retries` times, then the next fallback model; waiting for hours for a network is left to the user. |
| `agent.*`: `bot_mode_protocol`; `discord.missed_message_backfill.*`: `max_attempts`; `matrix.*`: `free_response_rooms`; `secrets.bitwarden.*`: `auto_install`; `secrets.bitwarden.encrypted_cache.*`: `max_stale_seconds` | different | Fixed in ours. |
| `agent.*`: `codex_request_compression`, `codex_websocket` | different | Plain HTTPS requests. Compression and the WebSocket of the ChatGPT servers only save bandwidth. |
| `agent.*`: `execution_guidance`, `intent_ack_continuation`, `stall_guards`, `environment_probe`; `agent.empty_response_guard.*`: `enabled` | different | Empty answers are asked again twice and repeated calls are stopped by `tool_loop_guardrails`; no extra prompt blocks. |
| `agent.*`: `verify_guidance`, `max_verify_nudges`, `verify_on_stop` | different | Checks after edits are done by `pre_verify` hooks and `bhermes verify`; the original has its own nudges off too. |
| `auth.*`: `adopt_external_logins`, `inherit_default_logins`, `codex_login_flow` | different | Sign-ins of other programs are taken over only by `bhermes auth import`. |
| `auxiliary.curator.*`: `provider`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.memory_query_rewrite.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`; `auxiliary.moa_aggregator.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`; `auxiliary.moa_reference.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`; `auxiliary.monitor.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.review.*`: `provider`, `model`, `base_url`, `api_key`, `api_mode`; `auxiliary.tts_audio_tags.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`, `reasoning_effort`; `auxiliary.voice_chat.*`: `provider`, `model`, `base_url`, `api_key`, `extra_body`, `reasoning_effort` | different | `auxiliary.TASK.*` works for the side tasks that ours has; this one is done by the main model or does not exist here. |
| `auxiliary.*`: `transient_retries`, `openrouter_model`, `stream_only_base_urls`; `auxiliary.approval.*`: `timeout`; `auxiliary.background_review.*`: `timeout`; `auxiliary.compression.*`: `timeout`, `no_progress_timeout`; `auxiliary.curator.*`: `timeout`; `auxiliary.goal_judge.*`: `timeout`; `auxiliary.kanban_decomposer.*`: `timeout`; `auxiliary.mcp.*`: `timeout`; `auxiliary.memory_query_rewrite.*`: `timeout`; `auxiliary.moa_aggregator.*`: `timeout`; `auxiliary.moa_reference.*`: `timeout`; `auxiliary.monitor.*`: `timeout`; `auxiliary.profile_describer.*`: `timeout`; `auxiliary.title_generation.*`: `prefer_fast_model`, `timeout`; `auxiliary.triage_specifier.*`: `timeout`; `auxiliary.tts_audio_tags.*`: `timeout`; `auxiliary.vision.*`: `download_timeout`; `auxiliary.voice_chat.*`: `timeout` | different | Side requests share the limits of the main ones. |
| `bedrock.discovery.*`: `enabled`, `provider_filter`, `refresh_interval` | different | `bedrock/` models are named by hand. |
| `compression.*`: `checkpoint_required`, `progress_notices`, `target_ratio`, `tail_mode`, `min_tail_user_messages`, `max_attempts`, `proactive_prune_min_result_chars`, `hygiene_hard_message_limit`, `hygiene_timeout_seconds`, `hygiene_total_ceiling_seconds`, `hygiene_failure_cooldown_seconds`, `hygiene_max_turn_hold_seconds`, `context_timeout_seconds`, `context_total_ceiling_seconds`, `context_hard_ceiling_seconds`, `protect_first_n`, `abort_on_summary_failure`, `codex_gpt55_autoraise_notice`, `codex_app_server_auto`, `codex_responses_native`, `codex_responses_compact_threshold`, `idle_compact_after_seconds`, `prepare_ahead` | different | Ours shortens in the turn itself, once, and keeps the recent part by size (an eighth of the window, at most `protect_last_n` messages). A summary that fails leaves the conversation whole. No background summaries, no server-side compaction. |
| `computer_use.*`: `cua_telemetry`, `autostart`, `native_wayland`, `max_image_dimension`, `no_overlay`, `permission_mode`, `capability_manifest`, `allow_unsigned_driver` | different | Our desktop control is our own program, not `cua-driver`; these keys belong to that driver. |
| `cron.*`: `preflight`, `provider`, `session_db_timeout_seconds`, `media_send_timeout_seconds`, `require_restart_safe_scope`; `cron.delivery.*`: `notify` | different | Jobs run in the same program with fixed limits. |
| `dashboard.*`: `turn_isolation`, `compute_host_heartbeat_secs`, `compute_host_respawn_max`, `show_token_analytics`, `trusted_proxies`, `hsts`, `ws_ping_interval`, `ws_ping_timeout`, `replay_coalesce_deltas`, `ws_orphan_reap_grace_s`, `ws_orphan_activity_stale_s`, `startup_orphan_sweep`; `dashboard.basic_auth.*`: `username`, `password_hash`, `password`, `secret`, `session_ttl_seconds`; `dashboard.drain_auth.*`: `scope`, `min_secret_chars`; `dashboard.session_token_auth.*`: `enabled` | different | Ours has one way in, a token in an address that is shown once, and one process. Outside the machine it belongs behind a TLS proxy of the user. |
| `agent.*`: `gateway_turn_lease_timeout`, `cron_drain_timeout`, `restart_after_turn_timeout`, `build_wait_timeout`, `stream_drain_timeout`, `sanitizer_heal_escalation_threshold`, `reconnect_attention_after`, `gateway_startup_restore_drain_timeout`, `gateway_startup_warmup_timeout`, `local_stream_stale_timeout`, `stream_max_lifetime`; `agent.agent_cache.*`: `max_size`, `idle_ttl_secs`, `memory_high_mb`, `max_evictions_per_pass`, `protect_recent`; `agent.turn_liveness.*`: `timeout_s`, `poll_s`; `context.memory_trim.*`: `enabled`, `cooldown_seconds`, `log_every_n`, `info_log_min_delta_mb`; `database.*`: `journal_mode`, `wal_autocheckpoint`, `journal_size_limit`; `runtime.*`: `nofile_soft_limit`, `malloc_arena_max`, `disk_reserve_mb` | different | Limits of the Python process or its database layer. Ours holds a few megabytes per chat and has fixed limits. |
| `discord.*`: `websocket_liveness_interval_seconds`, `websocket_liveness_failure_threshold`, `websocket_heartbeat_ack_max_age_seconds`, `websocket_max_latency_seconds`, `websocket_event_max_silence_seconds`, `allow_any_attachment`, `allow_all_mentions_in_direct_sends`, `voice_playback_timeout_seconds`; `telegram.extra.*`: `dm_topic_auto_transfer` | different | Fixed limits; the connection is renewed when Discord stops answering its heartbeat. |
| `fallback.*`: `min_switch_reset_seconds`, `on_usage_window` | different | The next model is asked when one fails; the quota windows are only shown (`bhermes usage`). |
| `gateway.*`: `api_port`, `allow_all_users`, `trust_env`; `gateway.api_server.*`: `history_tool_output_max_chars` | different | `API_SERVER_*` and the per-platform rules (`*_ALLOW_ALL_USERS`) decide here. |
| `gateway.*`: `unmanaged_idle_exit_seconds`, `signal_interrupt_grace_timeout`, `service_install_choice`, `delivery_ledger`, `platform_connect_timeout`, `loop_watchdog`, `loop_watchdog_probe_interval_s`, `loop_watchdog_probe_timeout_s`, `loop_watchdog_max_strikes`, `sessiondb_loop_guard`, `startup_watchdog`, `startup_watchdog_timeout_seconds`, `write_sessions_json`, `auto_multiplex_migration`; `gateway.respawn_storm.*`: `max_starts`, `window_seconds`; `gateway.restart_loop_guard.*`: `max_restarts`, `window_seconds`, `max_gap_seconds`; `gateway.scale_to_zero.*`: `idle_timeout_minutes` | different | Guards for faults of a Python process (blocked event loops, crash loops). Ours has threads of its own per chat, a store with an outbox, and lets systemd, launchd or the task scheduler start it again. |
| `kanban.*`: `worker_log_backup_count`, `reconcile_orphans` | different | One old log is kept; lost tasks are found again at every round. |
| `lsp.*`: `wait_mode`, `warmup_timeout`, `broken_retry_seconds`, `install_strategy`, `package_manager`, `idle_timeout` | different | Servers must be installed and trusted; they stay for the session. |
| `max_live_sessions`, `context_file_read_timeout`; `attachments.*`: `storage`; `code_execution.*`: `max_session_kernels`; `doctor.*`: `live_probe_timeout`; `logging.*`: `level`; `mcp.*`: `auto_reload_on_config_change`; `memory.*`: `prefetch_spill_enabled`; `plugins.*`: `clone_timeout_seconds`; `prompt_caching.*`: `route_ttl_ceilings`; `session_search.*`: `allow_cross_profile`; `vision.*`: `replay_recent_images` | different | Fixed in ours or not needed. |
| `model_catalog.*`: `enabled`, `url`, `ttl_minutes`, `providers`; `models_dev.*`: `url` | different | The table of models is part of the program and the providers' own lists are read; no catalog of Nous. |
| `security.*`: `redact_phone_numbers` | different | Only keys and tokens are masked. |
| `paste_collapse_threshold_fallback`; `display.*`: `resume_display`, `resume_exchanges`, `resume_max_user_chars`, `resume_max_assistant_chars`, `resume_max_assistant_lines`, `resume_skip_tool_only`, `cli_multiline_shortcuts`, `cli_layout`, `answer_wrap`, `tui_native`, `tui_auto_resume_recent`, `resume_last_session`, `tui_agents_nudge`, `prompt_suggestions`, `program_status`, `program_resume`, `reasoning_full`, `final_response_markdown`, `persistent_output`, `persistent_output_max_lines`, `cli_rebuild_scrollback_on_redraw`, `persist_prompts`, `inline_diffs`, `inline_images`, `turn_completion_explainer`, `focus_view`, `focus_saved_tool_progress`, `cli_refresh_interval`, `suppress_warning_notifications`, `show_commentary`, `turn_summary`, `spinner_token_flow`, `status_phrases`; `display.status_bar.*`: `fields`; `display.user_message_preview.*`: `first_lines`, `last_lines`; `session.*`: `terminal_continue` | different | Looks of the Python terminal interfaces. Ours has one full-screen interface with fixed choices. |
| `sessions.*`: `show_subagents`, `fts_optimize_notice`, `search_slow_ms`, `max_resume_messages`, `max_export_messages`, `orphan_end_grace_s` | different | No sessions of subagents in lists, no limit on reading back, one search index that needs no upgrade. |
| `terminal.*`: `modal_mode`, `degraded_mode`, `sync_back_max_bytes`, `vercel_runtime`, `docker_snap_compat` | different | The container backends have fixed choices here; files come back by the file tools. |
| `terminal.*`: `temp_dir`, `font_family`, `daemon_term_grace_seconds`, `process_wait_auto_notify`, `client_env_passthrough`, `home_mode`, `shell_init_files`, `auto_source_bashrc`, `docker_forward_env`, `vercel_image`, `container_cpu`, `container_memory`, `container_disk`, `container_persistent`, `docker_extra_args`, `docker_shm_size`, `docker_run_as_host_user`, `docker_shared_container_key`, `persistent_shell`, `ssh_sync_files`, `ssh_passthrough_env` | different | Each command is a program of its own in the user's shell, with fixed rules. |
| `worktrees.*`: `archive_dirty`, `archive_max_file_mb`, `archive_retention_days`, `max_total_gb`, `install_state_retention_days` | different | A worktree with work in it is never removed here, so nothing has to be archived. |
| `agent.*`: `daybreak`, `audio_input_mode`, `video_input_mode`, `reasoning_echo` | no | Rare switches of single providers; models get pictures and text here. |
| `approvals.ask_in_local_turns.*`: `execute_code`, `browser_exec` | no | A script of the model is checked by the same rules in every place. |
| `auxiliary.*`: `free_only`; `cron.chronos.*`: `portal_url`, `callback_url`, `expected_audience`, `nas_jwks_url`; `dashboard.oauth.*`: `client_id`, `portal_url`; `display.*`: `credits_notices`; `nous.*`: `keepalive_interval_seconds`, `anthropic_wire`, `guest`; `onboarding.*`: `seen`, `profile_build`, `run`, `step`; `privacy.*`: `private_account_usage`; `skills.*`: `tier1_advisory`; `telemetry.shared_metrics.*`: `enabled`, `send`, `endpoint`; `tools.connectors.*`: `enabled`; `updates.*`: `check`, `pre_update_backup`, `backup_keep`, `non_interactive_local_changes`, `auto_switch_parked_branch`, `parked_branch_strategy`, `refresh_cua_driver`; `webapp.*`: `enabled`, `host`, `port`, `public_url`, `isolate_listener` | no | Hosted by Nous Research, its telemetry, its own updater or its own first start. |
| `desktop.*`: `font_family`, `electron_flags`, `renderer_max_old_space_mb`, `ozone_platform_hint`, `disable_gpu`, `password_store`, `renderer_accessibility`, `manage_launcher_entry`, `macos_signing_identity`, `ssh_path`; `desktop.auto_continue.*`: `enabled`, `freshness_minutes`, `max_attempts` | no | Settings of the Electron app. Ours is a native app with its own (`docs/desktop-protocol.md`). |
| `display.*`: `vim_mode` | no | A second way to edit the input line. The input can be opened in `$EDITOR`. |
| `moa.*`: `privacy_filter` | no | Needs the model of a privacy filter that the original downloads. |
| `monitoring.*`: `install_id`; `monitoring.export.otlp.*`: `enabled`, `endpoint`, `headers_env`; `monitoring.gateway_health_export.*`: `enabled`, `metrics_enabled`, `diagnostic_events_enabled`, `warning_error_events_enabled`, `export_interval_seconds`, `logs_export_interval_seconds`; `monitoring.gateway_health_export.resource_attributes.deployment.environment.*`: `name`; `monitoring.gateway_health_export.resource_attributes.service.*`: `name` | no | Export of metrics for people who run fleets of the original. `bhermes status` and the log files tell the same for one machine. |
| `network.*`: `force_ipv4` | no | The system chooses the address family. |
| `proxy.*`: `enabled`, `tunnel_port`, `auto_install`, `credential_source`, `enforce_on_docker`, `allow_env_fallback`, `upstream_deny_cidrs`, `extra_allowed_hosts` | no | The iron-proxy egress proxy, a separate program that is downloaded. Sandboxes here get no keys at all, so there is nothing to swap in on the way out. |
| `security.*`: `fake_ip_ranges`, `allow_data_training_tiers_noninteractive`, `acked_advisories`, `allow_lazy_installs`, `require_https_downloads` | no | `allow_lazy_installs` and the advisories belong to Python packages; ours installs none by itself. `fake_ip_ranges` is not read: `security.allow_private_urls` is the one way round the guard. |
| `auxiliary.group_router.*`: `provider`, `model`, `base_url`, `api_key`, `timeout`, `extra_body`, `reasoning_effort`; `bot_desktop.*`: `geometry`, `auto_start`, `min_free_memory_mb`, `idle_stop_minutes`, `placement`; `display.pet.*`: `enabled`, `slug`, `scale`, `unicode_cols`; `hosted_rooms.discussion.*`: `max_rounds`, `max_messages` | yes | Group chats, pets and the bot's screen. |
| `bot_mode.*`: `envelope_ttl_seconds`, `turn_wait_seconds`; `display.pet.*`: `render_mode` | no | Group chats, pets and the bot's screen. |
| `delegation.*`: `backends`, `provider`, `fallback_providers`, `api_mode`, `request_overrides`, `reasoning_effort` | yes | Subagent routes. |
| `delegation.*`: `compression_threshold_tokens`, `child_timeout_seconds`, `prefix_stagger_seconds`, `independent_completions`, `gateway_mode`, `oneshot_max_children`, `surface_child_process_notifications`, `resumable_ttl_hours`, `max_resumable`, `auto_resume`, `auto_resume_deadline_minutes` | no | Subagent routes. |
| `stt.*`: `streaming`; `stt.gemini.*`: `language`; `stt.groq.*`: `language`; `stt.mistral.*`: `language`; `stt.openai.*`: `streaming_model`, `language`, `timeout`, `max_retries`; `stt.xai.*`: `language`; `tts.gemini.*`: `persona_prompt_file`, `style`; `tts.openai.*`: `instructions`, `consent_attestation`, `pcm_sample_rate`; `tts.streaming.*`: `min_len`; `voice.*`: `record_key`, `submit_mode`, `output_device`, `auto_tts_mode`, `client_direct`, `thinking_sound`, `streaming_stt`, `endpoint_ms`, `endpoint_max_ms`; `voice.elevenlabs_live.*`: `model`, `voice`, `instructions`; `voice.gemini_live.*`: `model`, `voice`, `instructions`, `google_search`, `turn_detection`; `voice.gpt_live.*`: `auth`, `model`, `voice`, `instructions`; `voice.grok_live.*`: `full_duplex`, `idle_pause_seconds`; `wake_word.*`: `enabled`, `surface`, `input_device`, `capture`, `provider`, `sensitivity`, `confirmation_frames`, `profile_routing`; `wake_word.openwakeword.*`: `model`; `wake_word.porcupine.*`: `keyword`; `wake_word.sherpa.*`: `model_dir` | yes | Voice. |
| `stt.local.*`: `initial_prompt`, `vad`, `vad_min_silence_ms`, `no_speech_prob_threshold`, `logprob_threshold`, `unload_after_idle_seconds`; `tts.*`: `keep_warm_seconds`; `tts.gemini.*`: `audio_tags` | no | Voice. |
| `local_runtime.*`: `enabled`, `backend`, `models_max`, `port`; `vault.bitwarden.*`: `enabled`, `binary_path`; `vault.onepassword.*`: `enabled`, `account`, `binary_path`, `service_account_token_env` | yes | Local models and password managers. |
| `local_runtime.*`: `detect_ports`; `vault.*`: `key_storage` | no | Local models and password managers. |

## Environment variables

The code of the original names 862 variables outside its tests. Most are names of its build machines, its measurements (`BUBENCH_*`, `TCD_*`, `RIG_*`, `GITHUB_*`) or marks that its processes set for each other. Of those a person sets:

| Variables | State | Meaning here |
|---|---|---|
| Keys of providers, chats, search, memory and media | yes | As in the original, from the environment or `.env`. |
| `HERMES_HOME`, `HERMES_PROFILE`, `HERMES_SAFE_MODE`, ... | yes | As `BHERMES_...`, so that both programs can live on one machine. |
| `HERMES_MAX_ITERATIONS`, `HERMES_INFERENCE_PROVIDER`, `HERMES_MODEL`, `HERMES_INFERENCE_MODEL`, `HERMES_LANGUAGE`, `HERMES_ACCEPT_HOOKS`, `HERMES_OPENROUTER_CACHE`, `HERMES_OPENROUTER_CACHE_TTL`, `HERMES_REDACT_SECRETS`, `HERMES_ENVIRONMENT_HINT`, `HERMES_BACKGROUND_NOTIFICATIONS`, `HERMES_CRON_MAX_PARALLEL`, `HERMES_CRON_SCRIPT_TIMEOUT`, `HERMES_KANBAN_DISPATCH_IN_GATEWAY`, `HERMES_DASHBOARD_PUBLIC_URL`, `VERTEX_PROJECT_ID`, `VERTEX_REGION` | yes | In the place of their settings. Which side wins is as in the original. |
| `TERMINAL_ENV`, `TERMINAL_CWD`, `TERMINAL_TIMEOUT`, `TERMINAL_SSH_*`, `TERMINAL_CONTAINER_*` and the other names of `terminal.*` settings that ours has | yes | They fill what `config.yaml` leaves open. |
| `HERMES_YOLO_MODE`, `HERMES_IGNORE_RULES`, `HERMES_IGNORE_USER_CONFIG`, `HERMES_WRITE_SAFE_ROOT`, `HERMES_EPHEMERAL_SYSTEM_PROMPT`, `HERMES_PREFILL_MESSAGES_FILE` | yes |  |
| `HERMES_API_TIMEOUT`, `HERMES_STREAM_*`, `HERMES_CODEX_*TIMEOUT*`, `HERMES_TELEGRAM_HTTP_*`, `HERMES_GATEWAY_*` limits | different | Fixed limits. |
| `HERMES_DASHBOARD_BASIC_AUTH_*`, `HERMES_DASHBOARD_OAUTH_*` | different | One token, see `dashboard.*` above. |
| `HERMES_MANAGED*`, `GATEWAY_RELAY_*`, `HERMES_NOUS_*`, `TOOL_GATEWAY_*` | no | For machines and services that Nous Research hosts. |
| `HERMES_VOICE*`, `HERMES_PET_*`, `HERMES_ROOM_*` | no | Use the settings of the same name in `config.yaml`. |
| `HERMES_DUMP_REQUESTS` | no | It writes whole requests to disk. `bhermes logs` and hooks (`pre_api_request`) show what is sent. |

## Pages and routes of the dashboard

`bhermes dashboard` has a page for each page of the original's web app: chat, sessions, files, usage, models, logs, jobs, skills, plugins, MCP, webhooks, pairing, channels, profiles, settings, keys, system and achievements. These parts are left out:

| Part | State | Reason |
|---|---|---|
| Terminal interface inside the chat page (`/api/pty`), `/api/console` | different | The chat page is a page of its own and talks to the same server as the apps. |
| Docs page | no | It frames the website of Nous Research. |
| `analytics/models`, `chat/workspaces`, `files/stream`, `health/idle`, `profiles/{}/export`, `gateway/drain` | different | Not used by our pages: usage is split by model in one answer, files are read and downloaded by one route, and a profile is packed with `bhermes profile export`. |
| `ops/debug-share`, `ops/config-migrate` | no | Uploads a report to Nous Research; moves old settings of the original. |
| Update, portal, billing, connectors, relay, library | no | Hosted by Nous Research. |
| Deleting a folder with files in it | different | Only empty folders can be deleted from the page. |

