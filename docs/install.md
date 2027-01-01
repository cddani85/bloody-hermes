# Bloody Hermes on Windows and on a Mac

<!-- windows -->
## Windows 10 and 11

1. Unpack the zip file: right-click it, **Extract All**. Both programs must stay in one folder; do not start them from inside the zip.
2. Double-click `bhermes-desktop.exe`.
3. The programs are not signed, so Windows may say "Windows protected your PC". Click **More info**, then **Run anyway**. If that button is missing, right-click the program, choose **Properties**, tick **Unblock** and press **OK**.
4. For commands the agent needs bash, which comes with Git for Windows: https://git-scm.com/downloads/win (or run `winget install Git.Git`). The standard answers of its installer are right. Start Bloody Hermes again afterwards. Without it you can chat and the agent can read, write and search files, but it cannot run commands.

Settings, chats and sign-ins are in the folder `.bhermes` of your user folder. Deleting that folder and the two programs removes everything; only a name for notifications stays in the registry (`HKEY_CURRENT_USER\Software\Classes\AppUserModelId\BloodyHermes`).

`bhermes.exe` is also a program for the terminal: open PowerShell in the folder and run `.\bhermes.exe --help`.
<!-- end -->

If you have bhermes inside WSL and want the app to use that one, enter `wsl` under **Connections**, **Server program** (or `wsl:/path/to/bhermes`).

<!-- mac -->
## A Mac with Apple silicon

1. Unpack the zip file and drag `Bloody Hermes` to the folder Applications.
2. Double-click it. It is not signed by a registered developer, so macOS refuses the first time. Open **System Settings**, **Privacy & Security**, scroll down to the line about Bloody Hermes and click **Open Anyway**. On macOS 14 and older, right-click the app and choose **Open** in its place.
3. If macOS says that the app is damaged, run this once in the Terminal: `xattr -dr com.apple.quarantine "/Applications/Bloody Hermes.app"`
4. Apple's developer tools bring git and other programs that the agent likes to use: `xcode-select --install`

macOS asks before the agent may look into folders such as Documents or Downloads. Settings, chats and sign-ins are in the folder `.bhermes` of your home folder.

The plain `bhermes` beside the app is the same agent for the terminal.
<!-- end -->

<!-- chatgpt -->
## Using your ChatGPT plan

Bloody Hermes uses the sign-in of OpenAI's Codex on this computer. Your password and your sign-in stay with Codex.

1. Start Bloody Hermes. On the first screen press **Use my ChatGPT plan**.
2. If Codex is signed in already, that was all. If it is not, its sign-in page opens in your browser; sign in there and go back to the app, which goes on by itself.
3. Choose a model, for example `gpt-6.2-sol`. The list is the one of your plan.
4. Press **Start chatting**.

If Codex is missing: install it from https://developers.openai.com/codex, or with Node.js: `npm install -g @openai/codex`. Then press the button again.

If Codex says that it is signed in but Bloody Hermes finds nothing, Codex keeps its sign-in in the password store of the system, where other programs cannot read it. Open the file `config.toml` in the folder `.codex` of your user folder, add the line `cli_auth_credentials_store = "file"` at its top, and sign in to Codex once more.

In the terminal `bhermes auth codex` does the same, and `bhermes model set gpt-6.2-sol --provider openai-codex` chooses the model.
<!-- end -->
