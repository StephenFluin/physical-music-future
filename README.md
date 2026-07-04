# Idea

I'm embarking on a new custom build project. I want to build a physical device that has a decent speaker and nfc reader that can read a URL from an NFC tag and then play that song over the network. It needs to have a physical play/pause button, rewind, and fast forward button. I want it to have an embedded battery. I think I'll make the case and buttons with 3s printing. I'm thinking about using the raspberry pi zero2 was the platform.

## Writing URLs to NFC tags

Use the TypeScript scripts with Node.js and `nfc-pcsc`.

```bash
nvm install 24
nvm use 24
npm install
npm run write:url -- https://example.com/song
```

Optional timeout (seconds):

```bash
npm run write:url -- https://example.com/song --timeout 45
```

## Listening for NFC tags

```bash
npm run listen
```
