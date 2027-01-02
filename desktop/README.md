# Bloody Hermes, the desktop app

A native window for `bhermes`, written in Blood with `pkg/ui`. The screens, words and keys follow Hermes Desktop (MIT, Nous Research).
It holds no agent logic: everything comes from `bhermes serve` over JSON-RPC ([protocol](../docs/desktop-protocol.md)).
What exists and what does not is in [SCREENS.md](SCREENS.md).

## Build and run

```
cd desktop
blood check
blood build -o bhermes-desktop --release     # without --release it builds faster and draws slower
blood test                                   # blood test -k WORDS runs the tests whose name has these words
./bhermes-desktop
```

On a Linux machine without the Vulkan libraries in the usual places, set `BLOOD_CC` to a compiler wrapper that finds `wgpu`. Software Vulkan (lavapipe) is enough.

Which server it uses, in this order:

1. `--address URL --token TOKEN`, or the address on the page Connection: a running `bhermes serve`, over WebSocket.
2. `--server PATH`, the path on the page Connection, or `BHERMES_BIN`: started as a child with `serve --stdio`.
3. `bhermes` beside the app, then on the `PATH`. On Windows `wsl` or `wsl:/path/to/bhermes` as the path takes the one of the Linux inside.

Settings of the window (size, sidebar, theme, pins of the view) are in `~/.config/bloody-hermes/desktop.json` (Windows: `%APPDATA%`, macOS: `~/Library/Application Support`); `BHERMES_DESKTOP_CONFIG` names another file.

## How it works

One `App` holds everything. Messages and events change it; drawing only reads it.

```
link thread  --lines-->  server_got  --events, answers-->  screens  -->  App  -->  draw
     ^                                                                    |
     +---------------- App.out: what the window loop has to do <----------+
```

| File | What it is |
|---|---|
| `main` `loop` | Options; the window loop and its three threads |
| `link/` | The connection: child process, WebSocket, reconnecting. All reading and writing happens on its thread |
| `work` | Files, folders, pictures: the second thread |
| `sound_run` `sound/` | Microphone and loudspeaker through a program of the system: the third thread. `sound/` is a copy of `src/sound` of the server; a test compares them |
| `voice` | Dictation, conversation, reading aloud, the wake word and their page |
| `server` | Takes lines of the server: finds who asked, passes events on, opens the questions |
| `app` | The store, and `ask`, `rest`, `toast`, `keep`, `focus` |
| `msg` `update` | Every message, and where it goes |
| `screens` | **The table of screens** |
| `shell/` | Title bar, rail, sidebar, palette, shortcuts, status bar |
| `widgets/` | What screens are made of. `gallery` shows all of it |
| `chat/` | The chat: state, events, rows, composer, questions |
| `screens/` | One file for each screen |
| `theme` `fonts` `metrics` | Colours, faces, widths of text |
| `steps` `probe` `bench` `settle` | Tests and pictures |

The server's events never reach a screen in the middle of a drawing, and a drawing never waits for the server.
A chat keeps only its rows; a row that is off screen costs nothing, and a streamed word redraws one row.

## Add or build a screen

Each planned screen has its line in `screens.blood`, `msg.blood` and `app.blood`, its name in the rail and the palette, and a file of its own
with an empty page. **To build it, change only that file**, and add files beside it when it grows: `screens/settings_model.blood`.

```blood
/// Webhooks. What they are for.
namespace desk

pub struct Webhooks { pub list: Vec<Hook> = [], pub loaded: bool = false }
pub enum WebhooksMsg { Remove(str) }

pub fn webhooks_screen() -> Screen {
    Screen { route: "webhooks", title: "Webhooks", icon: "link", about: "…", draw: webhooks_draw, open: webhooks_open, got: webhooks_got, ..Screen.base() }
}
/// Each time it is shown.
fn webhooks_open(mut a: App) { a.rest("webhooks", "list", "GET", "/api/webhooks", "") }
/// The answer to what it asked, with the tag it gave.
fn webhooks_got(mut a: App, r: Reply) {
    if !r.bad.is_empty() { a.toast("bad", r.bad); return }
    match r.what() {
        "list" => { … a.webhooks.loaded = true }
        "delete" => webhooks_open(mut a)
        _ => {}
    }
}
pub fn webhooks_on(mut a: App, move m: WebhooksMsg) { match move m { .Remove(id) => a.rest("webhooks", "delete:$id", "DELETE", "/api/webhooks/$id", "") } }
fn webhooks_draw(a: App, mut v: ui.View<Msg>) {
    let t = a.t
    page(mut v, t, "Webhooks", "…", { mut v => button(mut v, t, "add", "plus", "Add", .Primary, custom("New webhook", "webhooks", "new", 480.0)) }) { mut v =>
        if !a.webhooks.loaded { loading(mut v, t, "load", "Loading…"); return }
        …
    }
}
```

- **Ask**: `a.ask(who, tag, method, params)` for RPC, `a.rest(who, tag, verb, path, body)` for REST. `who` is the route. Build JSON with `obj().s("key", text).n(…).b(…).end()`, never by hand; read it with `js`, `jn`, `jb`, `items`. Put what a path needs into the tag: `delete:ID` comes back as `r.what()` and `r.arg()`. `a.waits(who, tag)` is true meanwhile.
- **Events**: `event: fn(mut App, Event)` sees every event. A screen that is not shown should only note that it is stale.
- **Time**: `tick: fn(mut App)` runs every second while the screen is shown, for pages that must ask again.
- **Menus**: send `.Menu(.Open { who, name, arg, anchor: id.bits })`; `menu(a, name, arg)` gives the rows.
- **Dialogs**: `confirm(…)`, `prompt(…)`, `show_text(…)` are messages. The answer to a prompt or a `select` comes to `got` as a reply whose text is `as_text(r.v)`. For a form, `custom(title, who, name, width)` calls your `dialog(a, name, v)`.
- **Things under way**: `tick` runs once a second while the screen is shown. Ask again there, less often when nothing runs. `a.zone` is the offset of the local clock in seconds.
- **Long lists**: keep a `Rows`, name it in `lists`, draw with `rows` or `table`.
- **Parts of a page**: `settings/model` is the route `settings`; `route_rest(a.route)` is `model`. Panels on the right have `place: .Panel`.
- **Kept between runs**: `a.keep("webhooks.sort", "name")` and `a.prefs.kept("webhooks.sort")`.
- Ink (`act`) is what can be pressed: main buttons, switches, ticks. Red (`link`, `brand`) is what is alive: where one is, the caret, what runs, the send button. Rust (`pick`, `chosen`) is the ground of what is chosen and of the user's messages. Cards have no border, fields do.
- Colours only from `a.t`, icons only from `widgets/icon.blood`, one primary button in a view. Look at it in dark, light and 520 points wide.

A new screen that is not in the table yet needs one line in each of `screens.blood` (two places), `msg.blood` and `app.blood`.

## Test without eyes

`bench` is a window without a screen and with a server you play yourself. Put the tests at the end of the file they are about.

```blood
test "a webhook can be removed" {
    let b = bench("webhooks")
    assert b.answers("list", "{\"webhooks\":[{\"name\":\"ci\"}]}")
    assert b.sees("ci") && b.click("Delete")
    assert b.sent()[0].contains("DELETE")
}
```

`says` sends an event, `asks` a question of the server, `answers` the answer to the oldest open call whose tag starts so, `sent` gives what the app wrote.
`type`, `key`, `click`, `input` are the user. One test opens every screen in two widths.

## Test with eyes

`shot.mjs` starts the scripted model of `tests/server/lib.mjs`, a fresh home folder, a real `bhermes serve` and the app, and writes a picture. It needs `../bhermes` (or `BHERMES`) and `./bhermes-desktop`.

```
node desktop/shot.mjs settings out.png --light --size 1000x700
node desktop/shot.mjs chat out.png --do 'type Hello {{"final":"Good **day**."}}' --do 'key Enter' --do 'until day'
node desktop/shot.mjs --window                         # the real window, on $DISPLAY
```

`tests/server/settings.mjs` and `signin.mjs` drive the app in the same way through the settings, the first start and the sign-in, and look at the files that come out. `tests/server/planlist.mjs` is an invented ChatGPT plan with sign-in, model list and answers, and `speed.mjs` checks Fast, Ultrafast and the levels of thinking with it.

`SHOT_HOME=DIR` keeps the home folder for the next run, `PORT` is the model's port. What stands in `{{…}}` in a prompt decides what the model does:
`{"think":"…","steps":[[["terminal",{"command":"ls"}]]],"final":"…","wait":50}`, `wait` in ms before each word.

Steps (`--do`, in order). Each waits until nothing is asked and nothing new comes, at most 30 s. The first that fails ends the run with exit 1, and its picture is still written.

| Step | Does |
|---|---|
| `go ROUTE` | Shows a screen |
| `type TEXT` | Types into the field with the keyboard |
| `key mod+k` | Presses a key |
| `click WORDS`, `over WORDS` | Clicks on, or points at, what bears these words: a text, or the name of an icon button. `WORDS #2` is the second |
| `drag WORDS -> WORDS` | Presses at the start of one text and lets go at the end of the other |
| `scroll 300` | Turns the wheel in the middle |
| `wait MS`, `until WORDS`, `gone WORDS` | Waits |
| `shot FILE` | A picture in between |

`bhermes-desktop --shot ROUTE OUT.png …` takes the same options and uses the server it finds.

## Traps

Language:
- A closure that captures can only be written straight into a call. State and messages hold no functions, hence answers by `who` and `tag`.
- A struct with a `Rows` or a `Doc` cannot be copied: write `a.webhooks.rows`, not `let w = a.webhooks`; go over lists by index.
- `v.pop()`, `remove`, `insert` can fail: use `last_of`, `drop_at`. There is no `str + str`, and `$$` is a dollar sign.
- `blood build --release` finds mistakes that `blood check` does not.

Toolkit:
- Attach `on_input` **after** the block of a container, not inside it: inside, the wheel works and moves and right clicks do not.
- `dx` and `dy` of a drag count from where it began.
- Only buttons know that the pointer is over them. A row has to note `Move` and `Leave` itself.
- Focus belongs to the path of keys in the tree. A field that moves to another parent loses the keyboard.
- Text wraps and has no ellipsis: `t.clip(text, room, size, face)`. Boxes do not wrap their children.
- Colours with alpha are mixed in linear light and look lighter than in a browser: the theme has the mixed colours.
- `button_styled` keeps its own background, hover and border where the style says nothing.
- A press goes to the topmost node that listens to anything, even when that wants only the wheel: inside something that takes presses use `rows_still`.
- `x` and `y` of `on_input` count from the corner of the node, those of `on_drag` from that of the window.
- Drawn text cannot be chosen in the toolkit: `pick_area` does it for a list of rows.
- `v.last_id()` after a container is its last child. What gets the keyboard by `a.focus` has to be something that can be pressed or typed into.
- Without support in the toolkit: input methods on X11, files on the clipboard, file dialogs on Linux, pictures with animation.
