# DM Search

You can search inside a chat on Instagram's phone app (it's tucked away now, but it's there). The website just doesn't have it, so this adds it. It's a small browser extension, kinda like ctrl+F but it keeps scrolling up till it finds the thing.

## Install

1. Hit Code > Download ZIP on this page and unzip it somewhere it can stay.
2. Open `brave://extensions` (or `chrome://extensions`) and turn on Developer mode.
3. Click Load unpacked and pick the folder.
4. Reload Instagram, open a chat, click the search icon next to the call buttons.

## Use

- **Enter**: next older match
- **Shift+Enter**: back to the newer one
- **Esc**: close

## The catches

- One chat at a time, the one you have open.
- It's slow on long chats. It has to scroll through everything in between, same as you would, just less painful.
- "No older matches" sometimes just means Instagram took too long to load. Press Enter again.
- I've only used it on Brave. Other Chromium browsers should be fine tho.
- Instagram changes its site whenever it feels like it, so this will prolly break at some point. Open an issue if it does.

## Privacy

It reads the chat on your screen and that's it. Nothing gets saved or sent anywhere. The whole thing is [one file](search.js), go check.

## Before you use it

Not made by or connected to Instagram or Meta. It scrolls the page for you, and their terms aren't fond of automated stuff, so there's a small chance they don't like it. Use it at your own risk.

Built with AI: Claude wrote the code, I asked for it out of annoyance.

MIT licence.
